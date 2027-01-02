"""Export diagnostics from an isolated app. Never send real credentials or books."""

import json
import re

from playwright.sync_api import expect


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def download_log(page, scope):
    with page.expect_download() as download:
        button(scope, "导出日志").click()
    file = download.value
    assert re.fullmatch(r"axiom-diagnostics-[\dT-]+\.json", file.suggested_filename)
    return json.loads(file.path().read_text(encoding="utf-8"))


def test_help_exports_sanitized_error_after_retry_and_reload(page, server, make_pdf, capture):
    secret = "PRIVATE_DO_NOT_EXPORT"
    request_id = "a1" * 16
    page.goto(server.url + "/#shelf/books")
    page.route(
        "**/local/textbooks",
        lambda route: route.fulfill(
            status=503, json={"error": {"code": "service_unavailable", "message": secret}},
            headers={"X-Request-ID": request_id, "Server-Timing": "axiom;dur=12.5"},
        ),
        times=1,
    )
    page.get_by_label("上传 PDF 教材").set_input_files({
        "name": secret + ".pdf", "mimeType": "application/pdf", "buffer": make_pdf([secret]),
    })
    expect(page.get_by_role("alert")).to_contain_text("教材读取失败")
    button(page, "重试读取").click()
    expect(page.get_by_role("article", name=secret, exact=True)).to_be_visible()
    page.reload()
    button(page, "使用帮助").click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_contain_text("问题排查")
    dialog.get_by_text("查看近期记录", exact=True).click()
    dialog.get_by_label("只看异常").check()
    expect(dialog.locator(".diagnostics-panel ol")).to_contain_text("service_unavailable")
    expect(dialog.locator(".diagnostics-panel ol")).not_to_contain_text(secret)
    capture(page, "help.png")
    log = download_log(page, dialog)
    assert log["format"] == "axiom-diagnostics/v1"
    assert log["summary"]["errors"] >= 1
    assert re.fullmatch(r"[\w-]{8}", log["environment"]["build"])
    assert secret not in json.dumps(log)
    assert secret not in page.evaluate("sessionStorage.getItem('axiom:diagnostics:v1')")
    uploads = [e for e in log["events"] if e.get("endpoint") == "/api/v1/local/textbooks" and e["method"] == "POST"]
    assert [entry["status"] for entry in uploads] == [503, 201]
    failed = uploads[0]
    assert failed["page"] == "shelf/books"
    assert failed["errorCode"] == "service_unavailable"
    assert failed["requestId"] == request_id
    assert failed["serverMs"] == 12.5
    assert failed["elapsedMs"] >= 0
    assert uploads[1]["outcome"] == "ok" and uploads[1]["serverMs"] >= 0
    assert any(event["action"] == "recovery.retry" for event in log["events"])
    # Capture clipboard output without touching the host clipboard.
    page.evaluate("""() => {
        Object.defineProperty(navigator, 'clipboard', {value: {
            async writeText(text) {window.copiedReport = text}
        }});
    }""")
    button(dialog, "复制日志").click()
    expect(dialog).to_contain_text("已复制诊断日志")
    copied = json.loads(page.evaluate("window.copiedReport"))
    assert secret not in json.dumps(copied)
    assert uploads[1] in copied["events"]


def test_profile_works_without_server_and_clears_only_logs(page, server, capture):
    page.set_viewport_size({"width": 390, "height": 844})
    page.route("**/api/**", lambda route: route.abort())
    page.goto(server.url + "/#dashboard")
    page.evaluate("""() => {
        localStorage.setItem('axiom-draft-test', 'PRIVATE_DRAFT');
        window.dispatchEvent(new ErrorEvent('error', {error: new TypeError('PRIVATE_DRAFT')}));
        window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', {
            reason: new Error('PRIVATE_DRAFT'), promise: Promise.resolve()
        }));
    }""")
    button(page, "个人设置").click()
    dialog = page.get_by_role("dialog")
    button(dialog, "导出日志").scroll_into_view_if_needed()
    capture(page, "profile-mobile.png")
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    log = download_log(page, dialog)
    assert "PRIVATE_DRAFT" not in json.dumps(log)
    events = log["events"]
    assert any(e["action"] == "runtime.error" and e["errorType"] == "TypeError" for e in events)
    assert any(e["action"] == "runtime.rejection" for e in events)
    assert any(e["action"] == "http" and e["outcome"] == "error" for e in events)
    button(dialog, "清空日志").click()
    button(dialog, "取消").click()
    assert page.evaluate("sessionStorage.getItem('axiom:diagnostics:v1')")
    button(dialog, "清空日志").click()
    button(dialog, "确认清空").click()
    expect(dialog).to_contain_text("已清空")
    assert page.evaluate("localStorage.getItem('axiom-draft-test')") == "PRIVATE_DRAFT"
    assert not download_log(page, dialog)["events"]


def test_download_from_error_and_recover_when_clipboard_and_storage_are_blocked(page, server, capture):
    page.add_init_script("""(() => {
        Object.defineProperty(window, 'sessionStorage', {get() {throw new Error('disabled')}});
        Object.defineProperty(navigator, 'clipboard', {value: undefined});
    })()""")
    page.goto(server.url + "/#shelf/books")
    assert page.evaluate("""() => {
        try { void sessionStorage; return false; } catch { return !navigator.clipboard; }
    }""")
    page.get_by_label("上传 PDF 教材").set_input_files({
        "name": "PRIVATE-BOOK.pdf", "mimeType": "application/pdf", "buffer": b"not a PDF",
    })
    alert = page.get_by_role("alert").filter(has_text="教材读取失败")
    log = download_log(page, alert)
    assert log["environment"]["storage"] == "memory"
    upload = next(e for e in log["events"] if e.get("endpoint") == "/api/v1/local/textbooks")
    assert upload["outcome"] == "error"
    assert upload["serverFault"].startswith("app.")
    assert "PRIVATE-BOOK" not in json.dumps(log)
    button(page, "使用帮助").click()
    dialog = page.get_by_role("dialog")
    button(dialog, "复制日志").click()
    fallback = dialog.get_by_label("手动复制诊断日志")
    expect(fallback).to_be_editable(editable=False)
    assert "PRIVATE-BOOK" not in fallback.input_value()
    assert json.loads(fallback.input_value())["summary"]["errors"] > 0
    page.evaluate("""() => { URL.createObjectURL = () => {throw new Error("downloads disabled")} }""")
    button(dialog, "导出日志").click()
    expect(dialog).to_contain_text("下载未完成")
    assert json.loads(fallback.input_value())["format"] == log["format"]
    capture(page, "manual-copy.png")


def test_study_actions_survive_an_offline_fallback_without_exporting_the_answer(page, server, make_pdf):
    page.route("**/ai/key/status", lambda r: r.fulfill(json={"configured": True, "state": "ready", "model": "fake"}))
    page.goto(server.url + "/#shelf/books")
    page.get_by_label("上传 PDF 教材").set_input_files({
        "name": "PRIVATE-lesson.pdf", "mimeType": "application/pdf",
        "buffer": make_pdf(["PRIVATE-chapter. y = x+3."]),
    })
    page.route("**/extract-cards", lambda r: r.fulfill(status=503), times=1)
    button(page, "AI 快速建书").click()
    button(page, "改用本地分析").click()
    button(page, "查看学习卡片").click()
    button(page, "本地创建图像").click()
    button(page, "去创建习题").click()
    button(page, "本地出题").click()
    page.locator("#exercise-answer").fill("PRIVATE-answer\n5")
    button(page, "提交批改").click()
    expect(page.locator(".grading-result")).to_be_visible()
    button(page, "使用帮助").click()
    log = download_log(page, page.get_by_role("dialog"))
    assert "PRIVATE-" not in json.dumps(log)
    steps = [(e["action"], e.get("mode"), e["outcome"]) for e in log["events"]]
    assert ("book.analyze", "ai", "error") in steps
    assert ("book.analyze", "local", "ok") in steps
    assert ("visual.create", "local", "ok") in steps
    assert ("exercise.create", "local", "ok") in steps
    assert ("answer.submit", None, "ok") in steps
