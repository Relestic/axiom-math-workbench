"""End-to-end guided study on an isolated portable workstation, without external calls."""

import re

from fake_deepseek import DUMMY_KEY
from playwright.sync_api import expect
from workstation import bootstrap, drag_pdf


def button(view, name):
    return view.get_by_role("button", name=name, exact=True)


def test_return_to_generated_exercise_remembers_each_draft(page, server, capture):
    def question(value):
        return {
            "title": f"常数函数 {value} 的连续性",
            "statement": f"证明 f(x) = {value} 在实数轴上连续。",
            "exercise_type": "proof",
            "hint": "比较任意两点的函数值。",
            "solution_steps": ["函数值之差为零，小于任意正数。"],
            "checks": ["选取任意一点。", "给出正的邻域半径。"],
        }

    first, second = question(17), question(-19)
    server.use_mock_deepseek([
        {"contains": [first["statement"]], "reply": {"exercises": [second]}},
        {"contains": ["recent_statements"], "reply": {"exercises": [first]}},
    ])
    assert page.request.put(
        server.url + "/api/v1/ai/key",
        data={"api_key": DUMMY_KEY, "model": "deepseek-flash"},
        headers={"Origin": server.url},
    ).ok
    page.goto(server.url + "/#desk/exercises")
    topic = page.get_by_role("combobox", name="选择章节知识点")
    topic.select_option("continuous")
    picker = page.get_by_role("combobox", name="选择练习题")
    answer = page.locator("#exercise-answer")
    generate = button(page, "+ AI 再出一道题")
    switch = button(page, "切换参数题")
    back = button(page, "返回生成题")
    expect(switch).to_be_visible()
    expect(back).to_have_count(0)
    generate.click()
    expect(picker.locator("option:checked")).to_contain_text(first["title"])
    first_id = picker.input_value()
    answer.fill("第一道生成题的证明")
    generate.click()
    expect(picker.locator("option:checked")).to_contain_text(second["title"])
    second_id = picker.input_value()
    assert second_id != first_id
    answer.fill("第二道生成题的证明")
    picker.select_option(first_id)
    switch.click()
    expect(picker).to_have_value("continuous-2")
    expect(back).to_be_visible()
    switch.click()
    expect(picker).to_have_value("continuous-3")
    answer.fill("参数题的证明")
    capture(page, "switch-parameter.png")
    topic.select_option("uniform")
    expect(back).to_have_count(0)
    topic.select_option("continuous")
    page.reload()
    expect(picker).to_have_value("continuous-3")
    back.click()
    expect(picker).to_have_value(first_id)
    expect(answer).to_have_value("第一道生成题的证明")
    expect(back).to_have_count(0)
    capture(page, "switch-generated.png")
    switch.click()
    expect(picker).to_have_value("continuous-3")
    expect(answer).to_have_value("参数题的证明")
    picker.select_option(second_id)
    picker.select_option("continuous-5")
    back.click()
    expect(picker).to_have_value(second_id)
    expect(answer).to_have_value("第二道生成题的证明")

    # A full browser store must not lose the in-session selection or the draft.
    page.evaluate("""() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (key.startsWith("axiom-exercise-variant-") || key.startsWith("axiom-draft-"))
                throw new DOMException("Full", "QuotaExceededError");
            save.call(this, key, value);
        };
    }""")
    picker.select_option(first_id)
    answer.fill("仅保留在本页的草稿")
    switch.click()
    expect(picker).to_have_value("continuous-5")
    back.click()
    expect(picker).to_have_value(first_id)
    expect(answer).to_have_value("仅保留在本页的草稿")
    assert len(bootstrap(page, server)["exercises"]) == 2
    assert len(server.model_requests()) == 2


def test_return_to_generated_exercise_finds_existing_questions_on_mobile(page, server, capture):
    old, latest = "variant-" + "a" * 32, "card-ex-" + "b" * 32
    catalog = bootstrap(page, server)
    catalog["exercises"] = [
        {"id": code, "code": code, "topic_id": "continuous", "title": title, "source": source}
        for code, title, source in [(old, "旧变式", "ai-variant"), (latest, "新习题", "textbook-exercise")]
    ]
    page.route("**/local/bootstrap-extras", lambda route: route.fulfill(json=catalog))
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(server.url + "/#desk/exercises")
    page.get_by_role("combobox", name="选择章节知识点").select_option("continuous")
    picker = page.get_by_role("combobox", name="选择练习题")
    expect(picker).to_have_value("continuous-2")
    expect(picker.locator('optgroup[label="生成题（2）"] option')).to_have_count(2)
    expect(picker.locator('optgroup[label="参数题"] option')).to_have_count(4)
    back = button(page, "返回生成题")
    expect(back).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    capture(page, "switch-mobile.png")
    back.click()
    expect(picker).to_have_value(latest)
    picker.select_option(old)
    button(page, "切换参数题").click()
    back.click()
    expect(picker).to_have_value(old)
    # If the last selection has since disappeared, use the latest available question.
    button(page, "切换参数题").click()
    catalog["exercises"].pop(0)
    page.reload()
    back.click()
    expect(picker).to_have_value(latest)
    catalog["exercises"].clear()
    page.reload()
    expect(button(page, "切换参数题")).to_be_visible()
    expect(back).to_have_count(0)
    expect(picker).to_have_count(0)


def upload_lesson(page, server, content):
    page.goto(server.url + "/#shelf/books")
    document = drag_pdf(page, content)
    book = page.get_by_role("article", name=document["title"], exact=True)
    expect(book).to_be_visible()
    return book


def test_five_steps_recover_grade_and_restore_on_reload(page, server, make_pdf, capture):
    page.goto(server.url + "/#dashboard")
    guide = page.get_by_role("navigation", name="教材学习流程")
    expect(guide.get_by_role("button")).to_have_count(5)
    capture(page, "01-home.png")
    button(page, "上传教材").click()
    data = make_pdf(["Quadratic function. Study y = x^2 + 1."])
    book = drag_pdf(page, data)
    entry = page.get_by_role("article", name=book["title"], exact=True)
    button(entry, "本地分析").click()
    expect(entry).to_contain_text("1 张学习卡片")
    capture(page, "02-book.png")
    button(entry, "查看学习卡片").click()
    button(page, "本地创建图像").click()
    expect(page.get_by_label("函数 1 表达式")).to_have_value("x^2+1")
    expect(page.locator(".fw-plot-canvas .js-line").first).to_be_visible()
    capture(page, "03-plot.png")
    button(page, "去创建习题").click()
    button(page, "本地出题").click()
    answer = page.locator("#exercise-answer")
    answer.fill("5")
    page.route("**/local/attempts", lambda route: route.abort(), times=1)
    button(page, "提交批改").click()
    expect(page.get_by_role("alert")).to_contain_text("批改")
    expect(answer).to_have_value("5")
    capture(page, "04-retry.png")
    button(page, "重试批改").click()
    expect(page.locator(".grading-result")).to_contain_text("100")
    expect(page.locator(".grading-result")).to_be_in_viewport()
    expect(page.get_by_text("本轮已完成", exact=True)).to_be_visible()
    page.reload()
    expect(answer).to_have_value("5")
    expect(page.locator(".grading-result")).to_contain_text("100")
    assert len(bootstrap(page, server)["attempts"]) == 1
    page.goto(server.url + "/#dashboard")
    button(page, "查看批改").click()
    expect(page.locator(".grading-result")).to_be_focused()
    expect(page.locator(".grading-result")).to_be_in_viewport()
    expect(page.locator(".fw-plot-canvas .js-line").first).to_be_visible()
    capture(page, "05-grade.png")
    page.set_viewport_size({"width": 390, "height": 844})
    button(page, "切换深色主题").click()
    expect(guide).to_be_visible()
    expect(answer).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    capture(page, "06-mobile.png")
    answer.fill("4")
    expect(page.get_by_text("本轮已完成", exact=True)).to_have_count(0)
    expect(page.locator(".grading-result")).to_have_count(0)
    page.reload()
    expect(answer).to_have_value("4")
    expect(page.locator(".grading-result")).to_have_count(0)


def test_step_navigation_uses_the_card_selected_on_the_shelf(page, server, make_pdf):
    book = upload_lesson(page, server, make_pdf(["First y = 2*x+1.", "Second y = x^2."]))
    button(book, "选整本书").click()
    button(book, "本地分析").click()
    expect(book).to_contain_text("已生成 2 张学习卡片")
    selector = book.get_by_role("combobox", name="选择学习卡片")
    first = selector.locator("option").first.get_attribute("value")
    expect(selector).to_have_value(first)
    page.get_by_role("button", name="第 3 步 创建图像").click()
    expect(page.get_by_role("combobox", name="选择章节知识点")).to_have_value(first)
    button(page, "本地创建图像").click()
    expect(page.get_by_label("函数 1 表达式")).to_have_value("2*x+1")


def test_analyze_retry_after_the_server_has_saved_cards(page, server, make_pdf):
    source = "Calculating a quadratic value."
    card = {"title": "函数求值", "definition": "把自变量代入给定的表达式。", "page_start": 1, "page_end": 1}
    server.use_mock_deepseek([{"contains": [source], "reply": {"cards": [card]}}])
    assert page.request.put(
        server.url + "/api/v1/ai/key",
        data={"api_key": DUMMY_KEY, "model": "deepseek-flash"},
        headers={"Origin": server.url},
    ).ok
    book = upload_lesson(page, server, make_pdf([source]))

    def lose_response(route):
        assert route.fetch().ok
        route.abort()

    page.route("**/extract-cards", lose_response, times=1)
    button(book, "AI 快速建书").click()
    button(book, "重试分析").click()
    expect(book).to_contain_text("已生成 1 张学习卡片")
    assert len(server.model_requests()) == 1
    assert len(bootstrap(page, server)["cards"]) == 1


def test_catalog_retry_does_not_repeat_a_completed_batch(page, server, make_pdf):
    book = upload_lesson(page, server, make_pdf(["First formula. y = x^2."]))
    calls = []
    page.on(
        "request",
        lambda request: calls.append(request.url) if request.url.endswith("/extract-cards") else None,
    )
    page.route("**/local/bootstrap-extras", lambda route: route.fulfill(status=503), times=1)
    button(book, "本地分析").click()
    expect(book.get_by_role("alert")).to_contain_text("卡片已保存")
    button(book, "重试加载卡片").click()
    expect(book).to_contain_text("已生成 1 张学习卡片")
    expect(page.get_by_role("alert")).to_have_count(0)
    assert len(calls) == 1
    assert len(bootstrap(page, server)["cards"]) == 1


def test_upload_batch_retries_only_failed_files(page, server, make_pdf):
    page.goto(server.url + "/#shelf/books")
    uploads = []

    def receive(route):
        uploads.append(route.request.url)
        if len(uploads) == 2:
            route.fulfill(status=503)
        else:
            route.continue_()

    page.route("**/local/textbooks", receive)
    page.get_by_label("上传 PDF 教材").set_input_files(
        [
            {"name": name + ".pdf", "mimeType": "application/pdf", "buffer": make_pdf([name])}
            for name in ("Algebra", "Geometry")
        ]
    )
    expect(page.get_by_role("alert")).to_contain_text("Geometry.pdf")
    expect(page.get_by_role("article", name="Algebra", exact=True)).to_be_visible()
    button(page, "重试读取").click()
    expect(page.get_by_role("article", name="Geometry", exact=True)).to_be_visible()
    assert len(uploads) == 3
    assert len(bootstrap(page, server)["textbooks"]) == 2


def test_failed_upload_can_retry_without_selecting_the_file_again(page, server, make_pdf):
    page.goto(server.url + "/#shelf/books")
    page.route(
        "**/local/textbooks",
        lambda route: route.fulfill(status=422, json={"error": {"message": "无法读取 PDF 结构"}}),
        times=1,
    )
    page.get_by_label("上传 PDF 教材").set_input_files(
        {
            "name": "calculus.pdf",
            "mimeType": "application/pdf",
            "buffer": make_pdf(["Definition of continuity."]),
        }
    )
    expect(page.get_by_role("alert")).to_contain_text("calculus.pdf")
    button(page, "重试读取").click()
    expect(page.get_by_role("article", name="calculus", exact=True)).to_be_visible()
    assert len(bootstrap(page, server)["textbooks"]) == 1


def test_blank_page_manual_capture_to_local_outline_and_cloze(page, server, make_pdf, capture):
    entry = upload_lesson(page, server, make_pdf([None]))
    button(entry, "本地分析").click()
    expect(entry).to_contain_text("没有可提取的文字")
    button(entry, "手动摘录").click()
    entry.get_by_label("教材原文摘录").fill("极限的唯一性。收敛的数列只有一个极限。")
    button(entry, "保存摘录").click()
    button(entry, "查看学习卡片").click()
    button(page, "本地创建图像").click()
    expect(page.locator(".diagram-figure")).to_contain_text("极限的唯一性")
    capture(page, "07-outline.png")
    button(page, "去创建习题").click()
    button(page, "本地出题").click()
    expect(page.locator(".exercise-question")).to_contain_text("____")
    page.locator("#exercise-answer").fill("不匹配")
    button(page, "提交批改").click()
    expect(page.locator(".grading-result")).to_contain_text("与原文不一致")
    expect(page.locator(".grading-result")).to_contain_text("原文答案")


def test_ai_plot_failure_retry_and_cancel_keep_the_current_card(page, server, make_pdf):
    page.route(
        "**/ai/key/status",
        lambda r: r.fulfill(json={"configured": True, "state": "ready", "model": "fake"}),
    )
    entry = upload_lesson(page, server, make_pdf(["Linear functions. y = 2*x+1."]))
    button(entry, "本地分析").click()
    button(entry, "查看学习卡片").click()
    toggle = page.get_by_label("翻到卡片自动精配")
    if toggle.is_checked():
        toggle.uncheck()
    page.route(
        "**/cards/*/visual",
        lambda route: route.fulfill(status=502, json={"error": {"message": "模型不可用"}}),
        times=1,
    )
    button(page, "AI 生成本卡配套图像").click()
    expect(page.get_by_role("alert")).to_contain_text("模型不可用")
    pending = []
    page.route("**/cards/*/visual", lambda route: pending.append(route), times=1)
    with page.expect_request("**/cards/*/visual"):
        button(page, "重试配图").click()
    button(page, "取消生成").click()
    pending[0].fulfill(json={"visual": {"board": "diagram"}, "preview": True})
    button(page, "本地创建图像").click()
    expect(page.get_by_label("函数 1 表达式")).to_have_value("2*x+1")
    assert bootstrap(page, server)["cards"][0]["visual"]["board"] == "explore"


def test_enrichment_leaves_manual_drawing_alone_and_retry_is_optional(page, server, make_pdf):
    mock_ai(page)
    book = upload_lesson(page, server, make_pdf(["A line. y=x+1."]))
    button(book, "本地分析").click()
    button(book, "查看学习卡片").click()
    curve = page.get_by_label("函数 1 表达式")
    curve.fill("3*x+7")
    button(page, "应用公式与范围").click()
    expect(page.get_by_text("图像已就绪", exact=True)).to_be_visible()
    requests = []

    def fail(route):
        requests.append(route.request.url.rsplit("/", 1)[-1])
        route.fulfill(status=503)

    page.route("**/local/cards/*/*", fail)
    button(page, "一键精配本卡").click()
    alert = page.locator("#desk-study").get_by_role("alert")
    expect(alert).to_contain_text("证明")
    assert requests == ["proof", "exercises"]
    button(alert, "关闭精配提示").click()
    expect(alert).to_have_count(0)
    expect(curve).to_have_value("3*x+7")


def test_reader_retry_and_compatibility_mode(page, server, make_pdf):
    entry = upload_lesson(page, server, make_pdf(["A definition on page one.", "Page two."]))
    page.route("**/file?probe=1", lambda r: r.fulfill(status=404), times=1)
    button(entry, "在书桌阅读").click()
    expect(page.get_by_role("alert")).to_contain_text("找不到教材原文件")
    button(page, "重试读取").click()
    expect(page.locator("iframe[title='课本原文 PDF']")).to_be_visible()
    button(page, "切换兼容阅读").click()
    expect(page.get_by_role("img", name="教材原文第 1 页")).to_be_visible()
    button(page, "下一页").click()
    image = page.get_by_role("img", name="教材原文第 2 页")
    expect(image).to_be_visible()
    assert image.evaluate("img => img.naturalWidth > 100")


def test_broken_desk_module_does_not_break_other_tabs(page, server):
    asset = "**/assets/DiagramWorkspace-*.js"
    page.route(asset, lambda r: r.abort())
    page.goto(server.url + "/#desk/diagram")
    expect(page.locator("#desk-board").get_by_role("alert")).to_contain_text("黑板暂时无法显示")
    expect(page.get_by_label("选择课程或教材")).to_be_visible()
    page.get_by_role("tab", name="2D 函数").click()
    expect(page.get_by_label("函数 1 表达式")).to_be_editable()
    page.get_by_role("tab", name="文字图解").click()
    page.unroute(asset)
    button(page, "重新加载工作台").click()
    expect(page.locator(".diagram-figure")).to_be_visible()


def test_legacy_calculation_reports_pending_until_self_checked(page, server, make_pdf):
    entry = upload_lesson(page, server, make_pdf(["A line. y = x+1."]))
    button(entry, "本地分析").click()
    button(entry, "查看学习卡片").click()
    button(page, "本地创建图像").click()
    expect(button(page, "去创建习题")).to_be_visible()
    catalog = bootstrap(page, server)
    card = catalog["cards"][0]["id"]
    code = "card-ex-" + "0" * 32
    exercise = {
        "id": code,
        "code": code,
        "topic_id": card,
        "title": "计算题",
        "statement": "求最大值。",
        "type": "calculation",
        "source": "textbook-exercise",
        "solution_steps": ["最大值为 2。"],
    }
    attempt = {
        "id": "pending",
        "exercise_id": code,
        "exercise": exercise,
        "answer_text": "2",
        "self_rating": "pending",
        "created_at": "2026-11-23T12:00:00Z",
        "feedback": {"status": "needs_review", "score": None, "summary": "请自行核对。"},
    }
    catalog.update(exercises=[exercise], attempts=[attempt])
    page.route("**/local/bootstrap-extras", lambda r: r.fulfill(json=catalog))

    def rate(route):
        attempt["self_rating"] = route.request.post_data_json["self_rating"]
        route.fulfill(json=attempt)

    page.route("**/attempts/pending/self-rating", rate)
    page.goto(server.url + "/#desk/exercises")
    page.reload()
    expect(page.get_by_text("作答已保存，待核对", exact=True)).to_be_visible()
    expect(page.get_by_text("本轮已完成", exact=True)).to_have_count(0)
    page.get_by_text("对照参考解答", exact=True).click()
    expect(page.get_by_text("最大值为 2。")).to_be_visible()
    button(page, "已核对，已理解").click()
    expect(page.get_by_text("本轮已完成", exact=True)).to_be_visible()


def mock_ai(page):
    page.route(
        "**/ai/key/status",
        lambda route: route.fulfill(json={"configured": True, "state": "ready", "model": "fake"}),
    )


def test_plot_renderer_failure_preserves_the_curve_and_offers_a_static_view(page, server):
    page.route("**/assets/plotly-basic*.js", lambda route: route.abort())
    page.goto(server.url + "/#desk/explore")
    workspace = page.locator(".fw-plot")
    expect(workspace.get_by_role("alert")).to_contain_text("静态预览")
    expect(workspace.get_by_role("img", name="函数静态预览")).to_be_visible()
    expect(workspace.locator("svg path").first).to_have_attribute("d", re.compile("^M"))
    expect(button(workspace, "重试交互绘图")).to_be_visible()
    expect(page.get_by_label("函数 1 表达式")).to_be_editable()


def test_companion_retry_local_edit_and_undo(page, server, capture):
    mock_ai(page)
    page.goto(server.url + "/#desk/explore")
    prompt = page.get_by_label("向小刻提问")
    expression = page.get_by_label("函数 1 表达式")
    expect(page.locator(".companion-intro")).to_contain_text("可以问")
    original = expression.input_value()
    question = "把第一条曲线改成3*x+7"
    page.route("**/ai/companion", lambda r: r.fulfill(status=503, json={"error": {"message": "服务繁忙"}}))
    prompt.fill(question)
    button(page, "发送").click()
    expect(page.get_by_role("alert")).to_contain_text("服务繁忙")
    expect(prompt).to_have_value(question)
    expect(expression).to_have_value(original)
    capture(page, "08-edit.png")
    with page.expect_request("**/ai/companion"):
        button(page, "重试提问").click()
    button(page, "改用本地处理").click()
    expect(expression).to_have_value("3*x+7")
    expect(page.get_by_role("log", name="伴学对话记录")).to_contain_text("本地识别到")
    button(page, "撤销修改").click()
    expect(expression).to_have_value(original)


def test_invalid_diagram_and_cancel_keep_the_original(page, server):
    mock_ai(page)
    page.goto(server.url + "/#desk/diagram")
    prompt = page.get_by_label("用一句话描述图解")
    figure = page.locator(".diagram-figure")
    original = figure.inner_text()
    page.route("**/ai/local-diagram", lambda r: r.fulfill(json={"scene": {"title": "不完整"}}), times=1)
    prompt.fill("标出交点")
    button(page, "生成图解").click()
    expect(page.get_by_role("alert")).to_contain_text("已保留原图")
    expect(prompt).to_have_value("标出交点")
    pending = []
    page.route("**/ai/local-diagram", lambda route: pending.append(route), times=1)
    with page.expect_request("**/ai/local-diagram"):
        button(page, "重试图解").click()
    button(page, "取消生成").click()
    pending[0].fulfill(status=503)
    assert figure.inner_text() == original
    expect(prompt).to_have_value("标出交点")
    button(page, "Thomae 函数").click()
    expect(figure).to_contain_text("Thomae")


def test_ai_failures_local_fallback_and_lost_response(page, server, make_pdf):
    mock_ai(page)
    entry = upload_lesson(page, server, make_pdf(["A line. y = x+3."]))
    page.route("**/extract-cards", lambda r: r.fulfill(status=503), times=1)
    button(entry, "AI 快速建书").click()
    button(entry, "改用本地分析").click()
    button(entry, "查看学习卡片").click()
    expect(page.get_by_label("翻到卡片自动精配")).not_to_be_checked()
    button(page, "本地创建图像").click()
    button(page, "去创建习题").click()
    page.route("**/cards/*/exercises", lambda r: r.fulfill(status=502), times=1)
    button(page, "AI 生成本卡配套练习题").click()
    button(page, "改用本地出题").click()
    page.locator("#exercise-answer").fill("5")

    def lose_response(route):
        assert route.fetch().ok
        route.abort()

    page.route("**/local/attempts", lose_response, times=1)
    button(page, "提交批改").click()
    button(page, "重试批改").click()
    expect(page.locator(".grading-result")).to_contain_text("100")
    assert len(bootstrap(page, server)["attempts"]) == 1
