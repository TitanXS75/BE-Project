"""Verification test suite for Phase 4: Teacher Studio Tools (Zero-Mock Contract)."""

import asyncio
import shutil
from pathlib import Path
import aiosqlite
from fastapi.testclient import TestClient
from app.config import settings
from app.db.connection import init_subject_database
from app.db.repository import SubjectRepository
from app.ai.teacher.exam_builder import ExamPaperBuilder
from app.ai.teacher.pyq_analyzer import PYQTrendAnalyzer
from app.ai.teacher.slide_generator import LectureSlideGenerator
from app.main import app

client = TestClient(app)


async def seed_real_test_subject(subject_id: str):
    """Creates a real temporary SQLite subject database with units, documents, chunks, and PYQs."""
    subject_dir = settings.SUBJECTS_DIR / subject_id
    subject_dir.mkdir(parents=True, exist_ok=True)
    db_path = subject_dir / "subject.db"
    await init_subject_database(db_path)

    async with aiosqlite.connect(db_path) as db:
        repo = SubjectRepository(db)
        u1 = await repo.create_unit(1, "Database Normalization", "Functional dependencies and normal forms")
        u2 = await repo.create_unit(2, "Indexing & Query Processing", "B+ trees, hashing, query plans")
        doc_id = await repo.register_document("dbms_notes.txt", "Notes", 1024, unit_id=u1)
        await repo.insert_chunks([
            {
                "document_id": doc_id,
                "unit_id": u1,
                "chunk_index": 0,
                "text_content": (
                    "Database normalization organizes relational schemas to reduce redundancy and prevent "
                    "insertion, update, and deletion anomalies. Third normal form eliminates transitive dependencies."
                ),
                "page_number": 1,
            },
            {
                "document_id": doc_id,
                "unit_id": u2,
                "chunk_index": 1,
                "text_content": (
                    "B+ tree indexes keep all data pointers at leaf nodes linked sequentially, enabling efficient "
                    "range queries and logarithmic key lookups in disk-based database management systems."
                ),
                "page_number": 2,
            },
        ])
        await repo.insert_pyq(2024, "Explain 1NF, 2NF, 3NF and BCNF with an example.", marks=10, unit_id=u1)
        await repo.insert_pyq(2025, "Compare B+ trees with hash indexing for range queries.", marks=5, unit_id=u2)


async def test_exam_paper_builder(subject_id: str, empty_subject_id: str):
    print("\n--- 1. Testing Exam Question Paper Builder ---")
    builder = ExamPaperBuilder(subject_id=subject_id)
    paper = await builder.generate_exam_paper(
        exam_title="Mid-Semester Exam",
        total_marks=100,
        duration_minutes=180,
    )
    assert paper["total_marks"] == 100
    assert paper["institution_name"] == ""
    assert paper["academic_year"] == ""
    assert len(paper["sections"]) == 3
    assert paper["sections"][0]["marks_per_question"] == 2
    assert paper["sections"][1]["marks_per_question"] == 5
    assert paper["sections"][2]["marks_per_question"] == 10

    # Verify exported .docx does not inject fabricated institution or academic year
    import docx
    doc = docx.Document(paper["file_path"])
    header_text = "\n".join(p.text for p in doc.paragraphs[:5])
    assert "DEPARTMENT OF COMPUTER SCIENCE" not in header_text
    assert "UNIVERSITY FACULTY OF ENGINEERING" not in header_text
    assert "2026-2027" not in header_text

    # Unmatched units_included filter must raise ValueError
    try:
        await builder.generate_exam_paper(
            exam_title="Filtered Exam",
            units_included=["nonexistent-unit-id"],
        )
        raise AssertionError("Expected ValueError when units_included matches zero units")
    except ValueError as e:
        assert "selected syllabus units" in str(e).lower()

    # Empty subject (0 units) must raise ValueError instead of synthesizing fake units
    empty_builder = ExamPaperBuilder(subject_id=empty_subject_id)
    try:
        await empty_builder.generate_exam_paper(exam_title="Empty Exam")
        raise AssertionError("Expected ValueError when subject has zero syllabus units")
    except ValueError as e:
        assert "no syllabus units" in str(e).lower()

    print("[SUCCESS] Exam blueprint builder validated on real SQLite units/PYQs and rejects 0-unit subjects!")


async def test_pyq_analyzer(subject_id: str):
    print("\n--- 2. Testing PYQ Trend Analyzer (Real DB vs Empty DB) ---")
    analyzer = PYQTrendAnalyzer(subject_id=subject_id)
    analysis = await analyzer.analyze_trends()
    assert analysis["data_source"] == "sqlite_pyqs"
    assert analysis["total_pyqs_analyzed"] == 2
    assert len(analysis["unit_distribution"]) == 2
    assert len(analysis["high_probability_predictions"]) == 2

    empty_analyzer = PYQTrendAnalyzer(subject_id="nonexistent-empty-subject-xyz")
    empty_analysis = await empty_analyzer.analyze_trends()
    assert empty_analysis["total_pyqs_analyzed"] == 0
    assert empty_analysis["unit_distribution"] == []
    assert empty_analysis["high_probability_predictions"] == []
    print("[SUCCESS] PYQ analyzer returns real data only (zero fabricated defaults)!")


async def test_slide_generator(subject_id: str):
    print("\n--- 3. Testing Slide Generator (Real Chunks vs No Data) ---")
    generator = LectureSlideGenerator(subject_id=subject_id)
    res = await generator.generate_presentation(
        topic="Database Normalization",
        unit_title="Unit 1: Database Normalization",
    )
    assert res["status"] == "generated"
    pptx_path = Path(res["file_path"])
    assert pptx_path.exists()
    assert pptx_path.stat().st_size > 5000
    assert res["slides_count"] >= 2
    print(f"Created PPTX file: {res['filename']} ({res['generation_mode']}, {res['slides_count']} slides)")
    print("[SUCCESS] Slide generator validated on real indexed chunks!")


def test_teacher_api_endpoints(subject_id: str, empty_subject_id: str):
    print("\n--- 4. Testing Teacher API Endpoints ---")
    qp_res = client.post(
        "/api/v1/teacher/question-papers",
        json={"subject_id": subject_id, "exam_title": "End-Term Paper", "total_marks": 100},
    )
    assert qp_res.status_code == 200
    assert len(qp_res.json()["sections"]) == 3

    # Subject with 0 units must return HTTP 400 (validation error)
    qp_empty_res = client.post(
        "/api/v1/teacher/question-papers",
        json={"subject_id": empty_subject_id, "exam_title": "Empty Paper", "total_marks": 100},
    )
    assert qp_empty_res.status_code == 400
    assert "syllabus units" in qp_empty_res.json()["detail"].lower()

    pyq_res = client.get(f"/api/v1/teacher/pyq-trends/{subject_id}")
    assert pyq_res.status_code == 200
    assert pyq_res.json()["total_pyqs_analyzed"] == 2

    # When no LLM is reachable and no chunks exist, analyze-document & presentations return 503 cleanly
    an_res = client.post(
        "/api/v1/teacher/analyze-document",
        json={"subject_id": "nonexistent-empty-subject-xyz", "document_name": "test.txt", "document_text": "Hello world"},
    )
    assert an_res.status_code in (200, 503)

    pres_empty = client.post(
        "/api/v1/teacher/presentations",
        json={"subject_id": "nonexistent-empty-subject-xyz", "topic": "Quantum Gravity"},
    )
    assert pres_empty.status_code in (200, 503)
    print("[SUCCESS] Teacher API endpoints validated!")


async def test_curriculum_zero_chunk_count():
    print("\n--- 5. Testing Curriculum Chunk Count Accuracy (No Fallback 28) ---")
    zero_chunk_id = "test-zero-chunk-subject"
    subject_dir = settings.SUBJECTS_DIR / zero_chunk_id
    try:
        subject_dir.mkdir(parents=True, exist_ok=True)
        db_path = subject_dir / "subject.db"
        await init_subject_database(db_path)
        async with aiosqlite.connect(db_path) as db:
            repo = SubjectRepository(db)
            await repo.create_unit(1, "Empty Unit", "No documents ingested yet")

        cur_res = client.get(f"/api/v1/packages/{zero_chunk_id}/curriculum")
        assert cur_res.status_code == 200
        units = cur_res.json()["units"]
        assert len(units) == 1
        assert units[0]["chunks"] == 0, f"Expected 0 chunks, got {units[0]['chunks']}"
        print("[SUCCESS] Curriculum endpoint reports 0 chunks honestly!")
    finally:
        if subject_dir.exists():
            shutil.rmtree(subject_dir, ignore_errors=True)


async def main():
    subject_id = "test-teacher-subject"
    empty_subject_id = "test-empty-teacher-subject"
    try:
        await seed_real_test_subject(subject_id)
        empty_dir = settings.SUBJECTS_DIR / empty_subject_id
        empty_dir.mkdir(parents=True, exist_ok=True)
        await init_subject_database(empty_dir / "subject.db")

        await test_exam_paper_builder(subject_id, empty_subject_id)
        await test_pyq_analyzer(subject_id)
        await test_slide_generator(subject_id)
        test_teacher_api_endpoints(subject_id, empty_subject_id)
        await test_curriculum_zero_chunk_count()
        print("\n=======================================================")
        print("[ALL PHASE 4 TESTS COMPLETED AND VERIFIED SUCCESSFULLY]")
        print("=======================================================")
    finally:
        for sid in (subject_id, empty_subject_id):
            test_dir = settings.SUBJECTS_DIR / sid
            if test_dir.exists():
                shutil.rmtree(test_dir, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())
