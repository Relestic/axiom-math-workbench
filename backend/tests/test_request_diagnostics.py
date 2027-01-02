"""Only safe metadata about the requesting browser's own call leaves the server."""

import re

from app.errors import ApiError
from sqlalchemy.exc import IntegrityError


def test_request_duration_and_failure_code(client, caplog):
    response = client.get("/api/health")
    assert re.fullmatch(r"axiom;dur=\d+(?:\.\d+)?", response.headers["Server-Timing"])
    assert "X-Axiom-Error-Code" not in response.headers
    assert "X-Axiom-Fault" not in response.headers
    missing = client.get("/api/PRIVATE-route?secret=PRIVATE")
    assert missing.status_code == 404
    assert missing.headers["X-Axiom-Error-Code"] == "not_found"
    assert missing.headers["X-Request-ID"] == missing.get_json()["request_id"]
    assert "PRIVATE" not in str(missing.headers)
    assert "X-Axiom-Fault" not in missing.headers
    assert missing.headers["X-Request-ID"] in caplog.text
    assert "PRIVATE-route" not in caplog.text


def test_local_diagnostics_reveal_only_module_and_line(app, client, monkeypatch):
    def fail():
        raise RuntimeError("PRIVATE PDF and user answer")

    monkeypatch.setattr("app.api.health.app_version", fail)
    for local in (True, False):
        monkeypatch.setattr(app.config["AXIOM"], "local_mode", local)
        response = client.get("/api/version")
        assert response.status_code == 500
        assert "PRIVATE" not in str(response.headers)
        assert "PRIVATE" not in response.get_data(as_text=True)
        assert response.headers["X-Axiom-Error-Code"] == "internal"
        if local:
            assert re.fullmatch(r"app\.api\.health:\d+", response.headers["X-Axiom-Fault"])
        else:
            assert "X-Axiom-Fault" not in response.headers


def test_untrusted_error_codes_never_become_headers(app, client, monkeypatch):
    def fail():
        raise ApiError("PRIVATE-credential", "PRIVATE", status=400)

    monkeypatch.setattr(app.config["AXIOM"], "local_mode", True)
    monkeypatch.setattr("app.api.health.app_version", fail)
    response = client.get("/api/version")
    assert response.status_code == 400
    assert "PRIVATE" not in str(response.headers)


def test_conflict_can_be_traced_without_logging_the_statement(client, monkeypatch, caplog):
    def fail():
        raise IntegrityError("PRIVATE-query", {}, ValueError("PRIVATE-value"))

    monkeypatch.setattr("app.api.health.app_version", fail)
    response = client.get("/api/version")
    assert response.status_code == 409
    assert response.headers["X-Axiom-Error-Code"] == "conflict"
    assert f"request_id={response.headers['X-Request-ID']} integrity error" in caplog.text
    assert "PRIVATE" not in caplog.text
    assert "PRIVATE" not in response.get_data(as_text=True)
    assert "PRIVATE" not in str(response.headers)
