"""Security tests verifying path-traversal protection across subject/package/material routes."""

import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


TRAVERSAL_IDS = [
    "..%2F..%2Fetc",
    "..%5C..%5Cwindows",
    "bad subject with spaces",
    ".hidden-dir",
    "sub..dir",
]


def test_path_traversal_rejected_on_read_and_download_routes():
    orig_data_dir = settings.DATA_DIR
    orig_require_auth = settings.REQUIRE_AUTH_TOKEN

    with tempfile.TemporaryDirectory(prefix="axiom_traversal_test_") as tmpdir:
        settings.DATA_DIR = Path(tmpdir)
        settings.REQUIRE_AUTH_TOKEN = False

        try:
            # Create a sentinel file outside subjects/ to confirm it can never be read
            secret_file = Path(tmpdir) / "secret.txt"
            secret_file.write_text("TOP_SECRET", encoding="utf-8")

            # Create one valid subject directory with generated_materials
            valid_dir = settings.SUBJECTS_DIR / "valid-subject"
            materials_dir = valid_dir / "generated_materials"
            materials_dir.mkdir(parents=True, exist_ok=True)
            (materials_dir / "notes.pdf").write_bytes(b"%PDF-1.4 sample")

            with TestClient(app) as client:
                # 1. GET /documents/{subject_id}/list
                for bad_id in TRAVERSAL_IDS:
                    res = client.get(f"/api/v1/documents/{bad_id}/list")
                    assert res.status_code in (400, 404), (
                        f"Expected 400/404 for /documents/{bad_id}/list, got {res.status_code}"
                    )
                    assert "TOP_SECRET" not in res.text

                # Direct bad id that stays a single segment still returns 400
                res = client.get("/api/v1/documents/.hidden/list")
                assert res.status_code == 400

                # 2. GET /packages/{package_id}/curriculum
                for bad_id in TRAVERSAL_IDS:
                    res = client.get(f"/api/v1/packages/{bad_id}/curriculum")
                    assert res.status_code in (400, 404), (
                        f"Expected 400/404 for /packages/{bad_id}/curriculum, got {res.status_code}"
                    )
                    assert "TOP_SECRET" not in res.text

                res = client.get("/api/v1/packages/.hidden/curriculum")
                assert res.status_code == 400

                # 3. GET /packages/inspect/{package_id}
                for bad_id in TRAVERSAL_IDS:
                    res = client.get(f"/api/v1/packages/inspect/{bad_id}")
                    assert res.status_code in (400, 404), (
                        f"Expected 400/404 for /packages/inspect/{bad_id}, got {res.status_code}"
                    )
                    assert "TOP_SECRET" not in res.text

                res = client.get("/api/v1/packages/inspect/.hidden")
                assert res.status_code == 400

                # 4. GET /teacher/pyq-trends/{subject_id}
                res = client.get("/api/v1/teacher/pyq-trends/.hidden")
                assert res.status_code == 400
                for bad_id in TRAVERSAL_IDS:
                    res = client.get(f"/api/v1/teacher/pyq-trends/{bad_id}")
                    assert res.status_code in (400, 404), (
                        f"Expected 400/404 for /teacher/pyq-trends/{bad_id}, got {res.status_code}"
                    )
                    assert "TOP_SECRET" not in res.text

                # 5. GET /teacher/download-material/{subject_id}/{filename}
                res = client.get("/api/v1/teacher/download-material/.hidden/notes.pdf")
                assert res.status_code == 400
                for bad_file in ("..%2F..%2Fsecret.txt", "..%5Csecret.txt", "sub..file.pdf"):
                    res = client.get(f"/api/v1/teacher/download-material/valid-subject/{bad_file}")
                    assert res.status_code in (400, 404), (
                        f"Expected 400/404 for download-material/{bad_file}, got {res.status_code}"
                    )
                    assert "TOP_SECRET" not in res.text

                # Valid material download still succeeds
                ok_res = client.get("/api/v1/teacher/download-material/valid-subject/notes.pdf")
                assert ok_res.status_code == 200
                assert ok_res.content == b"%PDF-1.4 sample"

                # 6. POST body subject_id validation on teacher, student, and chat endpoints
                for endpoint, body in [
                    ("/api/v1/teacher/question-papers", {"subject_id": "../secret"}),
                    ("/api/v1/teacher/presentations", {"subject_id": "../secret", "topic": "Intro"}),
                    ("/api/v1/teacher/analyze-document", {"subject_id": "../secret", "document_name": "a.txt", "document_text": "hello"}),
                    ("/api/v1/student/quizzes/generate", {"subject_id": "../secret"}),
                    ("/api/v1/student/teach-back/evaluate", {"subject_id": "../secret", "concept": "X", "student_explanation": "Y"}),
                    ("/api/v1/student/study-plan", {"subject_id": "../secret"}),
                    ("/api/v1/chat/stream", {"subject_id": "../secret", "message": "Hi"}),
                ]:
                    res = client.post(endpoint, json=body)
                    assert res.status_code == 400, (
                        f"Expected 400 for {endpoint} with traversal subject_id, got {res.status_code}: {res.text}"
                    )
        finally:
            settings.DATA_DIR = orig_data_dir
            settings.REQUIRE_AUTH_TOKEN = orig_require_auth

    print("[SUCCESS] All path-traversal checks passed!")


if __name__ == "__main__":
    test_path_traversal_rejected_on_read_and_download_routes()
