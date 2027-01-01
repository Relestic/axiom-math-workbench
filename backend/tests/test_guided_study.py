"""The five-step flow must work without credentials or a model call."""

import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from app.db import session_scope
from app.models import IdempotencyRecord, ModelCall
from app.modules import card_visuals, reading_material
from sqlalchemy import select
from test_workstation_books import ROOT, textbook_pdf, upload


@pytest.fixture()
def shelf(app, client, monkeypatch):
    monkeypatch.setattr(app.config["AXIOM"], "local_mode", True)
    return client


def book_with_text(client, text=b"Quadratic functions. Consider y = x^2 + 1."):
    response = upload(client, textbook_pdf(text))
    assert response.status_code == 201
    return response.json["id"]


def analyze(client, book, **options):
    selection = {"page_start": 1, "page_end": 1, "mode": "local", **options}
    return client.post(f"{ROOT}/textbooks/{book}/extract-cards", json=selection)


def create(client, card, part, **options):
    return client.post(f"{ROOT}/cards/{card}/{part}", json={"mode": "local", **options})


def grade(client, exercise, answer, key):
    return client.post(
        f"{ROOT}/attempts",
        json={
            "exercise_id": exercise["code"],
            "answer_text": answer,
            "idempotency_key": key,
        },
    )


def test_local_pdf_to_plot_to_exercise_and_grade_without_a_model(shelf):
    book = book_with_text(shelf)
    reading = analyze(shelf, book, page_end=2)
    assert reading.status_code == 201, reading.json
    assert reading.json["skipped_pages"] == [2]
    (card,) = reading.json["cards"]
    assert card["textbook_id"] == book and card["page_start"] == card["page_end"] == 1
    assert "Quadratic functions" in card["definition"]
    assert card["method"] == "local"
    assert analyze(shelf, book).json["cards"][0]["id"] == card["id"]

    image = create(shelf, card["id"], "visual")
    assert image.status_code == 200, image.json
    plot = image.json["visual"]
    assert plot["board"] == "explore"
    assert plot["functionScene"]["curves"][0]["expression"] == "x^2+1"

    route = create(shelf, card["id"], "exercises", request_id="first-practice")
    assert route.status_code == 201, route.json
    (exercise,) = route.json["exercises"]
    assert exercise["topic_id"] == card["id"] and exercise["type"] == "computation"
    assert "x=2" in exercise["statement"]
    again = create(shelf, card["id"], "exercises", request_id="first-practice")
    assert again.json["exercises"][0]["code"] == exercise["code"]
    wrong = grade(shelf, exercise, "4", "a")
    assert wrong.json["feedback"]["correct"] is False
    answer = grade(shelf, exercise, "2^2+1", "b")
    assert answer.status_code == 201, answer.json
    assert answer.json["feedback"]["score"] == 100
    assert grade(shelf, exercise, "2^2+1", "b").json["id"] == answer.json["id"]

    catalog = shelf.get(ROOT + "/bootstrap-extras").json
    assert len(catalog["cards"]) == len(catalog["exercises"]) == 1
    assert catalog["cards"][0]["visual"] == plot
    assert catalog["cards"][0]["method"] == "local"
    assert len(catalog["attempts"]) == 2
    with session_scope() as session:
        assert session.scalar(select(ModelCall)) is None


def test_scans_can_be_transcribed_manually_without_changing_pdf_or_faking_ocr(shelf):
    book = book_with_text(shelf, b"")
    empty = analyze(shelf, book, page_end=2)
    assert empty.status_code == 201 and empty.json == {"cards": [], "skipped_pages": [1, 2]}
    for bad in [{"text": ""}, {"text": "   "}, {"text": "abc", "page_end": 2}, {"text": "a" * 3001}]:
        assert analyze(shelf, book, mode="manual", **bad).status_code == 422
    manual = analyze(shelf, book, mode="manual", text="极限的唯一性。收敛的数列只有一个极限。")
    assert manual.status_code == 201, manual.json
    (card,) = manual.json["cards"]
    assert card["method"] == "manual" and "唯一性" in card["title"]
    assert shelf.get(ROOT + "/bootstrap-extras").json["textbooks"][0]["pages"][0]["needs_ocr"]

    plot = create(shelf, card["id"], "visual").json["visual"]
    assert plot["board"] == "diagram"
    assert "极限" in plot["diagramScene"]["title"]
    assert plot["diagramScene"]["nodes"]
    (exercise,) = create(shelf, card["id"], "exercises").json["exercises"]
    assert exercise["type"] == "recall"
    assert "____" in exercise["statement"]
    check = grade(shelf, exercise, "错误的答案", "recall-1").json["feedback"]
    assert check["grading_scope"] == "source_text" and check["correct"] is False
    expected = check["reference_answer"]
    assert expected in card["definition"] and expected.strip()
    result = grade(shelf, exercise, f" {expected} ", "recall-2").json
    assert result["feedback"]["score"] == 100


def test_keep_context_before_a_heading_and_blank_a_complete_math_term(shelf):
    book = book_with_text(shelf, b"")
    text = "本节讨论数列。定义 1。收敛的数列只有一个极限。"
    (card,) = analyze(shelf, book, mode="manual", text=text).json["cards"]
    assert card["definition"] == text
    (exercise,) = create(shelf, card["id"], "exercises").json["exercises"]
    expected = grade(shelf, exercise, "错误的答案", "read-term").json["feedback"]["reference_answer"]
    assert expected in {"数列", "收敛", "极限"}
    assert exercise["statement"].split("\n\n")[-1].replace("____", expected) == text


def test_local_extract_rejects_bad_ranges_and_never_guesses_an_incomplete_curve(shelf):
    book = book_with_text(shelf, b"Piecewise function. y = x^2 + unknown(x).")
    for body in [
        {"page_end": 3},
        {"page_start": 2},
        {"page_start": True},
        {"mode": "bogus"},
        {"mode": "local", "text": "untrusted replacement"},
    ]:
        assert analyze(shelf, book, **body).status_code == 422
    response = analyze(shelf, book)
    assert response.status_code == 201, response.json
    cid = response.json["cards"][0]["id"]
    plot = create(shelf, cid, "visual").json["visual"]
    assert plot["board"] == "diagram" and "functionScene" not in plot
    assert create(shelf, "uniform", "visual").status_code == 404
    assert create(shelf, "missing-card", "exercises").status_code == 404
    assert shelf.post(f"{ROOT}/cards/{cid}/visual", json={"mode": "other"}).status_code == 422
    assert shelf.post(f"{ROOT}/cards/{cid}/exercises", json={"mode": "other"}).status_code == 422
    assert shelf.delete(f"{ROOT}/textbooks/{book}").status_code == 204
    assert create(shelf, cid, "visual").status_code == 404
    assert create(shelf, cid, "exercises").status_code == 404


def test_ai_preview_cannot_replace_a_saved_graph_until_validated_and_applied(shelf, monkeypatch):
    """A delayed AI reply arriving after cancellation must be harmless."""
    book = book_with_text(shelf)
    card = analyze(shelf, book).json["cards"][0]["id"]
    original = create(shelf, card, "visual").json["visual"]
    alternate = {**original, "summary": "AI 建议的配图"}
    monkeypatch.setattr("app.modules.local_textbooks.use_local_ai", lambda: None)
    monkeypatch.setattr(card_visuals, "generate_visual", lambda *args: alternate)
    path = f"{ROOT}/cards/{card}/visual"
    preview = shelf.post(path, json={"preview": True})
    assert preview.json["visual"] == alternate
    assert shelf.put(path, json={"visual": {"board": "unknown"}}).status_code == 422
    assert shelf.get(ROOT + "/bootstrap-extras").json["cards"][0]["visual"] == original
    response = shelf.put(path, json={"visual": alternate})
    assert response.status_code == 200
    assert shelf.get(ROOT + "/bootstrap-extras").json["cards"][0]["visual"] == alternate


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("The graph is y = x^2 + 1. Compare the values.", "x^2+1"),
        ("函数 y = 2x² − 1。", "2*x^2-1"),
        ("设 f(x) = 0.5*x + 1.5. Draw the graph.", "0.5*x+1.5"),
        ("y = x^2 + unknown(x)", None),
        ("y = x^2, x < 0", None),
        ("y = x, for -1 <= x <= 1", None),
        ("y = x²，其中 x ∈ [0,1]", None),
        ("y = 2*x +\n 10", None),
        ("y = x^2\n+ 10", None),
        ("y = 111111111111*x", None),
        ("x + y = 2*x", None),
        ("a" * 2994 + " y=x+2", None),
    ],
)
def test_local_curve_is_a_whole_unambiguous_assignment(text, expected):
    assert reading_material.curve_expression(text) == expected


def test_simultaneous_retries_share_one_question(shelf, app):
    book = book_with_text(shelf)
    card = analyze(shelf, book).json["cards"][0]["id"]
    ready = Barrier(4)

    def retry(_):
        ready.wait(timeout=10)
        response = create(app.test_client(), card, "exercises", request_id="same-request")
        assert response.status_code == 201, response.json
        return response.json["exercises"][0]["code"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert len(set(pool.map(retry, range(4)))) == 1
    assert len(shelf.get(ROOT + "/bootstrap-extras").json["exercises"]) == 1


def test_retry_after_a_lost_ai_response_publishes_only_one_batch(shelf, app, monkeypatch):
    book = book_with_text(shelf)
    pages = {"page_start": 1, "page_end": 1}
    url = f"{ROOT}/textbooks/{book}/extract-cards"
    headers = {"Idempotency-Key": "same-page-window"}
    calls = []

    def provider(*args, validator, **kwargs):
        calls.append(1)
        card = {**pages, "title": "Quadratic", "definition": "A quadratic has degree two."}
        return None, validator(json.dumps({"cards": [card]}))

    monkeypatch.setattr("app.modules.local_textbooks.use_local_ai", lambda: None)
    monkeypatch.setattr("app.modules.local_textbooks.chat", provider)
    ready = Barrier(3)

    def retry(_):
        ready.wait(timeout=10)
        response = app.test_client().post(url, json=pages, headers=headers)
        assert response.status_code == 201, response.json
        return response.json["cards"][0]["id"]

    with ThreadPoolExecutor(max_workers=3) as pool:
        assert len(set(pool.map(retry, range(3)))) == 1
    assert len(calls) == 1
    assert len(shelf.get(ROOT + "/bootstrap-extras").json["cards"]) == 1
    assert shelf.post(url, json={**pages, "page_end": 2}, headers=headers).status_code == 409
    assert shelf.delete(f"{ROOT}/textbooks/{book}").status_code in {200, 204}
    assert shelf.post(url, json=pages, headers=headers).status_code == 404
    with session_scope() as session:
        assert session.scalar(select(IdempotencyRecord)) is None


def test_integer_answer_in_parentheses_is_not_list_numbering(shelf):
    book = book_with_text(shelf)
    card = analyze(shelf, book).json["cards"][0]["id"]
    (exercise,) = create(shelf, card, "exercises").json["exercises"]
    assert grade(shelf, exercise, "(5)", "parentheses").json["feedback"]["correct"] is True
    assert grade(shelf, exercise, "1. 5", "numbered").json["feedback"]["correct"] is True


def test_card_grader_respects_final_answer_and_decimal_points(shelf):
    book = book_with_text(shelf, b"Rational values. y = x/2 + 1/2.")
    card = analyze(shelf, book).json["cards"][0]["id"]
    (exercise,) = create(shelf, card, "exercises").json["exercises"]
    assert exercise["type"] == "computation"
    assert grade(shelf, exercise, "1.5", "decimal").json["feedback"]["correct"] is True
    assert grade(shelf, exercise, "3/2\n最终答案是 0", "wrong-final").json["feedback"]["correct"] is False
    assert grade(shelf, exercise, "先代入 x=2\ny = 1.5", "solution").json["feedback"]["correct"] is True
