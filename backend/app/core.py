import logging
import os
import time
import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

load_dotenv()


def _normalize_db_url(raw: str) -> str:
    if raw.startswith("postgres://"):
        return raw.replace("postgres://", "postgresql+psycopg://", 1)
    if raw.startswith("postgresql://") and "+psycopg" not in raw:
        return raw.replace("postgresql://", "postgresql+psycopg://", 1)
    return raw


SECRET = os.environ["JWT_SECRET"]
if len(SECRET) < 32 or SECRET.startswith("replace-with"):
    logging.getLogger("boundaryverse").warning("JWT_SECRET is weak; use 32+ random characters")
DATABASE_URL = _normalize_db_url(os.environ["DATABASE_URL"])

_connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
_engine_kwargs = {"connect_args": _connect_args}
if not DATABASE_URL.startswith("sqlite"):
    _engine_kwargs["pool_pre_ping"] = True

engine = create_engine(DATABASE_URL, **_engine_kwargs)
Session = sessionmaker(engine, expire_on_commit=False)
bearer = HTTPBearer(auto_error=False)


def get_db():
    with Session() as db:
        yield db


def hash_pw(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def check_pw(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def token(uid: int, role: str = "user", username: str = "") -> str:
    payload = {"sub": str(uid), "exp": int(time.time()) + 86400}
    if role:
        payload["role"] = role
    if username:
        payload["username"] = username
    return jwt.encode(payload, SECRET, "HS256")


def decode_user(raw_token: str, db):
    from .models import User

    try:
        uid = int(jwt.decode(raw_token, SECRET, ["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    return db.get(User, uid)


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db=Depends(get_db)):
    if not cred or not cred.credentials:
        raise HTTPException(401, "Authentication required")
    user = decode_user(cred.credentials, db)
    if not user:
        raise HTTPException(401, "Invalid token")
    return user


def optional_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db=Depends(get_db)):
    """The signed-in user, or None. For endpoints that also serve guests."""
    return decode_user(cred.credentials, db) if cred and cred.credentials else None


def admin(user=Depends(current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Admin only")
    return user
