"""Email + password accounts that live only on this workstation.

The portable build stores everything in the bundled SQLite file, so a local
account is simply an extra ``users`` row with ``data_origin="local_account"``.
Every local-workstation table already keys its rows by ``user_id``/``owner_id``,
which means a new account starts with a clean, isolated learning record without
touching the schema (the archive validator compares SQLite schemas verbatim, so
keeping the schema unchanged also keeps old learning archives importable).

Sessions are signed cookies instead of database rows for the same reason: the
signature carries the account id and is checked against ``secret_key`` from the
data directory, so nothing has to be persisted.
"""

from __future__ import annotations

import re

from flask import current_app, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..auth import hash_password, password_problem, record_auth_event, verify_password
from ..errors import ApiError
from ..models import CourseProgress, User, utcnow

COOKIE_NAME = "axiom_local_account"
DATA_ORIGIN = "local_account"
SESSION_MAX_AGE = 30 * 24 * 3600
DISPLAY_NAME_LIMIT = 24
EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        current_app.config["AXIOM"].secret_key, salt="axiom-local-account"
    )


def clean_email(value: str) -> str:
    email = (value or "").strip().lower()
    if len(email) > 254 or not EMAIL_RE.fullmatch(email):
        raise ApiError("unprocessable", "请填写有效的邮箱地址")
    return email


def clean_display_name(value: str | None, fallback: str) -> str:
    name = (value or "").strip()
    if not name:
        name = fallback
    if not 1 <= len(name) <= DISPLAY_NAME_LIMIT:
        raise ApiError("unprocessable", f"显示名称需为 1 至 {DISPLAY_NAME_LIMIT} 个字符")
    return name


def clean_password(value: str | None, message: str = "请填写密码") -> str:
    """Trim a password exactly the same way on every entry point.

    Register, login and password change must agree on whitespace handling:
    otherwise a password whose ends carry spaces could be stored untrimmed and
    then never match again at the login form.
    """
    password = value.strip() if isinstance(value, str) else ""
    if not password:
        raise ApiError("unprocessable", message)
    return password


def public_account(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name,
    }


def register(session, email: str, password: str, display_name: str | None) -> User:
    email = clean_email(email)
    password = clean_password(password)
    problem = password_problem(password)
    if problem:
        raise ApiError("unprocessable", problem)
    if session.scalar(select(User.id).where(User.email == email)) is not None:
        raise ApiError("conflict", "该邮箱已注册，请直接登录")
    user = User(
        email=email,
        password_hash=hash_password(password),
        display_name=clean_display_name(display_name, email.split("@", 1)[0]),
        role="student",
        course_name="数学分析 II",
        week=7,
        total_weeks=16,
        data_origin=DATA_ORIGIN,
        settings={},
    )
    session.add(user)
    session.flush()
    session.add(
        CourseProgress(
            user_id=user.id,
            course_name=user.course_name,
            week=7,
            total_weeks=16,
            last_page="dashboard",
            daily_goal=8,
        )
    )
    record_auth_event(session, "local_register", user_id=user.id, email=email)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise ApiError("conflict", "该邮箱已注册，请直接登录")
    return user


def authenticate(session, email: str, password: str) -> User:
    email = clean_email(email)
    password = clean_password(password)
    user = session.scalar(select(User).where(User.email == email))
    if (
        user is None
        or user.data_origin != DATA_ORIGIN
        or not verify_password(password, user.password_hash)
    ):
        record_auth_event(session, "local_login_failed", email=email)
        session.commit()
        raise ApiError("unauthorized", "邮箱或密码不正确")
    if not user.is_active:
        raise ApiError("forbidden", "账号已停用")
    user.last_login_at = utcnow()
    record_auth_event(session, "local_login", user_id=user.id, email=email)
    session.commit()
    return user


def rename(session, user: User, display_name: str | None) -> User:
    user.display_name = clean_display_name(display_name, user.display_name)
    session.commit()
    return user


def change_password(session, user: User, current: str, new: str) -> User:
    current = current.strip() if isinstance(current, str) else ""
    if not verify_password(current, user.password_hash):
        raise ApiError("unauthorized", "当前密码不正确")
    new = clean_password(new, "请填写新密码")
    problem = password_problem(new)
    if problem:
        raise ApiError("unprocessable", problem)
    if verify_password(new, user.password_hash):
        raise ApiError("unprocessable", "新密码不能与当前密码相同")
    user.password_hash = hash_password(new)
    record_auth_event(session, "local_password_change", user_id=user.id, email=user.email)
    session.commit()
    return user


def issue_token(user: User) -> str:
    return _serializer().dumps({"uid": user.id})


def remember(response, user: User) -> None:
    response.set_cookie(
        COOKIE_NAME,
        issue_token(user),
        max_age=SESSION_MAX_AGE,
        httponly=True,
        samesite="Lax",
        secure=False,
        path="/",
    )


def forget(response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, samesite="Lax")


def from_token(session, token: str | None) -> User | None:
    if not token:
        return None
    try:
        payload = _serializer().loads(token, max_age=SESSION_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return None
    uid = payload.get("uid") if isinstance(payload, dict) else None
    if not isinstance(uid, str) or not uid:
        return None
    user = session.get(User, uid)
    if user is None or not user.is_active or user.data_origin != DATA_ORIGIN:
        return None
    return user


def from_request(session) -> User | None:
    return from_token(session, request.cookies.get(COOKIE_NAME))
