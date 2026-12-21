"""Integrity, security, embedding-alignment, and CLI packager tests for .rssh archives."""

import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import aiosqlite
import docx
from pptx import Presentation

from app.ai.embeddings import EmbeddingGenerator, EmbeddingUnavailableError
from app.config import settings
from app.db.connection import init_app_database, init_subject_database
from app.db.repository import SubjectRepository
from app.rag.ingestion.extractor import DocumentExtractor
from app.rag.packaging.manifest import SubjectManifest
from app.rag.packaging.packager import SubjectPackager, validate_package_id
from app.rag.vector.lancedb_client import LanceVectorStore


REPO_ROOT = Path(__file__).resolve().parents[3]


async def _create_sample_subject(subject_id: str) -> Path:
    subject_dir = settings.SUBJECTS_DIR / subject_id
    if subject_dir.exists():
        shutil.rmtree(subject_dir, ignore_errors=True)
    subject_dir.mkdir(parents=True, exist_ok=True)
    db_path = subject_dir / "subject.db"
    await init_subject_database(db_path)

    async with aiosqlite.connect(db_path) as db:
        repo = SubjectRepository(db)
        u1 = await repo.create_unit(1, "Operating Systems Basics", "Processes and threads")
        doc_id = await repo.insert_document("os_intro.txt", "Notes", 256, unit_id=u1)
        await repo.insert_chunks([
            {
                "id": "chk_os_1",
                "document_id": doc_id,
                "unit_id": u1,
                "text_content": "Processes have isolated address spaces while threads share memory.",
                "page_number": 1,
            }
        ])

    store = LanceVectorStore(subject_dir / "vectors", dimension=4)
    store.add_vectors([
        {
            "id": "chk_os_1",
            "document_id": doc_id,
            "unit_id": u1,
            "text": "Processes have isolated address spaces while threads share memory.",
            "page_number": 1,
            "vector": [0.5, 0.5, 0.5, 0.5],
        }
    ])
    manifest = SubjectManifest(
        package_id=subject_id,
        subject_name="Operating Systems",
        embedding_dimension=4,
    )
    (subject_dir / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
    return subject_dir


def test_embedding_model_alignment_and_strict_fallback():
    manifest = SubjectManifest(package_id="align-check", subject_name="Align Check")
    assert manifest.embedding_model == settings.DEFAULT_EMBEDDING_MODEL == "all-minilm"

    # Point at an unused local port to deterministically simulate unreachable Ollama
    orig_url = settings.OLLAMA_BASE_URL
    settings.OLLAMA_BASE_URL = "http://127.0.0.1:1"
    try:
        strict_gen = EmbeddingGenerator(allow_hash_fallback=False)
        strict_gen._langchain_embedder = None
        try:
            asyncio.run(strict_gen.generate_embedding("test query"))
            raise AssertionError("Expected EmbeddingUnavailableError when fallback is disabled")
        except EmbeddingUnavailableError:
            pass

        opt_in_gen = EmbeddingGenerator(allow_hash_fallback=True)
        opt_in_gen._langchain_embedder = None
        vec = asyncio.run(opt_in_gen.generate_embedding("test query"))
        assert len(vec) == 384
        assert opt_in_gen.used_fallback is True
        assert opt_in_gen.provider_summary == "hash-fallback"
    finally:
        settings.OLLAMA_BASE_URL = orig_url
    print("[SUCCESS] Embedding model alignment and opt-in hash fallback verified!")


def test_package_id_validation():
    for bad in ("", "../evil", "a/b", "a\\b", "C:evil", ".."):
        try:
            validate_package_id(bad)
            raise AssertionError(f"Expected ValueError for unsafe package_id: {bad!r}")
        except ValueError:
            pass
    assert validate_package_id("cs-401_ml.v1") == "cs-401_ml.v1"
    print("[SUCCESS] package_id validation verified!")


async def test_checksums_zip_slip_and_vectors():
    subject_id = "test-rssh-integrity"
    orig_data_dir = settings.DATA_DIR
    with tempfile.TemporaryDirectory(prefix="axiom_rssh_test_", ignore_cleanup_errors=True) as tmp:
        settings.DATA_DIR = Path(tmp)
        try:
            await init_app_database()
            await _create_sample_subject(subject_id)
            rssh_path, manifest = await SubjectPackager.compile_package(subject_id)

            assert "subject.db" in manifest.checksums
            assert any(k.startswith("vectors/") for k in manifest.checksums)
            ok, msg, verified = SubjectPackager.verify_package(rssh_path)
            assert ok, f"Expected valid package, got: {msg}"
            assert verified is not None and verified.stats.vectors_count == 1

            # 1. Tamper with subject.db -> checksum mismatch
            tampered_db = Path(tmp) / "tampered_db.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(tampered_db, "w") as dst:
                for info in src.infolist():
                    data = src.read(info.filename)
                    if info.filename == "subject.db":
                        data = data[:-1] + bytes([data[-1] ^ 0xFF])
                    dst.writestr(info, data)
            ok, msg, _ = SubjectPackager.verify_package(tampered_db)
            assert not ok and "checksum mismatch" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 2. Strip checksums -> rejected
            no_checksums = Path(tmp) / "no_checksums.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(no_checksums, "w") as dst:
                for info in src.infolist():
                    data = src.read(info.filename)
                    if info.filename == "manifest.json":
                        m = json.loads(data.decode("utf-8"))
                        m["checksums"] = {}
                        data = json.dumps(m).encode("utf-8")
                    dst.writestr(info, data)
            ok, msg, _ = SubjectPackager.verify_package(no_checksums)
            assert not ok and "missing sha-256 checksums" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 3. Smuggle unlisted extra file -> rejected
            extra_file = Path(tmp) / "extra.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(extra_file, "w") as dst:
                for info in src.infolist():
                    dst.writestr(info, src.read(info.filename))
                dst.writestr("evil_extra.txt", b"unexpected")
            ok, msg, _ = SubjectPackager.verify_package(extra_file)
            assert not ok and "unverified files" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 4. Zip-Slip path traversal -> rejected
            zip_slip = Path(tmp) / "zip_slip.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(zip_slip, "w") as dst:
                for info in src.infolist():
                    dst.writestr(info, src.read(info.filename))
                dst.writestr("../escaped.txt", b"pwn")
            ok, msg, _ = SubjectPackager.verify_package(zip_slip)
            assert not ok and "traversal" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 5. Missing vectors/ when manifest declares vectors -> rejected
            missing_vec = Path(tmp) / "missing_vec.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(missing_vec, "w") as dst:
                for info in src.infolist():
                    if info.filename.startswith("vectors/"):
                        continue
                    data = src.read(info.filename)
                    if info.filename == "manifest.json":
                        m = json.loads(data.decode("utf-8"))
                        m["checksums"] = {k: v for k, v in m["checksums"].items() if not k.startswith("vectors/")}
                        data = json.dumps(m).encode("utf-8")
                    dst.writestr(info, data)
            ok, msg, _ = SubjectPackager.verify_package(missing_vec)
            assert not ok and "vectors/" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 6. Malicious package_id in manifest -> rejected
            bad_id = Path(tmp) / "bad_id.rssh"
            with zipfile.ZipFile(rssh_path, "r") as src, zipfile.ZipFile(bad_id, "w") as dst:
                for info in src.infolist():
                    data = src.read(info.filename)
                    if info.filename == "manifest.json":
                        m = json.loads(data.decode("utf-8"))
                        m["package_id"] = "../../escape"
                        data = json.dumps(m).encode("utf-8")
                    dst.writestr(info, data)
            ok, msg, _ = SubjectPackager.verify_package(bad_id)
            assert not ok and "package_id" in msg.lower(), f"Unexpected result: {ok}, {msg}"

            # 7. Clean unpack round-trip succeeds
            target_dir, unpacked = await SubjectPackager.unpack_package(rssh_path)
            assert unpacked.package_id == subject_id
            assert (target_dir / "manifest.json").exists()
            assert (target_dir / "subject.db").exists()
            assert (target_dir / "vectors" / "chunks.lance").exists()
            print("[SUCCESS] SHA-256, Zip-Slip, package_id, and LanceDB vector verification passed!")
        finally:
            settings.DATA_DIR = orig_data_dir


def test_docx_pptx_and_cli_build_script():
    with tempfile.TemporaryDirectory(prefix="axiom_cli_rssh_", ignore_cleanup_errors=True) as tmp:
        course_dir = Path(tmp) / "course"
        unit1_dir = course_dir / "unit_1"
        unit1_dir.mkdir(parents=True, exist_ok=True)

        # Create real DOCX
        d = docx.Document()
        d.add_paragraph("Deadlock occurs when processes wait cyclically for resources.")
        docx_path = unit1_dir / "deadlock_notes.docx"
        d.save(str(docx_path))

        # Create real PPTX
        p = Presentation()
        slide = p.slides.add_slide(p.slide_layouts[1])
        slide.shapes.title.text = "Virtual Memory"
        slide.placeholders[1].text = "Paging eliminates external fragmentation."
        pptx_path = course_dir / "unit_2" / "virtual_memory_slides.pptx"
        pptx_path.parent.mkdir(parents=True, exist_ok=True)
        p.save(str(pptx_path))

        # Confirm extractor handles both
        assert "Deadlock" in DocumentExtractor.extract_text_from_file(docx_path)[0]["text"]
        assert "Virtual Memory" in DocumentExtractor.extract_text_from_file(pptx_path)[0]["text"]

        units_json = course_dir / "units.json"
        units_json.write_text(json.dumps([
            {"unit_number": 1, "title": "Processes & Deadlocks", "chapters": ["Deadlock Conditions"]},
            {"unit_number": 2, "title": "Memory Management", "chapters": ["Paging"]},
        ]), encoding="utf-8")

        pyqs_json = course_dir / "pyqs.json"
        pyqs_json.write_text(json.dumps([
            {"year": 2025, "exam_term": "End-Sem", "question_text": "Explain Coffman conditions.", "marks": 10, "unit_number": 1}
        ]), encoding="utf-8")

        out_rssh = Path(tmp) / "cli-os.rssh"
        script_path = REPO_ROOT / "scripts" / "build_rssh.py"

        # Without --allow-hash-fallback and no Ollama reachable, CLI must refuse (non-zero)
        env_no_ollama = dict(**__import__("os").environ, OLLAMA_BASE_URL="http://127.0.0.1:1")
        refused = subprocess.run(
            [
                sys.executable, str(script_path),
                "--input-dir", str(course_dir),
                "--package-id", "cli-os",
                "--subject-name", "Operating Systems CLI",
                "--units-json", str(units_json),
                "--pyqs-json", str(pyqs_json),
                "--output", str(out_rssh),
            ],
            env=env_no_ollama,
            capture_output=True,
            text=True,
        )
        assert refused.returncode != 0, "CLI must refuse to silently build with hash vectors"
        assert not out_rssh.exists()

        # With explicit --allow-hash-fallback and --verify, CLI builds and validates end-to-end
        built = subprocess.run(
            [
                sys.executable, str(script_path),
                "--input-dir", str(course_dir),
                "--package-id", "cli-os",
                "--subject-name", "Operating Systems CLI",
                "--units-json", str(units_json),
                "--pyqs-json", str(pyqs_json),
                "--output", str(out_rssh),
                "--allow-hash-fallback",
                "--verify",
            ],
            env=env_no_ollama,
            capture_output=True,
            text=True,
        )
        assert built.returncode == 0, f"CLI build failed:\nSTDOUT:\n{built.stdout}\nSTDERR:\n{built.stderr}"
        assert out_rssh.exists()

        ok, msg, manifest = SubjectPackager.verify_package(out_rssh)
        assert ok and manifest is not None, msg
        assert manifest.embedding_provider == "hash-fallback"
        assert manifest.stats.units_count == 2
        assert manifest.stats.documents_count == 2
        assert manifest.stats.pyqs_count == 1
        assert manifest.stats.vectors_count == manifest.stats.chunks_count > 0
        print("[SUCCESS] DOCX/PPTX extraction and scripts/build_rssh.py CLI round-trip passed!")


def main():
    test_embedding_model_alignment_and_strict_fallback()
    test_package_id_validation()
    asyncio.run(test_checksums_zip_slip_and_vectors())
    test_docx_pptx_and_cli_build_script()
    print("\n=======================================================")
    print("[ALL RSSH INTEGRITY & PIPELINE TESTS PASSED]")
    print("=======================================================")


if __name__ == "__main__":
    main()
