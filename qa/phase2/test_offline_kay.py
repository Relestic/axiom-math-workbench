from playwright.sync_api import expect



def test_kay_shows_local_lecture_without_key(page, server):
    assert not page.request.get(server.url + "/api/v1/ai/key/status").json()["configured"]
    model_requests = []
    def record_model_request(request):
        if request.url.endswith("/ai/companion"):
            model_requests.append(request.url)

    page.on("request", record_model_request)
    page.goto(server.url + "/#desk/textbook")
    page.locator(".companion-stage svg.kay-view").wait_for()
    page.get_by_role("button", name="解释当前定义", exact=True).click()
    reply = page.get_by_role("log", name="伴学对话记录").locator("article.assistant")
    expect(reply).to_contain_text("小刻 · 本地讲义")
    actions = page.get_by_role("combobox", name="小刻动作")
    expect(actions.locator("option")).to_have_count(26)  # Placeholder plus 25 actions.
    expect(page.get_by_role("combobox", name="小刻表情").locator("option")).to_have_count(25)
    actions.select_option("eat-honey")
    expect(page.locator('.kay-view image[href$="/foods/honey.png"]').first).to_be_attached()
    assert not model_requests
