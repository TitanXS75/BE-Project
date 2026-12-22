"""Local offline authentication endpoints backed by SQLite app.db."""

from typing import Literal, Optional

import aiosqlite
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app.api.deps import extract_session_token, require_authenticated_session
from app.config import settings
from app.db.auth_repository import AuthRepository, serialize_user, verify_password
from app.db.connection import init_app_database

router = APIRouter()

UserRole = Literal["student", "teacher", "admin"]


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=2, max_length=180)
    password: str = Field(..., min_length=6, max_length=256)
    role: UserRole
    id_number: Optional[str] = Field(default=None, max_length=80)
    department: Optional[str] = Field(default=None, max_length=120)
    remember_device: bool = True


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=1, max_length=180)
    password: str = Field(..., min_length=1, max_length=256)
    role: UserRole
    remember_device: bool = True


async def _ensure_app_db() -> None:
    if not settings.APP_DB_PATH.exists():
        await init_app_database()


@router.get("/status", summary="Local authentication subsystem status")
async def get_auth_status():
    """Reports local auth availability, registered account count, and token enforcement mode."""
    await _ensure_app_db()
    async with aiosqlite.connect(settings.APP_DB_PATH) as db:
        repo = AuthRepository(db)
        users_count = await repo.count_users()

    return {
        "local_auth_enabled": True,
        "users_count": users_count,
        "require_auth_token": settings.REQUIRE_AUTH_TOKEN,
    }


@router.post("/register", status_code=201, summary="Create a local Axiom user account")
async def register_user(payload: RegisterRequest):
    """Creates a salted PBKDF2-SHA256 user account in app.db and issues a session token."""
    await _ensure_app_db()

    clean_name = payload.full_name.strip()
    clean_email = payload.email.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Please provide your full name.")
    if not clean_email:
        raise HTTPException(status_code=400, detail="Please enter your institutional email or ID.")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must contain at least 6 characters.")

    async with aiosqlite.connect(settings.APP_DB_PATH) as db:
        repo = AuthRepository(db)
        existing = await repo.get_user_by_identifier(clean_email)
        if existing:
            raise HTTPException(
                status_code=409,
                detail="An account with this email or identifier already exists. Please sign in instead.",
            )

        user = await repo.create_user(
            email=clean_email,
            full_name=clean_name,
            role=payload.role,
            password=payload.password,
            id_number=payload.id_number,
            department=payload.department,
        )
        session = await repo.create_session(user["id"], remember_device=payload.remember_device)

    return {
        "user": user,
        "token": session["token"],
        "expires_at": session["expires_at"],
        "provider": "local",
    }


@router.post("/login", summary="Verify local credentials and start a session")
async def login_user(payload: LoginRequest):
    """Authenticates a user against app.db using constant-time PBKDF2 password verification."""
    await _ensure_app_db()

    async with aiosqlite.connect(settings.APP_DB_PATH) as db:
        repo = AuthRepository(db)
        user_row = await repo.get_user_by_identifier(payload.email)
        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=401,
                detail="Invalid email/ID or password. Create an account in Sign Up if this is a new device.",
            )

        if user_row["role"] != payload.role:
            raise HTTPException(
                status_code=403,
                detail=f"This account is registered under the {user_row['role']} workspace role. Switch roles to sign in.",
            )

        await repo.mark_last_login(user_row["id"])
        session = await repo.create_session(user_row["id"], remember_device=payload.remember_device)
        user = serialize_user(user_row)

    return {
        "user": user,
        "token": session["token"],
        "expires_at": session["expires_at"],
        "provider": "local",
    }


@router.get("/me", summary="Validate active session token and return user profile")
async def get_current_user(session: dict = Depends(require_authenticated_session)):
    """Returns the authenticated user for the provided session token."""
    return {
        "user": session["user"],
        "expires_at": session["expires_at"],
        "provider": "local",
    }


@router.post("/logout", summary="Revoke the active local session token")
async def logout_user(
    authorization: Optional[str] = Header(default=None),
    x_axiom_session_token: Optional[str] = Header(default=None, alias="X-Axiom-Session-Token"),
):
    """Deletes the matching session token hash from app.db."""
    token = extract_session_token(authorization, x_axiom_session_token)
    revoked = False
    if token:
        await _ensure_app_db()
        async with aiosqlite.connect(settings.APP_DB_PATH) as db:
            repo = AuthRepository(db)
            revoked = await repo.revoke_session(token)

    return {"status": "logged_out", "revoked": revoked}
