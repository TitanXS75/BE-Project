"""Feynman Teach-Back Evaluator supporting Local Ollama & Cloud AI models."""

import json
from typing import Any, Dict, List, Optional
from app.config import settings
from app.rag.retrieval.retriever import HybridRetriever
from app.ai.llm_client import generate_json_completion


class TeachBackEvaluator:
    def __init__(self, subject_id: str):
        self.subject_id = subject_id
        self.subject_dir = settings.SUBJECTS_DIR / subject_id
        self.retriever = HybridRetriever(subject_id=subject_id)

    def _get_subject_name(self) -> str:
        manifest_path = self.subject_dir / "manifest.json"
        if manifest_path.exists():
            try:
                data = json.loads(manifest_path.read_text(encoding="utf-8"))
                if data.get("subject_name"):
                    return str(data["subject_name"])
            except Exception:
                pass
        return self.subject_id.replace("-", " ").title()

    async def evaluate_explanation(
        self,
        concept: str,
        student_explanation: str,
        cloud_api_key: Optional[str] = None,
        cloud_provider: Optional[str] = "gemini",
        cloud_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Evaluates student explanation against course textbook ground truth using Feynman rubric."""
        subject_name = self._get_subject_name()

        retrieved_chunks = []
        try:
            retrieved_chunks = await self.retriever.retrieve(query=concept, limit=3)
        except Exception:
            pass
        context_snippets = [r["text_content"] for r in retrieved_chunks if r.get("text_content")]
        ref_text = context_snippets[0][:300] if context_snippets else f"Prescribed {subject_name} Syllabus and Textbooks"

        prompt = (
            f"You are a master Feynman pedagogical examiner evaluating a student's explanation.\n"
            f"Course Subject: {subject_name}\n"
            f"Target Concept: {concept}\n"
            f"Curriculum Reference Truth: {ref_text}\n"
            f'Student Explanation: "{student_explanation}"\n\n'
            "Evaluate their intuition. Return strictly a JSON object with this structure:\n"
            "{\n"
            '  "comprehension_score": <number 0-100>,\n'
            '  "grade": "<Mastery Level (A+) | Proficient (B+) | Developing (C)>",\n'
            '  "strengths": ["<strength 1>", "<strength 2>"],\n'
            '  "missing_nuances": ["<missing nuance 1>", "<missing nuance 2>"],\n'
            '  "suggested_analogy": "<a simple intuitive real-world analogy>",\n'
            '  "socratic_challenge": "<a deep thought-provoking follow-up question>"\n'
            "}"
        )

        eval_json = await generate_json_completion(
            prompt=prompt,
            system_prompt="You are a rigorous academic examiner applying the Feynman technique. Output valid JSON only.",
            cloud_api_key=cloud_api_key,
            cloud_provider=cloud_provider,
            cloud_model=cloud_model,
            temperature=0.3,
        )
        if eval_json and "comprehension_score" in eval_json:
            eval_json["concept"] = concept
            eval_json["textbook_ground_truth_reference"] = ref_text
            return eval_json

        raise RuntimeError(
            "No AI model is reachable (local Ollama or Cloud AI API key required) to evaluate teach-back explanations."
        )
