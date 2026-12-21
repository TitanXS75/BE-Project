#!/usr/bin/env python3
"""Batch CLI pipeline to compile course materials into a verified .rssh archive.

Usage:
    python scripts/build_rssh.py ^
        --input-dir ./courses/operating-systems ^
        --package-id operating-systems ^
        --subject-name "Operating Systems" ^
        --units-json ./courses/operating-systems/units.json ^
        --pyqs-json ./courses/operating-systems/pyqs.json ^
        --output ./dist-rssh/operating-systems.rssh ^
        --verify

Expected JSON schemas:
- --units-json:
    Either ["Unit 1: Processes", "Unit 2: Memory"] or
    [{"unit_number": 1, "title": "Processes", "description": "...", "chapters": ["Scheduling", "Threads"]}]
- --pyqs-json:
    [{"year": 2025, "exam_term": "End-Sem", "question_text": "...", "marks": 10, "unit_number": 1}]

By default, compilation fails fast if Ollama's embedding model is unreachable so
real .rssh bundles are never silently generated with hash-fallback vectors. Pass
--allow-hash-fallback explicitly for smoke testing without Ollama.
"""

from __future__ import annotations

import argparse
import asyncio
import gc
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
LOCAL_API_DIR = REPO_ROOT / "apps" / "local-api"
if str(LOCAL_API_DIR) not in sys.path:
    sys.path.insert(0, str(LOCAL_API_DIR))

import aiosqlite
from app.ai.embeddings import EmbeddingUnavailableError
from app.config import settings
from app.db.connection import init_subject_database
from app.db.repository import SubjectRepository
from app.rag.ingestion.pipeline import IngestionPipeline
from app.rag.packaging.manifest import SubjectManifest
from app.rag.packaging.packager import SubjectPackager, validate_package_id

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".txt", ".md", ".markdown"}
UNIT_DIR_RE = re.compile(r"unit[_\s-]*(\d+)", re.IGNORECASE)


def infer_doc_type(file_path: Path, input_root: Path) -> str:
    rel_lower = file_path.relative_to(input_root).as_posix().lower()
    if "syllabus" in rel_lower:
        return "Syllabus"
    if "pyq" in rel_lower or "question" in rel_lower or "exam" in rel_lower:
        return "PYQ"
    if "note" in rel_lower or "lecture" in rel_lower or "slide" in rel_lower:
        return "Notes"
    if "assign" in rel_lower or "lab" in rel_lower:
        return "Assignment"
    return "Textbook"


def infer_unit_hint(file_path: Path, input_root: Path) -> Optional[str]:
    rel_parts = file_path.relative_to(input_root).parts
    for part in rel_parts:
        match = UNIT_DIR_RE.search(part)
        if match:
            return f"Unit {int(match.group(1))}"
    return None


def discover_documents(input_dir: Path, excluded: List[Path]) -> List[Path]:
    excluded_resolved = {p.resolve() for p in excluded if p}
    files: List[Path] = []
    for path in sorted(input_dir.rglob("*")):
        if not path.is_file():
            continue
        if path.resolve() in excluded_resolved:
            continue
        if path.suffix.lower() in SUPPORTED_EXTENSIONS:
            files.append(path)
    return files


async def seed_units_and_chapters(db: aiosqlite.Connection, units_json_path: Path) -> Dict[int, str]:
    raw_units: List[Any] = json.loads(units_json_path.read_text(encoding="utf-8"))
    if not isinstance(raw_units, list):
        raise ValueError(f"{units_json_path} must contain a JSON array of units.")

    repo = SubjectRepository(db)
    unit_ids_by_num: Dict[int, str] = {}

    for idx, entry in enumerate(raw_units, 1):
        if isinstance(entry, str):
            unit_number = idx
            title = entry.strip()
            description = None
            chapters: List[Any] = []
        elif isinstance(entry, dict):
            unit_number = int(entry.get("unit_number", idx))
            title = str(entry["title"]).strip()
            description = entry.get("description")
            chapters = entry.get("chapters") or []
        else:
            raise ValueError(f"Unsupported unit entry at index {idx - 1}: {entry!r}")

        unit_id = await repo.create_unit(unit_number=unit_number, title=title, description=description)
        unit_ids_by_num[unit_number] = unit_id

        for ch_idx, ch in enumerate(chapters, 1):
            if isinstance(ch, str):
                await repo.create_chapter(unit_id=unit_id, chapter_number=ch_idx, title=ch.strip())
            elif isinstance(ch, dict):
                await repo.create_chapter(
                    unit_id=unit_id,
                    chapter_number=int(ch.get("chapter_number", ch_idx)),
                    title=str(ch["title"]).strip(),
                    description=ch.get("description"),
                )

    return unit_ids_by_num


async def seed_pyqs(
    db: aiosqlite.Connection,
    pyqs_json_path: Path,
    unit_ids_by_num: Dict[int, str],
) -> int:
    raw_pyqs: List[Any] = json.loads(pyqs_json_path.read_text(encoding="utf-8"))
    if not isinstance(raw_pyqs, list):
        raise ValueError(f"{pyqs_json_path} must contain a JSON array of PYQs.")

    repo = SubjectRepository(db)
    count = 0
    for idx, entry in enumerate(raw_pyqs):
        if not isinstance(entry, dict):
            raise ValueError(f"PYQ entry at index {idx} must be an object.")
        unit_num = entry.get("unit_number")
        unit_id = entry.get("unit_id")
        if not unit_id and unit_num is not None:
            unit_id = unit_ids_by_num.get(int(unit_num))
        await repo.insert_pyq(
            year=int(entry["year"]),
            question_text=str(entry["question_text"]).strip(),
            marks=int(entry.get("marks", 5)),
            exam_term=str(entry.get("exam_term", "Final")),
            unit_id=unit_id,
        )
        count += 1
    return count


async def build_package(args: argparse.Namespace) -> int:
    package_id = validate_package_id(args.package_id)
    input_dir = Path(args.input_dir).resolve()
    if not input_dir.is_dir():
        print(f"[ERROR] Input directory does not exist: {input_dir}", file=sys.stderr)
        return 1

    output_path = Path(args.output).resolve() if args.output else (REPO_ROOT / "dist-rssh" / f"{package_id}.rssh")
    units_json_path = Path(args.units_json).resolve() if args.units_json else None
    pyqs_json_path = Path(args.pyqs_json).resolve() if args.pyqs_json else None

    for opt_path in (units_json_path, pyqs_json_path):
        if opt_path and not opt_path.is_file():
            print(f"[ERROR] JSON metadata file not found: {opt_path}", file=sys.stderr)
            return 1

    docs = discover_documents(input_dir, [p for p in (units_json_path, pyqs_json_path) if p])
    if not docs:
        print(
            f"[ERROR] No supported documents ({', '.join(sorted(SUPPORTED_EXTENSIONS))}) found in {input_dir}",
            file=sys.stderr,
        )
        return 1

    embedding_model = args.embedding_model or settings.DEFAULT_EMBEDDING_MODEL
    original_data_dir = settings.DATA_DIR
    temp_root: Optional[tempfile.TemporaryDirectory[str]] = None

    try:
        if args.install:
            target_dir = settings.SUBJECTS_DIR / package_id
            if target_dir.exists():
                if not args.overwrite:
                    print(
                        f"[ERROR] Subject workspace '{package_id}' already exists at {target_dir}. "
                        "Pass --overwrite to rebuild it.",
                        file=sys.stderr,
                    )
                    return 1
                shutil.rmtree(target_dir)
        else:
            temp_root = tempfile.TemporaryDirectory(prefix="axiom_build_rssh_", ignore_cleanup_errors=True)
            settings.DATA_DIR = Path(temp_root.name)

        subject_dir = settings.SUBJECTS_DIR / package_id
        subject_dir.mkdir(parents=True, exist_ok=True)
        db_path = subject_dir / "subject.db"
        await init_subject_database(db_path)

        unit_ids_by_num: Dict[int, str] = {}
        pyq_count = 0
        async with aiosqlite.connect(db_path) as db:
            if units_json_path:
                unit_ids_by_num = await seed_units_and_chapters(db, units_json_path)
            if pyqs_json_path:
                pyq_count = await seed_pyqs(db, pyqs_json_path, unit_ids_by_num)

        manifest = SubjectManifest(
            package_id=package_id,
            subject_name=args.subject_name,
            academic_year=args.academic_year,
            version=args.version,
            teacher_name=args.teacher_name,
            institution_name=args.institution_name,
            embedding_model=embedding_model,
            embedding_provider="ollama",
        )
        (subject_dir / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")

        pipeline = IngestionPipeline(
            subject_id=package_id,
            embedding_model=embedding_model,
            allow_hash_fallback=args.allow_hash_fallback,
        )

        print(f"Building '{args.subject_name}' ({package_id}) from {len(docs)} document(s)...")
        total_chunks = 0
        total_vectors = 0
        providers_seen = set()

        for doc_path in docs:
            doc_type = infer_doc_type(doc_path, input_dir) if args.doc_type == "auto" else args.doc_type
            unit_hint = infer_unit_hint(doc_path, input_dir)
            result = await pipeline.process_document(
                file_path=doc_path,
                doc_type=doc_type,
                unit_id=unit_hint,
            )
            total_chunks += result["chunks_created"]
            total_vectors += result["vectors_indexed"]
            providers_seen.add(result["embedding_provider"])
            print(
                f"  [+] {doc_path.relative_to(input_dir)} | type={doc_type} | "
                f"unit={unit_hint or 'unassigned'} | pages={result['pages_extracted']} | "
                f"chunks={result['chunks_created']} | provider={result['embedding_provider']}"
            )
            if result.get("embedding_warning"):
                print(f"  [WARN] {result['embedding_warning']}", file=sys.stderr)

        effective_provider = (
            "mixed" if len(providers_seen) > 1 else (next(iter(providers_seen)) if providers_seen else "ollama")
        )
        compiled_path, final_manifest = await SubjectPackager.compile_package(
            subject_id=package_id,
            output_path=output_path,
            embedding_model=embedding_model,
            embedding_provider=effective_provider,
        )

        print("\nPackage compiled:")
        print(f"  Output:             {compiled_path}")
        print(f"  Size:               {compiled_path.stat().st_size:,} bytes")
        print(f"  Units:              {final_manifest.stats.units_count}")
        print(f"  Chapters:           {final_manifest.stats.chapters_count}")
        print(f"  Documents:          {final_manifest.stats.documents_count}")
        print(f"  Chunks:             {final_manifest.stats.chunks_count} (ingested {total_chunks})")
        print(f"  Vectors:            {final_manifest.stats.vectors_count} (indexed {total_vectors})")
        print(f"  PYQs:               {final_manifest.stats.pyqs_count} (seeded {pyq_count})")
        print(f"  Embedding Model:    {final_manifest.embedding_model} ({final_manifest.embedding_provider})")
        print(f"  Checksums Recorded: {len(final_manifest.checksums)} file(s)")

        if args.verify:
            is_valid, msg, _ = SubjectPackager.verify_package(compiled_path)
            if not is_valid:
                print(f"\n[ERROR] Verification failed: {msg}", file=sys.stderr)
                return 1
            print(f"  Verification:       PASS ({msg})")

        if args.install:
            print(f"  Installed To:       {subject_dir}")

        return 0
    except EmbeddingUnavailableError as exc:
        print(f"\n[ERROR] {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"\n[ERROR] Build failed: {exc}", file=sys.stderr)
        return 1
    finally:
        settings.DATA_DIR = original_data_dir
        gc.collect()
        if temp_root is not None:
            temp_root.cleanup()


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Compile PDF/DOCX/PPTX/TXT/MD course materials into a checksummed .rssh archive."
    )
    parser.add_argument("--input-dir", required=True, help="Folder containing course documents.")
    parser.add_argument("--package-id", required=True, help="Safe slug identifier (e.g. operating-systems).")
    parser.add_argument("--subject-name", required=True, help="Human-readable subject title.")
    parser.add_argument("--academic-year", default="2026-2027", help="Academic year label.")
    parser.add_argument("--version", default="1.0.0", help="Semantic package version.")
    parser.add_argument("--teacher-name", default="Faculty / Instructor", help="Author / instructor name.")
    parser.add_argument("--institution-name", default=None, help="Optional institution name.")
    parser.add_argument("--units-json", default=None, help="Optional JSON file defining units & chapters.")
    parser.add_argument("--pyqs-json", default=None, help="Optional JSON file defining past exam questions.")
    parser.add_argument(
        "--doc-type",
        default="auto",
        choices=["auto", "Syllabus", "Textbook", "Notes", "PYQ", "Assignment"],
        help="Document type label or 'auto' to infer from path.",
    )
    parser.add_argument("--embedding-model", default=None, help="Ollama embedding tag (default: all-minilm).")
    parser.add_argument("--output", default=None, help="Destination .rssh path (default: dist-rssh/<id>.rssh).")
    parser.add_argument(
        "--allow-hash-fallback",
        action="store_true",
        help="Explicitly allow deterministic hash vectors if Ollama is unreachable.",
    )
    parser.add_argument("--install", action="store_true", help="Also keep unpacked subject in local SUBJECTS_DIR.")
    parser.add_argument("--overwrite", action="store_true", help="Replace existing workspace when using --install.")
    parser.add_argument("--verify", action="store_true", help="Run SHA-256, SQLite, and LanceDB verification.")
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args()
    return asyncio.run(build_package(args))


if __name__ == "__main__":
    raise SystemExit(main())
