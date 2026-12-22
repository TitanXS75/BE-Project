"""FastAPI authentication and route-protection dependencies."""

import hmac
from typing import Any, Dict, Optional

import aiosqlite
from fastapi import Header, HTTPException

from app.config import settings
from app.db.auth_repository import AuthRepository
from app.db.connection import init_app_database


def extract_session_token(
    authorization: Optional[str] = None,
    x_axiom_session_token: Optional[str] = None,
) -> Optional[str]:
    """Extracts a bearer or custom session token from request headers."""
    if authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
            return parts[1].strip()
    if x_axiom_session_token and x_axiom_session_token.strip():
        return x_axiom_session_token.strip()
    return None


async def lookup_session(raw_token: str) -> Optional[Dict[str, Any]]:
    """Looks up an active non-expired session record in app.db."""
    if not settings.APP_DB_PATH.exists():
        await init_app_database()
    async with aiosqlite.connect(settings.APP_DB_PATH) as db:
        repo = AuthRepository(db)
        return await repo.get_session_with_user(raw_token)


async def require_authenticated_session(
    authorization: Optional[str] = Header(default=None),
    x_axiom_session_token: Optional[str] = Header(default=None, alias="X-Axiom-Session-Token"),
) -> Dict[str, Any]:
    """Strictly requires a valid local session token."""
    token = extract_session_token(authorization, x_axiom_session_token)
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in to continue.",
        )

    session = await lookup_session(token)
    if not session:
        raise HTTPException(
            status_code=401,
            detail="Your session is invalid or has expired. Please sign in again.",
        )
    return session


async def require_session_for_mutation(
    authorization: Optional[str] = Header(default=None),
    x_axiom_session_token: Optional[str] = Header(default=None, alias="X-Axiom-Session-Token"),
    x_axiom_local_token: Optional[str] = Header(default=None, alias="X-Axiom-Local-Token"),
) -> Optional[Dict[str, Any]]:
    """Guards mutating endpoints when AXIOM_REQUIRE_AUTH is enabled.

    Accepts either:
    - A valid user session token from /api/v1/auth/login or /register
    - A matching AXIOM_LOCAL_API_TOKEN header (used by trusted desktop IPC / CLI scripts)
    """
    if not settings.REQUIRE_AUTH_TOKEN:
        return None

    configured_local_token = (settings.LOCAL_API_TOKEN or "").strip()
    if configured_local_token and x_axiom_local_token:
        if hmac.compare_digest(x_axiom_local_token.strip(), configured_local_token):
            return {"provider": "local-api-token", "user": {"role": "system"}}

    token = extract_session_token(authorization, x_axiom_session_token)
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Authentication token required for this action. Sign in or set X-Axiom-Local-Token.",
        )

    session = await lookup_session(token)
    if not session:
        raise HTTPException(
            status_code=401,
            detail="Session token is invalid or expired. Please sign in again.",
        )
    return session
