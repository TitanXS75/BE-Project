"""Subject-aware Adaptive Study Planner reading real syllabus units from SQLite."""

import json
from typing import Any, Dict, List, Optional
import aiosqlite
from app.config import settings
from app.db.repository import SubjectRepository


class StudyPlanner:
    @staticmethod
    async def generate_study_plan(
        days_remaining: int = 14,
        daily_hours: float = 2.0,
        subject_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Generates a structured day-by-day revision timetable aligned to actual syllabus units."""
        days = max(1, min(int(days_remaining or 14), 60))
        hours = max(0.5, min(float(daily_hours or 2.0), 12.0))

        subject_name = (subject_id or "Course").replace("-", " ").title()
        units: List[Dict[str, Any]] = []
        chapters: List[Dict[str, Any]] = []

        if subject_id:
            subject_dir = settings.SUBJECTS_DIR / subject_id
            manifest_path = subject_dir / "manifest.json"
            if manifest_path.exists():
                try:
                    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                    subject_name = manifest.get("subject_name") or subject_name
                except Exception:
                    pass
            db_path = subject_dir / "subject.db"
            if db_path.exists():
                try:
                    async with aiosqlite.connect(db_path) as db:
                        repo = SubjectRepository(db)
                        units = await repo.list_units()
                        chapters = await repo.list_chapters()
                except Exception:
                    pass

        # Build ordered topic sequence from real syllabus units/chapters
        topics: List[str] = []
        if chapters:
            unit_titles = {u["id"]: f"Unit {u.get('unit_number', 1)}" for u in units}
            for ch in chapters:
                prefix = unit_titles.get(ch.get("unit_id", ""), "")
                title = ch.get("title", "").strip()
                if title:
                    topics.append(f"{prefix}: {title}" if prefix else title)
        if not topics and units:
            for u in units:
                num = u.get("unit_number", 1)
                title = u.get("title", "").strip()
                topics.append(f"Unit {num}: {title}")
                topics.append(f"Unit {num}: Key Derivations & Problem Practice")
        if not topics:
            topics = [
                f"{subject_name} Foundations & Core Definitions",
                f"{subject_name} Core Methods & Derivations",
                f"{subject_name} Analytical Techniques & Proofs",
                f"{subject_name} Applied Systems & Case Studies",
            ]

        practice_cycle = [
            "5 Short Questions & Key Notes",
            "Adaptive Quiz Drill",
            "Feynman Teach-Back Exercise",
            "PYQ Pattern Review",
            "Problem Solving Practice",
        ]

        schedule: List[Dict[str, Any]] = []
        for day in range(1, days + 1):
            if days >= 4 and day == days:
                schedule.append({
                    "day": day,
                    "focus": f"Final Quick Revision & High-Yield {subject_name} Blueprint",
                    "practice": "Formula & Key Concept Recap",
                })
            elif days >= 7 and day == days // 2:
                schedule.append({
                    "day": day,
                    "focus": f"Mid-Revision Diagnostic Mock Exam ({subject_name})",
                    "practice": "Timed Full-Syllabus Practice",
                })
            elif days >= 10 and day == days - 1:
                schedule.append({
                    "day": day,
                    "focus": "Weak Area Consolidation & Socratic Review",
                    "practice": "Feynman Drills",
                })
            elif days >= 10 and day == days - 2:
                schedule.append({
                    "day": day,
                    "focus": f"Full Syllabus Mock Test ({subject_name})",
                    "practice": "Timed 3-Hour Paper",
                })
            else:
                focus = topics[(day - 1) % len(topics)]
                practice = practice_cycle[(day - 1) % len(practice_cycle)]
                schedule.append({
                    "day": day,
                    "focus": focus,
                    "practice": practice,
                })

        return {
            "subject_id": subject_id,
            "subject_name": subject_name,
            "days_plan": days,
            "daily_target_hours": hours,
            "total_study_hours": round(days * hours, 1),
            "schedule": schedule,
        }
