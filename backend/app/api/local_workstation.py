"""Loopback-only routes for the default, signed-out workstation learner."""

import json
from pathlib import Path
from threading import RLock
from typing import Literal

from flask import Blueprint, current_app, make_response, request, send_file
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError

from ..adapters.files import read_pdf_upload
from ..adapters.math import MathError
from ..auth import client_ip
from ..db import get_session
from ..errors import ApiError, parse_json
from ..models import Asset
from ..modules import card_visuals
from ..modules import local_accounts as accounts
from ..modules import local_textbooks as shelf
from ..modules.generation import generation_lock
from ..modules.local_practice import (
    CardExerciseRequest,
    generate_card_exercises,
    practice_attempts,
)
from .local_only import local_learner, require_local
from .local_practice import bp as practice_bp
from .utils import limit

bp = Blueprint("local_workstation", __name__, url_prefix="/api/v1/local")
bp.before_request(require_local)
bp.register_blueprint(practice_bp)
# Keep a concurrent upload from reusing a file between deletion's commit and unlink.
_shelf_write = RLock()


class BookTitle(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=200)


@bp.get("/bootstrap-extras")
def bootstrap_extras():
    session = get_session()
    user = local_learner(session)
    return {**shelf.bootstrap(session, user), "attempts": practice_attempts(session, user)}


@bp.post("/textbooks")
def upload_textbook():
    session = get_session()
    user = local_learner(session)
    config = current_app.config["AXIOM"]
    filename, data, digest = read_pdf_upload(request.files.get("file"), min(config.max_upload_mb, 50))
    title = (request.form.get("title") or Path(filename).stem).strip()
    if not title or len(title) > 200:
        raise ApiError("unprocessable", "教材名称需为 1 至 200 个字符")
    with _shelf_write:
        try:
            book = shelf.add_book(session, user, title, filename, data, digest)
            session.commit()
        except IntegrityError:
            # Separate worker processes share the unique owner/content slug.
            session.rollback()
            existing = session.execute(shelf.owned_books(user).where(Asset.sha256 == digest)).first()
            if not existing:
                raise
            book, _ = existing
    return shelf.book_summary(book), 201


@bp.patch("/textbooks/<book_id>")
def rename_textbook(book_id):
    session = get_session()
    book, _ = shelf.owned_book(session, local_learner(session), book_id)
    book.title = parse_json(BookTitle).title
    session.commit()
    return shelf.book_summary(book)


@bp.delete("/textbooks/<book_id>")
def delete_textbook(book_id):
    session = get_session()
    with _shelf_write:
        book, asset = shelf.owned_book(session, local_learner(session), book_id)
        unused = shelf.remove_book(session, book, asset)
        session.commit()
        root = (Path(current_app.config["AXIOM"].data_dir) / "uploads").resolve()
        if unused and unused.resolve().is_relative_to(root):
            try:
                unused.unlink(missing_ok=True)
            except PermissionError:
                # A Windows PDF viewer may hold the unreferenced file open until its tab closes.
                current_app.logger.info("deferred cleanup of an open shelf attachment")
    return "", 204


@bp.get("/textbooks/<book_id>/file")
def textbook_file(book_id):
    session = get_session()
    _, asset = shelf.owned_book(session, local_learner(session), book_id)
    path = Path(asset.storage_path).resolve()
    root = (Path(current_app.config["AXIOM"].data_dir) / "uploads").resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ApiError("not_found", "找不到教材原文件")
    response = send_file(
        path,
        mimetype="application/pdf",
        as_attachment=False,
        download_name=asset.filename,
        conditional=True,
    )
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'self'"
    response.headers["Cache-Control"] = "private, no-store"
    return response


@bp.post("/textbooks/<book_id>/extract-cards")
def generate_cards(book_id):
    selection = parse_json(shelf.AnalysisRequest)
    session = get_session()
    user = local_learner(session)
    if selection.mode != "ai":
        with _shelf_write:
            book, _ = shelf.owned_book(session, user, book_id)
            result = shelf.extract_reading_cards(session, user, book, selection)
            session.commit()
            return result, 201
    key = request.headers.get("Idempotency-Key", "").strip()
    if len(key) > 120:
        raise ApiError("unprocessable", "重试标识过长，请重新开始分析")
    with generation_lock((user.id, book_id, key)):
        book, _ = shelf.owned_book(session, user, book_id)
        cards = shelf.analyze_batch(session, user, book, selection, key)
        session.commit()
        return {"cards": cards}, 201


@bp.post("/textbooks/<book_id>/ocr-pages")
def ocr_pages(book_id):
    payload = parse_json(shelf.OCRRequest)
    session = get_session()
    # Two workstation tabs may submit overlapping pages while the first call is in flight.
    with _shelf_write:
        user = local_learner(session)
        book, _ = shelf.owned_book(session, user, book_id)
        shelf.transcribe_pages(session, user, book, payload.pages)
        session.commit()
        return shelf.book_summary(book)


@bp.post("/cards/<card_id>/exercises")
def card_exercises(card_id):
    session = get_session()
    options = parse_json(CardExerciseRequest) if request.get_data() else CardExerciseRequest()
    exercises = generate_card_exercises(session, local_learner(session), card_id, options)
    return {"exercises": exercises}, 201


@bp.post("/cards/<card_id>/proof")
def card_proof(card_id):
    session = get_session()
    result = shelf.generate_card_proof(session, local_learner(session), card_id)
    session.commit()
    return result, 200


class VisualRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["ai", "local"] = "ai"
    preview: bool = False


class VisualCommit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    visual: dict


@bp.post("/cards/<card_id>/visual")
def card_visual(card_id):
    session = get_session()
    options = parse_json(VisualRequest) if request.get_data() else VisualRequest()
    visual = shelf.generate_card_visual(session, local_learner(session), card_id, **options.model_dump())
    session.commit()
    return {"card_id": card_id, "visual": visual, **({"preview": True} if options.preview else {})}


@bp.put("/cards/<card_id>/visual")
def commit_visual(card_id):
    """The client only commits a validated preview it still wants to display."""
    session = get_session()
    user = local_learner(session)
    shelf.lookup_card(session, user, card_id)
    payload = parse_json(VisualCommit)
    try:
        visual = card_visuals.parse_visual(json.dumps(payload.visual))
    except (ValueError, MathError, ArithmeticError) as exc:
        raise ApiError("unprocessable", "这张配图未通过校验，已保留原图。") from exc
    with _shelf_write:
        shelf.lookup_card(session, user, card_id)
        card_visuals.save_preset(session, user.id, card_id, visual)
        session.commit()
    return {"card_id": card_id, "visual": visual}


# --- Local accounts (email + password, stored on this machine only) ---


class AccountRegister(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)
    display_name: str = Field(default="", max_length=40)


class AccountLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class AccountProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    display_name: str = Field(default="", max_length=40)


class AccountPassword(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=1, max_length=200)


@bp.get("/accounts/me")
def account_me():
    session = get_session()
    user = accounts.from_request(session)
    return {
        "account": accounts.public_account(user) if user is not None else None,
        "guest": {"display_name": "林越"},
    }


@bp.post("/accounts/register")
def account_register():
    limit("register")
    payload = parse_json(AccountRegister)
    session = get_session()
    user = accounts.register(session, payload.email, payload.password, payload.display_name)
    response = make_response({"account": accounts.public_account(user)}, 201)
    accounts.remember(response, user)
    return response


@bp.post("/accounts/login")
def account_login():
    payload = parse_json(AccountLogin)
    limit("login", f"{client_ip()}:{payload.email.strip().lower()}")
    session = get_session()
    user = accounts.authenticate(session, payload.email, payload.password)
    response = make_response({"account": accounts.public_account(user)})
    accounts.remember(response, user)
    return response


@bp.post("/accounts/logout")
def account_logout():
    response = make_response({"logged_out": True})
    accounts.forget(response)
    return response


@bp.patch("/accounts/me")
def account_profile():
    payload = parse_json(AccountProfile)
    session = get_session()
    user = accounts.from_request(session)
    if user is None:
        raise ApiError("unauthorized", "尚未登录本机账号")
    accounts.rename(session, user, payload.display_name)
    return {"account": accounts.public_account(user)}


@bp.post("/accounts/password")
def account_password():
    payload = parse_json(AccountPassword)
    session = get_session()
    user = accounts.from_request(session)
    if user is None:
        raise ApiError("unauthorized", "尚未登录本机账号")
    accounts.change_password(session, user, payload.current_password, payload.new_password)
    return {"changed": True}
