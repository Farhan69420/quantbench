"""Neon-backed (with local JSON fallback) account creation & sign-in service."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from backend.config import PROJECT_ROOT, get_settings
from backend.db.neon_store import NeonRunStore

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TOKEN_TTL_SECONDS = 14 * 24 * 3600  # 14 days


class PublicUser(BaseModel):
    id: str
    email: str
    full_name: str
    created_at_utc: str


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(default="", max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AuthError(ValueError):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    pad = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + pad)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${_b64url_encode(salt)}${_b64url_encode(dk)}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_b64, dk_b64 = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = _b64url_decode(salt_b64)
        expected = _b64url_decode(dk_b64)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=16384,
            r=8,
            p=1,
            dklen=len(expected),
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


class AuthService:
    """Handles user registration, password login, and signed session tokens."""

    def __init__(
        self,
        neon: NeonRunStore | None = None,
        local_store_path: Path | None = None,
        secret_key: str | None = None,
    ) -> None:
        self.neon = neon
        self.local_store_path = local_store_path or (PROJECT_ROOT / "data" / "users.json")
        self._explicit_secret = secret_key

    def _signing_secret(self) -> bytes:
        if self._explicit_secret:
            return self._explicit_secret.encode("utf-8")
        env_secret = os.getenv("AUTH_SECRET", "").strip()
        if env_secret:
            return env_secret.encode("utf-8")
        db_url = get_settings().database_url.strip()
        seed = f"quantbench-auth-v1:{db_url or str(PROJECT_ROOT)}"
        return hashlib.sha256(seed.encode("utf-8")).digest()

    def _issue_token(self, user: PublicUser) -> str:
        payload = {
            "sub": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "iat": int(time.time()),
            "exp": int(time.time()) + TOKEN_TTL_SECONDS,
        }
        payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
        sig = hmac.new(self._signing_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
        return f"{payload_b64}.{_b64url_encode(sig)}"

    def verify_token(self, token: str) -> PublicUser | None:
        if not token or "." not in token:
            return None
        try:
            payload_b64, sig_b64 = token.strip().split(".", 1)
            expected_sig = hmac.new(
                self._signing_secret(), payload_b64.encode("ascii"), hashlib.sha256
            ).digest()
            actual_sig = _b64url_decode(sig_b64)
            if not hmac.compare_digest(expected_sig, actual_sig):
                return None
            payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
            if int(payload.get("exp", 0)) < int(time.time()):
                return None
            email = str(payload.get("email") or "").strip().lower()
            user_row = self._get_user_by_email(email)
            if user_row is None:
                return PublicUser(
                    id=str(payload.get("sub") or ""),
                    email=email,
                    full_name=str(payload.get("full_name") or email.split("@")[0]),
                    created_at_utc="",
                )
            return PublicUser(
                id=str(user_row["id"]),
                email=str(user_row["email"]),
                full_name=str(user_row["full_name"]),
                created_at_utc=str(user_row["created_at_utc"]),
            )
        except Exception:
            return None

    def _read_local_users(self) -> dict[str, dict[str, Any]]:
        if not self.local_store_path.exists():
            return {}
        try:
            data = json.loads(self.local_store_path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _write_local_users(self, users: dict[str, dict[str, Any]]) -> None:
        self.local_store_path.parent.mkdir(parents=True, exist_ok=True)
        self.local_store_path.write_text(json.dumps(users, indent=2), encoding="utf-8")

    def _get_user_by_email(self, email: str) -> dict[str, Any] | None:
        norm = email.strip().lower()
        if self.neon is not None and self.neon.connected:
            row = self.neon.get_user_by_email(norm)
            if row is not None:
                return row
        return self._read_local_users().get(norm)

    def _save_user(self, record: dict[str, Any]) -> None:
        if self.neon is not None and self.neon.connected:
            self.neon.create_user(
                user_id=str(record["id"]),
                email=str(record["email"]),
                full_name=str(record["full_name"]),
                password_hash=str(record["password_hash"]),
                created_at_utc=str(record["created_at_utc"]),
            )
        users = self._read_local_users()
        users[str(record["email"])] = record
        self._write_local_users(users)

    def register(self, email: str, password: str, full_name: str = "") -> dict[str, Any]:
        norm_email = email.strip().lower()
        if not EMAIL_RE.match(norm_email):
            raise AuthError("Please enter a valid email address.", status_code=400)
        if len(password) < 6:
            raise AuthError("Password must be at least 6 characters long.", status_code=400)

        if self._get_user_by_email(norm_email) is not None:
            raise AuthError("An account with this email already exists. Please sign in.", status_code=409)

        clean_name = full_name.strip() or norm_email.split("@")[0]
        created_at = datetime.now(timezone.utc).isoformat()
        user_id = f"usr_{uuid.uuid4().hex[:12]}"
        record = {
            "id": user_id,
            "email": norm_email,
            "full_name": clean_name,
            "password_hash": hash_password(password),
            "created_at_utc": created_at,
        }
        self._save_user(record)
        user = PublicUser(
            id=user_id,
            email=norm_email,
            full_name=clean_name,
            created_at_utc=created_at,
        )
        return {
            "access_token": self._issue_token(user),
            "token_type": "bearer",
            "user": user.model_dump(),
        }

    def login(self, email: str, password: str) -> dict[str, Any]:
        norm_email = email.strip().lower()
        record = self._get_user_by_email(norm_email)
        if record is None or not verify_password(password, str(record.get("password_hash") or "")):
            raise AuthError("Invalid email or password.", status_code=401)

        user = PublicUser(
            id=str(record["id"]),
            email=str(record["email"]),
            full_name=str(record["full_name"]),
            created_at_utc=str(record["created_at_utc"]),
        )
        return {
            "access_token": self._issue_token(user),
            "token_type": "bearer",
            "user": user.model_dump(),
        }
