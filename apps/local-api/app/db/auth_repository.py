"""Local SQLite authentication repository with salted PBKDF2-SHA256 hashing and opaque sessions."""

import base64
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import aiosqlite


PBKDF2_ITERATIONS = 260_000
PBKDF2_ALGORITHM = "sha256"
SALT_BYTES = 16


def hash_password(password: str) -> str:
    """Hashes a plaintext password with a random salt using PBKDF2-HMAC-SHA256."""
    salt = secrets.token_bytes(SALT_BYTES)
    derived = hashlib.pbkdf2_hmac(
        PBKDF2_ALGORITHM,
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"pbkdf2_{PBKDF2_ALGORITHM}${PBKDF2_ITERATIONS}${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verifies a plaintext password against a stored PBKDF2 hash in constant time."""
    try:
        scheme, iter_str, salt_b64, hash_b64 = stored_hash.split("$", 3)
        if scheme != f"pbkdf2_{PBKDF2_ALGORITHM}":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(hash_b64.encode("ascii"))
    except Exception:
        return False

    derived = hashlib.pbkdf2_hmac(
        PBKDF2_ALGORITHM,
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(derived, expected)


def generate_session_token() -> str:
    """Generates a cryptographically secure random bearer token."""
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    """Returns the SHA-256 hex digest of a session token for storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def serialize_user(row: aiosqlite.Row | Dict[str, Any]) -> Dict[str, Any]:
    """Converts a database user row into a safe API payload (never includes password_hash)."""
    data = dict(row)
    return {
        "id": data["id"],
        "name": data["full_name"],
        "email": data["email"],
        "role": data["role"],
        "idNumber": data.get("id_number") or None,
        "department": data.get("department") or None,
        "createdAt": data.get("created_at"),
    }


class AuthRepository:
    """CRUD and session operations for local app.db authentication."""

    def __init__(self, db: aiosqlite.Connection):
        self.db = db
        self.db.row_factory = aiosqlite.Row

    async def count_users(self) -> int:
        async with self.db.execute("SELECT COUNT(*) AS cnt FROM users WHERE is_active = 1") as cur:
            row = await cur.fetchone()
            return int(row["cnt"]) if row else 0

    async def get_user_by_identifier(self, identifier: str) -> Optional[Dict[str, Any]]:
        normalized = identifier.strip().lower()
        if not normalized:
            return None
        async with self.db.execute(
            """
            SELECT * FROM users
            WHERE email_normalized = ? AND is_active = 1
            LIMIT 1
            """,
            (normalized,),
        ) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None

    async def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        async with self.db.execute(
            """
            SELECT * FROM users
            WHERE id = ? AND is_active = 1
            LIMIT 1
            """,
            (user_id,),
        ) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None

    async def create_user(
        self,
        email: str,
        full_name: str,
        role: str,
        password: str,
        id_number: Optional[str] = None,
        department: Optional[str] = None,
    ) -> Dict[str, Any]:
        user_id = f"usr_{uuid.uuid4().hex[:12]}"
        clean_email = email.strip()
        normalized = clean_email.lower()
        password_hash = hash_password(password)
        now = datetime.now(timezone.utc).isoformat()

        await self.db.execute(
            """
            INSERT INTO users (
                id, email, email_normalized, full_name, role,
                id_number, department, password_hash, is_active, created_at, last_login_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                user_id,
                clean_email,
                normalized,
                full_name.strip(),
                role,
                (id_number or "").strip() or None,
                (department or "").strip() or None,
                password_hash,
                now,
                now,
            ),
        )
        await self.db.commit()
        user = await self.get_user_by_id(user_id)
        if user is None:
            raise RuntimeError("Failed to retrieve newly created user record.")
        return serialize_user(user)

    async def mark_last_login(self, user_id: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        await self.db.execute(
            "UPDATE users SET last_login_at = ? WHERE id = ?",
            (now, user_id),
        )
        await self.db.commit()

    async def purge_expired_sessions(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        await self.db.execute(
            "DELETE FROM user_sessions WHERE expires_at <= ?",
            (now,),
        )
        await self.db.commit()

    async def create_session(self, user_id: str, remember_device: bool = True) -> Dict[str, str]:
        await self.purge_expired_sessions()
        raw_token = generate_session_token()
        token_hash = hash_session_token(raw_token)
        session_id = f"ses_{uuid.uuid4().hex[:12]}"
        ttl = timedelta(days=30) if remember_device else timedelta(hours=24)
        expires_at = (datetime.now(timezone.utc) + ttl).isoformat()

        await self.db.execute(
            """
            INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
            VALUES (?, ?, ?, ?)
            """,
            (session_id, user_id, token_hash, expires_at),
        )
        await self.db.commit()
        return {"token": raw_token, "expires_at": expires_at, "session_id": session_id}

    async def get_session_with_user(self, raw_token: str) -> Optional[Dict[str, Any]]:
        if not raw_token or not raw_token.strip():
            return None
        token_hash = hash_session_token(raw_token.strip())
        now = datetime.now(timezone.utc).isoformat()

        async with self.db.execute(
            """
            SELECT s.id AS session_id, s.expires_at,
                   u.id, u.email, u.full_name, u.role, u.id_number, u.department, u.created_at
            FROM user_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1
            LIMIT 1
            """,
            (token_hash, now),
        ) as cur:
            row = await cur.fetchone()
            if not row:
                return None
            return {
                "session_id": row["session_id"],
                "expires_at": row["expires_at"],
                "user": serialize_user(row),
            }

    async def revoke_session(self, raw_token: str) -> bool:
        if not raw_token or not raw_token.strip():
            return False
        token_hash = hash_session_token(raw_token.strip())
        cur = await self.db.execute(
            "DELETE FROM user_sessions WHERE token_hash = ?",
            (token_hash,),
        )
        await self.db.commit()
        return cur.rowcount > 0
