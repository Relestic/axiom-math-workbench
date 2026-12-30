"""The PDF.js worker needs a JavaScript MIME type even on misconfigured Windows hosts."""

import mimetypes
import runpy
import shutil
from pathlib import Path

from app.db import reset_db


def test_pdf_worker_overrides_plain_text_mime(tmp_path, monkeypatch):
    server = tmp_path / "backend" / "portable_server.py"
    server.parent.mkdir()
    shutil.copyfile(Path(__file__).resolve().parents[1] / server.name, server)
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<title>Axiom</title>", encoding="utf-8")
    worker = web / "assets" / "pdf.worker.min.mjs"
    worker.write_bytes(b"export const ready = true;")

    monkeypatch.setenv("AXIOM_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("AXIOM_TESTING", "1")
    monkeypatch.setenv("AXIOM_PORT", "5186")
    # Windows MIME registrations can override Python's built-in .mjs mapping.
    mimetypes.guess_type("worker.mjs")
    monkeypatch.setitem(mimetypes.types_map, ".mjs", "text/plain")
    try:
        client = runpy.run_path(str(server))["app"].test_client()
        with client.get("/assets/pdf.worker.min.mjs", base_url="http://127.0.0.1:5186") as response:
            assert response.status_code == 200
            assert response.mimetype in {"text/javascript", "application/javascript"}
            assert response.headers["X-Content-Type-Options"] == "nosniff"
            assert response.data == worker.read_bytes()
    finally:
        reset_db()
