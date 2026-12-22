"""Verification suite for Part 7: Local SQLite authentication, session revocation, and backend hardening."""

import sqlite3
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import settings
from app.db.auth_repository import hash_password, verify_password
from app.main import app


def test_password_hashing_and_constant_time_verify():
    pw = "SuperSecret!2026"
    h1 = hash_password(pw)
    h2 = hash_password(pw)
    assert h1 != h2, "Salted hashes for the same password must differ"
    assert pw not in h1
    assert h1.startswith("pbkdf2_sha256$")
    assert verify_password(pw, h1) is True
    assert verify_password("wrong-password", h1) is False
    assert verify_password(pw, "malformed-hash") is False
    print("[SUCCESS] Salted PBKDF2-SHA256 hashing verified!")


def test_auth_lifecycle_and_hardening():
    orig_data_dir = settings.DATA_DIR
    orig_require_auth = settings.REQUIRE_AUTH_TOKEN
    orig_local_token = settings.LOCAL_API_TOKEN

    with tempfile.TemporaryDirectory(prefix="axiom_auth_test_") as tmpdir:
        settings.DATA_DIR = Path(tmpdir)
        settings.REQUIRE_AUTH_TOKEN = False
        settings.LOCAL_API_TOKEN = "ipc-test-secret-123"

        try:
            with TestClient(app) as client:
                # 1. Hardening defaults & security headers
                assert settings.DEBUG is False, "DEBUG must default to False"
                health_res = client.get("/api/v1/health")
                assert health_res.status_code == 200
                assert health_res.headers.get("x-content-type-options") == "nosniff"
                assert health_res.headers.get("x-frame-options") == "DENY"
                assert health_res.headers.get("referrer-policy") == "no-referrer"

                # 2. Initial auth status
                status_res = client.get("/api/v1/auth/status")
                assert status_res.status_code == 200
                assert status_res.json()["local_auth_enabled"] is True
                assert status_res.json()["users_count"] == 0

                # 3. Short password rejected
                short_res = client.post(
                    "/api/v1/auth/register",
                    json={
                        "full_name": "Test Student",
                        "email": "student@campus.edu",
                        "password": "123",
                        "role": "student",
                    },
                )
                assert short_res.status_code == 422

                # 4. Register new student
                reg_res = client.post(
                    "/api/v1/auth/register",
                    json={
                        "full_name": "Aarav Mehta",
                        "email": "Aarav@Campus.edu",
                        "password": "securePassword1",
                        "role": "student",
                        "id_number": "CS2026-014",
                        "department": "Computer Science",
                        "remember_device": True,
                    },
                )
                assert reg_res.status_code == 201, reg_res.text
                reg_data = reg_res.json()
                assert reg_data["provider"] == "local"
                assert reg_data["user"]["role"] == "student"
                assert reg_data["user"]["name"] == "Aarav Mehta"
                assert "password_hash" not in reg_data["user"]
                token = reg_data["token"]
                assert len(token) >= 20

                # Confirm plaintext password and raw token are NOT stored in SQLite
                conn = sqlite3.connect(settings.APP_DB_PATH)
                stored_pw = conn.execute("SELECT password_hash FROM users LIMIT 1").fetchone()[0]
                stored_tok = conn.execute("SELECT token_hash FROM user_sessions LIMIT 1").fetchone()[0]
                conn.close()
                assert "securePassword1" not in stored_pw
                assert token != stored_tok

                # 5. Duplicate registration rejected (case-insensitive)
                dup_res = client.post(
                    "/api/v1/auth/register",
                    json={
                        "full_name": "Duplicate",
                        "email": "aarav@campus.edu",
                        "password": "securePassword1",
                        "role": "student",
                    },
                )
                assert dup_res.status_code == 409

                # 6. Wrong password & wrong role rejected
                bad_pw_res = client.post(
                    "/api/v1/auth/login",
                    json={"email": "aarav@campus.edu", "password": "wrongPassword", "role": "student"},
                )
                assert bad_pw_res.status_code == 401

                bad_role_res = client.post(
                    "/api/v1/auth/login",
                    json={"email": "aarav@campus.edu", "password": "securePassword1", "role": "teacher"},
                )
                assert bad_role_res.status_code == 403

                # 7. Valid login issues fresh token
                login_res = client.post(
                    "/api/v1/auth/login",
                    json={"email": "aarav@campus.edu", "password": "securePassword1", "role": "student"},
                )
                assert login_res.status_code == 200
                login_token = login_res.json()["token"]

                # 8. /auth/me validates bearer token
                assert client.get("/api/v1/auth/me").status_code == 401
                assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer bogus"}).status_code == 401
                me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login_token}"})
                assert me_res.status_code == 200
                assert me_res.json()["user"]["email"] == "Aarav@Campus.edu"

                # 9. Mutation guard enforcement when AXIOM_REQUIRE_AUTH is enabled
                settings.REQUIRE_AUTH_TOKEN = True
                assert client.post("/api/v1/student/study-plan", json={"days_remaining": 7, "daily_hours": 2}).status_code == 401
                assert client.post(
                    "/api/v1/student/study-plan",
                    json={"days_remaining": 7, "daily_hours": 2},
                    headers={"X-Axiom-Local-Token": "wrong-secret"},
                ).status_code == 401
                ok_session_res = client.post(
                    "/api/v1/student/study-plan",
                    json={"days_remaining": 7, "daily_hours": 2},
                    headers={"Authorization": f"Bearer {login_token}"},
                )
                assert ok_session_res.status_code == 200
                ok_local_res = client.post(
                    "/api/v1/student/study-plan",
                    json={"days_remaining": 7, "daily_hours": 2},
                    headers={"X-Axiom-Local-Token": "ipc-test-secret-123"},
                )
                assert ok_local_res.status_code == 200

                # 10. Logout revokes token
                logout_res = client.post(
                    "/api/v1/auth/logout",
                    headers={"Authorization": f"Bearer {login_token}"},
                )
                assert logout_res.status_code == 200
                assert logout_res.json()["revoked"] is True
                assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {login_token}"}).status_code == 401

                print("[SUCCESS] Full auth lifecycle, role isolation, mutation guard, and security headers verified!")
        finally:
            settings.DATA_DIR = orig_data_dir
            settings.REQUIRE_AUTH_TOKEN = orig_require_auth
            settings.LOCAL_API_TOKEN = orig_local_token


if __name__ == "__main__":
    test_password_hashing_and_constant_time_verify()
    test_auth_lifecycle_and_hardening()
    print("\nALL PART 7 AUTH & HARDENING TESTS PASSED!")
