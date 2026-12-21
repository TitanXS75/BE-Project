"""Previous Year Question Paper (PYQ) Frequency & Trend Analyzer."""

import json
import re
from collections import Counter
from typing import Any, Dict, List, Optional
import aiosqlite
from app.config import settings
from app.db.repository import SubjectRepository
from app.ai.llm_client import generate_json_completion


class PYQTrendAnalyzer:
    def __init__(self, subject_id: str):
        self.subject_id = subject_id
        self.subject_dir = settings.SUBJECTS_DIR / subject_id
        self.db_path = self.subject_dir / "subject.db"

    @staticmethod
    def _yield_label(pct: float) -> str:
        if pct >= 28:
            return "Critical"
        if pct >= 22:
            return "High"
        return "Medium"

    async def analyze_trends(
        self,
        cloud_api_key: Optional[str] = None,
        cloud_provider: Optional[str] = "gemini",
        cloud_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Calculates unit-wise marks distribution, topic recurrence rates, and predicts high-probability exam topics."""
        subject_name = self.subject_id.replace("-", " ").title()
        manifest_path = self.subject_dir / "manifest.json"
        if manifest_path.exists():
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                subject_name = manifest.get("subject_name") or subject_name
            except Exception:
                pass

        pyqs: List[Dict[str, Any]] = []
        units: List[Dict[str, Any]] = []
        chapters: List[Dict[str, Any]] = []
        doc_counts_by_unit: Counter = Counter()

        if self.db_path.exists():
            async with aiosqlite.connect(self.db_path) as db:
                db.row_factory = aiosqlite.Row
                repo = SubjectRepository(db)
                pyqs = await repo.list_pyqs()
                units = await repo.list_units()
                chapters = await repo.list_chapters()
                docs = await repo.list_documents()
                for d in docs:
                    if d.get("unit_id"):
                        doc_counts_by_unit[d["unit_id"]] += max(1, d.get("chunk_count") or 1)

        # 1. Unit-wise marks distribution (strictly from real SQLite data)
        years = sorted({int(q["year"]) for q in pyqs if q.get("year")})
        years_span = f"{years[0]} - {years[-1]}" if len(years) >= 2 else (str(years[0]) if years else "")

        if pyqs:
            total_marks = sum(int(q.get("marks") or 5) for q in pyqs)
            unit_marks: Dict[str, int] = {}
            unit_qcounts: Dict[str, int] = {}
            for q in pyqs:
                uid = q.get("unit_id") or "General"
                unit_marks[uid] = unit_marks.get(uid, 0) + int(q.get("marks") or 5)
                unit_qcounts[uid] = unit_qcounts.get(uid, 0) + 1

            unit_breakdown = []
            for u in units:
                uid = u["id"]
                u_marks = unit_marks.get(uid, 0)
                pct = round((u_marks / total_marks) * 100, 1) if total_marks > 0 else 0.0
                unit_breakdown.append({
                    "unit_id": uid,
                    "unit_number": u.get("unit_number", 1),
                    "title": u.get("title", ""),
                    "historical_marks_weightage_pct": pct,
                    "questions_count": unit_qcounts.get(uid, 0),
                    "yield_level": self._yield_label(pct),
                })
            known_ids = {u["id"] for u in units}
            for uid, marks in unit_marks.items():
                if uid not in known_ids:
                    pct = round((marks / total_marks) * 100, 1) if total_marks > 0 else 0.0
                    unit_breakdown.append({
                        "unit_id": uid,
                        "unit_number": len(unit_breakdown) + 1,
                        "title": uid,
                        "historical_marks_weightage_pct": pct,
                        "questions_count": unit_qcounts.get(uid, 0),
                        "yield_level": self._yield_label(pct),
                    })
        elif units and sum(doc_counts_by_unit.values()) > 0:
            total_chunks = sum(doc_counts_by_unit.get(u["id"], 0) for u in units)
            unit_breakdown = []
            for u in units:
                uid = u["id"]
                pct = round((doc_counts_by_unit.get(uid, 0) / total_chunks) * 100, 1) if total_chunks > 0 else 0.0
                unit_breakdown.append({
                    "unit_id": uid,
                    "unit_number": u.get("unit_number", 1),
                    "title": u.get("title", ""),
                    "historical_marks_weightage_pct": pct,
                    "questions_count": 0,
                    "yield_level": self._yield_label(pct),
                })
        else:
            unit_breakdown = []

        # 2. High-probability predictions
        predictions: List[Dict[str, Any]] = []
        if pyqs:
            # Group recurring PYQs by normalized text signature / frequency score
            sorted_pyqs = sorted(
                pyqs,
                key=lambda q: (float(q.get("frequency_score") or 1.0), int(q.get("marks") or 5), int(q.get("year") or 0)),
                reverse=True,
            )
            seen_keys = set()
            for q in sorted_pyqs:
                qtext = re.sub(r"\s+", " ", str(q.get("question_text", ""))).strip()
                if not qtext:
                    continue
                sig = qtext.lower()[:45]
                if sig in seen_keys:
                    continue
                seen_keys.add(sig)
                freq = float(q.get("frequency_score") or 1.0)
                marks = int(q.get("marks") or 5)
                year = q.get("year") or "recent"
                prob = min(0.96, round(0.62 + min(freq, 5.0) * 0.06 + (0.04 if marks >= 10 else 0.0), 2))
                predictions.append({
                    "topic": qtext if len(qtext) <= 95 else qtext[:92].rstrip() + "...",
                    "probability_score": prob,
                    "expected_marks": f"{marks} Marks",
                    "recurrence_history": f"Recorded in {year} ({q.get('exam_term') or 'Exam'}) with frequency weight {freq:.1f}.",
                })
                if len(predictions) >= 6:
                    break
        else:
            predictions = []

        return {
            "subject_id": self.subject_id,
            "subject_name": subject_name,
            "total_pyqs_analyzed": len(pyqs),
            "years_span": years_span,
            "unit_distribution": unit_breakdown,
            "high_probability_predictions": predictions,
            "data_source": "sqlite_pyqs" if pyqs else "none",
        }
