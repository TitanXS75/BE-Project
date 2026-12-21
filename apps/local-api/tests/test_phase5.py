"""Verification test suite for Phase 5: Student Learning Tools (Zero-Mock Contract)."""

import asyncio
import shutil
import aiosqlite
from fastapi.testclient import TestClient
from app.config import settings
from app.db.connection import init_subject_database
from app.db.repository import SubjectRepository
from app.ai.student.quiz_generator import QuizGenerator
from app.ai.student.study_planner import StudyPlanner
from app.main import app

client = TestClient(app)


async def seed_subject_units(subject_id: str):
    subject_dir = settings.SUBJECTS_DIR / subject_id
    subject_dir.mkdir(parents=True, exist_ok=True)
    db_path = subject_dir / "subject.db"
    await init_subject_database(db_path)
    async with aiosqlite.connect(db_path) as db:
        repo = SubjectRepository(db)
        await repo.create_unit(1, "Relational Model", "Keys, schemas, relational algebra")
        await repo.create_unit(2, "Normalization", "1NF, 2NF, 3NF, BCNF")


def test_quiz_grader():
    print("\n--- 1. Testing Automated Quiz Grader ---")
    sample = [
        {"id": "q1", "question": "Test Q1", "options": ["A", "B", "C", "D"], "correct": 1, "correct_option": "B"},
        {"id": "q2", "question": "Test Q2", "options": ["A", "B", "C", "D"], "correct": 2, "correct_option": "C"},
    ]
    grading = QuizGenerator.grade_quiz(sample, {"q1": "B", "q2": "WRONG"})
    assert grading["total_questions"] == 2
    assert grading["correct_answers"] == 1
    assert grading["score_percentage"] == 50.0
    print("[SUCCESS] Automated quiz grader validated!")


async def test_study_plan(subject_id: str):
    print("\n--- 2. Testing Subject-Aware Study Planner ---")
    plan = await StudyPlanner.generate_study_plan(
        days_remaining=7,
        daily_hours=2.5,
        subject_id=subject_id,
    )
    assert plan["days_plan"] == 7
    assert len(plan["schedule"]) == 7
    assert any("Relational Model" in item["focus"] or "Normalization" in item["focus"] for item in plan["schedule"])
    print(f"Generated {plan['days_plan']}-day study plan grounded in real SQLite units.")
    print("[SUCCESS] Study timetable planner validated!")


def test_student_api_endpoints(subject_id: str):
    print("\n--- 3. Testing Student API Endpoints (Zero-Mock Contract) ---")
    # Without an LLM running, quiz/teach-back must return 503 instead of fake data (200 if Ollama IS running)
    qz_res = client.post("/api/v1/student/quizzes/generate", json={"subject_id": subject_id, "questions_count": 2})
    assert qz_res.status_code in (200, 503)

    tb_res = client.post(
        "/api/v1/student/teach-back/evaluate",
        json={"subject_id": subject_id, "concept": "Normalization", "student_explanation": "Reduces redundancy."},
    )
    assert tb_res.status_code in (200, 503)

    # Deprecated flashcards endpoint must return 404
    fc_res = client.post("/api/v1/student/flashcards/generate", json={"subject_id": subject_id, "count": 3})
    assert fc_res.status_code == 404

    # Study plan endpoint reads real SQLite units
    sp_res = client.post("/api/v1/student/study-plan", json={"subject_id": subject_id, "days_remaining": 10, "daily_hours": 2.0})
    assert sp_res.status_code == 200
    assert sp_res.json()["days_plan"] == 10
    assert len(sp_res.json()["schedule"]) == 10

    print("[SUCCESS] All Student API endpoints validated!")


async def main():
    subject_id = "test-student-subject"
    try:
        await seed_subject_units(subject_id)
        test_quiz_grader()
        await test_study_plan(subject_id)
        test_student_api_endpoints(subject_id)
        print("\n=======================================================")
        print("[ALL PHASE 5 TESTS COMPLETED AND VERIFIED SUCCESSFULLY]")
        print("=======================================================")
    finally:
        test_dir = settings.SUBJECTS_DIR / subject_id
        if test_dir.exists():
            shutil.rmtree(test_dir, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())
