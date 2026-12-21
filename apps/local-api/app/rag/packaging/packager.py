"""Subject Packaging Engine: Compile, Unpack, and Verify .rssh files."""

import gc
import hashlib
import json
import os
import re
import shutil
import sqlite3
import stat
import tempfile
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from typing import Dict, List, Optional, Tuple
import aiosqlite
import lancedb
from app.config import settings
from app.db.connection import init_app_database
from app.rag.packaging.manifest import PackageStats, SubjectManifest
from app.rag.vector.lancedb_client import LanceVectorStore

_SAFE_PACKAGE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_SQLITE_MAGIC = b"SQLite format 3\x00"


def validate_package_id(package_id: str) -> str:
    """Ensures a package_id is a safe single directory segment with no traversal."""
    if not package_id or not _SAFE_PACKAGE_ID_RE.match(package_id) or ".." in package_id:
        raise ValueError(
            f"Invalid package_id '{package_id}'. Use letters, digits, hyphens, underscores, or single dots."
        )
    return package_id


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _sha256_zip_member(z: zipfile.ZipFile, member_name: str) -> str:
    digest = hashlib.sha256()
    with z.open(member_name, "r") as src:
        for chunk in iter(lambda: src.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _validate_zip_member(info: zipfile.ZipInfo, target_root: Path) -> Path:
    """Validates a single ZIP entry against Zip-Slip path traversal and symlinks."""
    raw_name = info.filename
    if not raw_name or "\x00" in raw_name:
        raise ValueError(f"Unsafe archive entry name: {raw_name!r}")

    # Reject symlinks encoded in Unix file mode bits
    unix_mode = (info.external_attr >> 16) & 0o170000
    if unix_mode == stat.S_IFLNK:
        raise ValueError(f"Symlink archive entry is not allowed: {raw_name}")

    normalized = raw_name.replace("\\", "/")
    if normalized.startswith("/") or re.match(r"^[A-Za-z]:", normalized):
        raise ValueError(f"Absolute path in archive is not allowed: {raw_name}")

    pure = PurePosixPath(normalized)
    if any(part == ".." for part in pure.parts):
        raise ValueError(f"Path traversal in archive is not allowed: {raw_name}")

    resolved_root = target_root.resolve()
    dest = (resolved_root / Path(*pure.parts)).resolve()
    if not dest.is_relative_to(resolved_root):
        raise ValueError(f"Archive entry escapes target directory: {raw_name}")

    return dest


def _verify_sqlite_integrity(db_path: Path) -> Tuple[bool, str]:
    """Checks SQLite header magic and runs PRAGMA quick_check."""
    try:
        with open(db_path, "rb") as f:
            header = f.read(16)
        if header != _SQLITE_MAGIC:
            return False, "subject.db does not have a valid SQLite 3 header."
        conn = sqlite3.connect(str(db_path))
        try:
            row = conn.execute("PRAGMA quick_check").fetchone()
            if not row or row[0] != "ok":
                return False, f"subject.db failed SQLite integrity check: {row[0] if row else 'unknown'}."
        finally:
            conn.close()
        return True, "ok"
    except Exception as exc:
        return False, f"subject.db integrity error: {exc}"


def _verify_vectors_integrity(vectors_dir: Path, expected_count: int) -> Tuple[bool, str]:
    """Verifies LanceDB vectors directory opens cleanly and matches expected row count."""
    table_dir = vectors_dir / "chunks.lance"
    if not table_dir.exists():
        if expected_count > 0:
            return False, "Manifest declares vectors, but vectors/chunks.lance is missing."
        return False, "vectors/ directory is present but missing chunks.lance table."

    db = None
    tbl = None
    try:
        db = lancedb.connect(str(vectors_dir))
        if "chunks" not in db.table_names():
            return False, "LanceDB vector store is missing 'chunks' table."
        tbl = db.open_table("chunks")
        actual_count = tbl.count_rows()
        if expected_count and actual_count != expected_count:
            return (
                False,
                f"Vector count mismatch: manifest declares {expected_count}, LanceDB contains {actual_count}.",
            )
        return True, "ok"
    except Exception as exc:
        return False, f"LanceDB vector store integrity error: {exc}"
    finally:
        del tbl
        del db
        gc.collect()


class SubjectPackager:
    @staticmethod
    async def compile_package(
        subject_id: str,
        output_path: Optional[Path] = None,
        embedding_model: Optional[str] = None,
        embedding_provider: Optional[str] = None,
    ) -> Tuple[Path, SubjectManifest]:
        """Bundles manifest.json, subject.db, and vectors/ directory into a checksummed .rssh ZIP archive."""
        validate_package_id(subject_id)
        subject_dir = settings.SUBJECTS_DIR / subject_id
        if not subject_dir.exists():
            raise FileNotFoundError(f"Subject workspace '{subject_id}' does not exist.")

        manifest_path = subject_dir / "manifest.json"
        db_path = subject_dir / "subject.db"
        vector_dir = subject_dir / "vectors"

        # Read existing manifest or build default
        if manifest_path.exists():
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest_data = json.load(f)
                manifest = SubjectManifest(**manifest_data)
        else:
            manifest = SubjectManifest(
                package_id=subject_id,
                subject_name=subject_id.replace("-", " ").title(),
            )

        manifest.package_id = validate_package_id(manifest.package_id)
        if embedding_model:
            manifest.embedding_model = embedding_model
        if embedding_provider:
            manifest.embedding_provider = embedding_provider

        # Compute dynamic statistics from SQLite and LanceDB
        stats = PackageStats()
        if db_path.exists():
            async with aiosqlite.connect(db_path) as db:
                async with db.execute("SELECT COUNT(*) FROM units") as c:
                    stats.units_count = (await c.fetchone())[0]
                async with db.execute("SELECT COUNT(*) FROM chapters") as c:
                    stats.chapters_count = (await c.fetchone())[0]
                async with db.execute("SELECT COUNT(*) FROM documents") as c:
                    stats.documents_count = (await c.fetchone())[0]
                async with db.execute("SELECT COUNT(*) FROM chunks") as c:
                    stats.chunks_count = (await c.fetchone())[0]
                async with db.execute("SELECT COUNT(*) FROM pyq_questions") as c:
                    stats.pyqs_count = (await c.fetchone())[0]

        if vector_dir.exists():
            try:
                store = LanceVectorStore(vector_dir, dimension=manifest.embedding_dimension)
                stats.vectors_count = store.count()
                del store
                gc.collect()
            except Exception:
                stats.vectors_count = 0

        manifest.stats = stats

        # Collect payload files and compute SHA-256 digests
        payload_entries: List[Tuple[str, Path]] = []
        if db_path.exists():
            payload_entries.append(("subject.db", db_path))
        if vector_dir.exists():
            for f in sorted(vector_dir.rglob("*")):
                if f.is_file():
                    arcname = f"vectors/{f.relative_to(vector_dir).as_posix()}"
                    payload_entries.append((arcname, f))

        checksums: Dict[str, str] = {}
        for arcname, file_path in sorted(payload_entries, key=lambda pair: pair[0]):
            checksums[arcname] = _sha256_file(file_path)
        manifest.checksums = checksums

        # Write updated manifest.json
        with open(manifest_path, "w", encoding="utf-8") as f:
            f.write(manifest.model_dump_json(indent=2))

        # Target output file
        if not output_path:
            output_path = settings.UPLOADS_DIR / f"{subject_id}.rssh"

        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Build ZIP archive atomically via temporary file in the same directory
        tmp_fd, tmp_name = tempfile.mkstemp(suffix=".rssh.tmp", dir=str(output_path.parent))
        os.close(tmp_fd)
        tmp_path = Path(tmp_name)
        try:
            with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as zip_ref:
                zip_ref.write(manifest_path, arcname="manifest.json")
                for arcname, file_path in sorted(payload_entries, key=lambda pair: pair[0]):
                    zip_ref.write(file_path, arcname=arcname)
            shutil.move(str(tmp_path), str(output_path))
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise

        return output_path, manifest

    @staticmethod
    def verify_package(rssh_path: Path) -> Tuple[bool, str, Optional[SubjectManifest]]:
        """Verifies structure, Zip-Slip safety, SHA-256 checksums, SQLite, and LanceDB vectors."""
        if not rssh_path.exists():
            return False, "File does not exist.", None

        if not zipfile.is_zipfile(rssh_path):
            return False, "Not a valid ZIP / .rssh package archive.", None

        try:
            with zipfile.ZipFile(rssh_path, "r") as z:
                infos = z.infolist()
                seen_names = set()
                file_infos: List[Tuple[str, zipfile.ZipInfo]] = []

                with tempfile.TemporaryDirectory(prefix="axiom_verify_") as tmp_dir_str:
                    tmp_root = Path(tmp_dir_str)
                    for info in infos:
                        normalized = info.filename.replace("\\", "/")
                        _validate_zip_member(info, tmp_root)
                        if info.is_dir():
                            continue
                        if normalized in seen_names:
                            return False, f"Duplicate archive entry detected: {normalized}", None
                        seen_names.add(normalized)
                        file_infos.append((normalized, info))

                    if "manifest.json" not in seen_names:
                        return False, "Package is missing manifest.json.", None

                    if "subject.db" not in seen_names:
                        return False, "Package is missing subject.db SQLite database.", None

                    manifest_raw = z.read("manifest.json").decode("utf-8")
                    manifest = SubjectManifest(**json.loads(manifest_raw))
                    validate_package_id(manifest.package_id)

                    # Verify SHA-256 checksums for every non-manifest entry
                    payload_names = sorted(name for name in seen_names if name != "manifest.json")
                    if not manifest.checksums:
                        return False, "Package manifest is missing SHA-256 checksums.", manifest

                    missing_from_manifest = [n for n in payload_names if n not in manifest.checksums]
                    if missing_from_manifest:
                        return (
                            False,
                            f"Archive contains unverified files missing from manifest checksums: {missing_from_manifest[0]}",
                            manifest,
                        )

                    missing_from_archive = [n for n in manifest.checksums if n not in seen_names]
                    if missing_from_archive:
                        return (
                            False,
                            f"Manifest checksum entry missing from archive: {missing_from_archive[0]}",
                            manifest,
                        )

                    for normalized, info in file_infos:
                        if normalized == "manifest.json":
                            continue
                        expected_hash = manifest.checksums[normalized].lower()
                        actual_hash = _sha256_zip_member(z, info.filename).lower()
                        if actual_hash != expected_hash:
                            return (
                                False,
                                f"SHA-256 checksum mismatch for '{normalized}'. Archive may be corrupted or tampered.",
                                manifest,
                            )

                    # Safely extract subject.db and vectors/* for deep integrity verification
                    vector_infos = [(n, info) for n, info in file_infos if n.startswith("vectors/")]
                    for normalized, info in file_infos:
                        if normalized == "subject.db" or normalized.startswith("vectors/"):
                            dest = _validate_zip_member(info, tmp_root)
                            dest.parent.mkdir(parents=True, exist_ok=True)
                            with z.open(info, "r") as src, open(dest, "wb") as dst:
                                shutil.copyfileobj(src, dst)

                    db_ok, db_msg = _verify_sqlite_integrity(tmp_root / "subject.db")
                    if not db_ok:
                        return False, db_msg, manifest

                    if vector_infos or manifest.stats.vectors_count > 0:
                        vec_dir = tmp_root / "vectors"
                        if not vec_dir.exists():
                            return False, "Manifest declares vectors, but vectors/ directory is missing.", manifest
                        vec_ok, vec_msg = _verify_vectors_integrity(vec_dir, manifest.stats.vectors_count)
                        if not vec_ok:
                            return False, vec_msg, manifest

                return True, "Package verified successfully (SHA-256, SQLite, and LanceDB).", manifest
        except Exception as e:
            return False, f"Verification error: {str(e)}", None

    @staticmethod
    async def unpack_package(rssh_path: Path) -> Tuple[Path, SubjectManifest]:
        """Safely verifies and unpacks a .rssh package into the local sandbox subjects directory."""
        valid, msg, manifest = SubjectPackager.verify_package(rssh_path)
        if not valid or not manifest:
            raise ValueError(f"Cannot unpack invalid package: {msg}")

        safe_id = validate_package_id(manifest.package_id)
        settings.SUBJECTS_DIR.mkdir(parents=True, exist_ok=True)
        target_dir = (settings.SUBJECTS_DIR / safe_id).resolve()
        if not target_dir.is_relative_to(settings.SUBJECTS_DIR.resolve()):
            raise ValueError(f"Target path escapes subjects directory for package '{safe_id}'.")

        staging_dir = settings.SUBJECTS_DIR / f".staging_{safe_id}_{uuid.uuid4().hex[:8]}"
        backup_dir = settings.SUBJECTS_DIR / f".backup_{safe_id}_{uuid.uuid4().hex[:8]}"
        staging_dir.mkdir(parents=True, exist_ok=True)

        try:
            with zipfile.ZipFile(rssh_path, "r") as z:
                for info in z.infolist():
                    dest = _validate_zip_member(info, staging_dir)
                    if info.is_dir():
                        dest.mkdir(parents=True, exist_ok=True)
                        continue
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    with z.open(info, "r") as src, open(dest, "wb") as dst:
                        shutil.copyfileobj(src, dst)

            # Atomically replace target_dir with staging_dir
            if target_dir.exists():
                target_dir.rename(backup_dir)
            try:
                staging_dir.rename(target_dir)
            except Exception:
                if backup_dir.exists() and not target_dir.exists():
                    backup_dir.rename(target_dir)
                raise
            finally:
                if backup_dir.exists():
                    shutil.rmtree(backup_dir, ignore_errors=True)
        except Exception:
            if staging_dir.exists():
                shutil.rmtree(staging_dir, ignore_errors=True)
            raise

        # Register in global app.db
        await init_app_database()
        app_db_path = settings.APP_DB_PATH
        async with aiosqlite.connect(app_db_path) as db:
            await db.execute(
                """INSERT OR REPLACE INTO imported_subjects 
                   (package_id, subject_name, academic_year, version, teacher_name, institution_name, folder_path)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    manifest.package_id,
                    manifest.subject_name,
                    manifest.academic_year,
                    manifest.version,
                    manifest.teacher_name,
                    manifest.institution_name,
                    str(target_dir),
                ),
            )
            await db.commit()

        return target_dir, manifest
