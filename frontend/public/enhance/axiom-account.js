/* Axiom enhancement: local workstation accounts (email + password)
 *
 * Responsibilities:
 *  1. A login / register gate for the loopback workstation, styled with the
 *     app's own auth classes (reuses .auth-page, .auth-card, ...).
 *  2. Account section injected into the existing "学习者设置" modal.
 *  3. Display-name sync: the app stores the name in localStorage("axiom-name");
 *     we mirror it to the account record so a reload keeps the right name.
 */
(function () {
  "use strict";
  var boot = window.__AXIOM_ENHANCE__;
  if (!boot || boot.serverMode) return;

  var ACCOUNT_KEY = "axiom-account";
  var SKIP_KEY = "axiom-account-skip";
  var account = boot.account || null;
  var gate = null;
  var gateTab = "login";
  var gateBusy = false;

  function readAccount() {
    try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null"); } catch (e) { return null; }
  }

  function storeAccount(next) {
    account = next && next.id ? next : null;
    boot.account = account;
    try {
      if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
      else localStorage.removeItem(ACCOUNT_KEY);
    } catch (e) { /* ignore */ }
  }

  function setSessionName(name) {
    if (!name) return;
    try { localStorage.setItem("axiom-name", name); } catch (e) { /* ignore */ }
  }

  function api(path, options) {
    options = options || {};
    var opts = { method: options.method || "GET", credentials: "same-origin", headers: {} };
    if (options.body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(options.body);
    }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (res.ok) return data;
        var message = (data && data.error && data.error.message) || ("请求失败（HTTP " + res.status + "）");
        var err = new Error(message);
        err.status = res.status;
        err.code = data && data.error && data.error.code;
        throw err;
      });
    });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* ---------------- gate ---------------- */

  function buildGate() {
    gate = el("div", "auth-page ax-gate");
    gate.id = "ax-gate";
    gate.hidden = true;

    var brand = el("section", "auth-brand ax-gate-brand");
    brand.appendChild(el("span", "ax-gate-mark", "Σ"));
    brand.appendChild(el("h1", "", "Axiom 公理"));
    brand.appendChild(el("p", "auth-kicker", "数学系 AI 学习工作台"));
    var headline = el("h2");
    headline.innerHTML = "建立你自己的<br>本机学习账号。";
    brand.appendChild(headline);
    var list = el("ul");
    [
      "邮箱加密码注册，教材、卡片、作答与笔记按账号独立保存",
      "同一台电脑上可创建多个账号，互不干扰",
      "账号与数据只保存在这台电脑的 data 目录，不离开本机"
    ].forEach(function (line) {
      var li = el("li");
      li.appendChild(document.createTextNode(line));
      list.appendChild(li);
    });
    brand.appendChild(list);
    var tag = el("div", "ax-gate-tag");
    tag.textContent = "本机账号 · 无需联网";
    brand.appendChild(tag);

    var panel = el("section", "auth-panel");
    var card = el("div", "auth-card ax-gate-card");

    var tabs = el("div", "auth-tabs");
    var tabLogin = el("button", "active", "登录");
    tabLogin.type = "button";
    tabLogin.setAttribute("data-tab", "login");
    var tabRegister = el("button", "", "注册新账号");
    tabRegister.type = "button";
    tabRegister.setAttribute("data-tab", "register");
    tabs.appendChild(tabLogin);
    tabs.appendChild(tabRegister);
    card.appendChild(tabs);

    var form = el("form");
    form.setAttribute("novalidate", "novalidate");

    var nameField = el("label", "auth-field ax-field-name");
    nameField.hidden = true;
    nameField.appendChild(el("span", "", "显示名称"));
    var nameBox = el("div");
    var nameInput = el("input");
    nameInput.type = "text";
    nameInput.placeholder = "例如：林越";
    nameInput.maxLength = 24;
    nameInput.autocomplete = "nickname";
    nameBox.appendChild(nameInput);
    nameField.appendChild(nameBox);
    form.appendChild(nameField);

    var emailField = el("label", "auth-field");
    emailField.appendChild(el("span", "", "邮箱"));
    var emailBox = el("div");
    var emailInput = el("input");
    emailInput.type = "email";
    emailInput.placeholder = "you@example.com";
    emailInput.autocomplete = "username";
    emailInput.required = true;
    emailBox.appendChild(emailInput);
    emailField.appendChild(emailBox);
    form.appendChild(emailField);

    var passField = el("label", "auth-field");
    passField.appendChild(el("span", "", "密码"));
    var passBox = el("div");
    var passInput = el("input");
    passInput.type = "password";
    passInput.placeholder = "输入密码";
    passInput.autocomplete = "current-password";
    passInput.required = true;
    passBox.appendChild(passInput);
    passField.appendChild(passBox);
    form.appendChild(passField);

    var errorBox = el("div", "auth-error");
    errorBox.setAttribute("role", "alert");
    errorBox.hidden = true;
    var errorText = el("span");
    errorBox.appendChild(errorText);
    form.appendChild(errorBox);

    var submit = el("button", "auth-submit", "登录并进入");
    submit.type = "submit";
    form.appendChild(submit);
    card.appendChild(form);

    var guest = el("button", "auth-offline", "先不登录，以本机默认空间体验");
    guest.type = "button";
    card.appendChild(guest);

    var hint = el("p", "auth-hint", "独立账号的教材、卡片、作答、笔记与学习进度按账号分开保存；密码仅以加盐哈希保存在本机。选择默认空间时看到的是未登录的公用演示数据。");
    card.appendChild(hint);

    panel.appendChild(card);
    gate.appendChild(brand);
    gate.appendChild(panel);

    function setError(message) {
      if (message) {
        errorText.textContent = message;
        errorBox.hidden = false;
      } else {
        errorText.textContent = "";
        errorBox.hidden = true;
      }
    }

    function syncTab() {
      var register = gateTab === "register";
      tabLogin.className = register ? "" : "active";
      tabRegister.className = register ? "active" : "";
      nameField.hidden = !register;
      passInput.placeholder = register ? "至少 10 个字符" : "输入密码";
      passInput.autocomplete = register ? "new-password" : "current-password";
      submit.textContent = register ? "注册并进入" : "登录并进入";
      setError("");
    }

    tabLogin.addEventListener("click", function () { gateTab = "login"; syncTab(); emailInput.focus(); });
    tabRegister.addEventListener("click", function () { gateTab = "register"; syncTab(); nameInput.focus(); });

    emailInput.addEventListener("keydown", function (e) { if (e.key === "Enter") e.stopPropagation(); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (gateBusy) return;
      var email = emailInput.value.trim();
      var password = passInput.value.trim();
      var name = nameInput.value.trim();
      if (!email) { setError("请填写邮箱"); emailInput.focus(); return; }
      if (!password) { setError("请填写密码"); passInput.focus(); return; }
      if (gateTab === "register" && password.length < 10) { setError("密码至少需要 10 个字符"); passInput.focus(); return; }
      gateBusy = true;
      submit.disabled = true;
      submit.textContent = gateTab === "register" ? "正在注册…" : "正在登录…";
      setError("");
      var path = gateTab === "register" ? "/api/v1/local/accounts/register" : "/api/v1/local/accounts/login";
      var body = gateTab === "register"
        ? { email: email, password: password, display_name: name }
        : { email: email, password: password };
      api(path, { method: "POST", body: body }).then(function (data) {
        var acct = data && data.account;
        if (!acct || !acct.id) throw new Error("账号服务返回异常");
        // The boot script parks the guest sandbox and sets the display name
        // after the swap, so we deliberately do not touch axiom-name here.
        storeAccount(acct);
        try { localStorage.removeItem(SKIP_KEY); } catch (e) { /* ignore */ }
        location.reload();
      }).catch(function (err) {
        gateBusy = false;
        submit.disabled = false;
        submit.textContent = gateTab === "register" ? "注册并进入" : "登录并进入";
        setError((err && err.message) || "操作失败，请稍后重试");
      });
    });

    guest.addEventListener("click", function () {
      try { localStorage.setItem(SKIP_KEY, "1"); } catch (e) { /* ignore */ }
      hideGate();
    });

    gate._sync = syncTab;
    gate._sync();
    return gate;
  }

  function showGate() {
    if (!document.body) return;
    if (!gate) buildGate();
    if (!gate.isConnected) document.body.appendChild(gate);
    gate.hidden = false;
    document.documentElement.style.overflow = "hidden";
    var first = gate.querySelector("input");
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { /* ignore */ } }, 60);
  }

  function hideGate() {
    if (gate) gate.hidden = true;
    document.documentElement.style.overflow = "";
  }

  /* ---------------- profile modal sections ---------------- */

  function accountSummary() {
    if (account) return "已登录：" + account.email;
    return "当前为本机默认空间（未登录），看到的是公用演示数据。";
  }

  function buildProfileBlock(modal) {
    var frag = document.createDocumentFragment();

    // --- account block ---
    var block = el("div", "ax-profile-block");
    block.setAttribute("data-ax-profile", "account");
    var head = el("div", "ax-block-head");
    head.appendChild(el("strong", "", "本机账号"));
    var pill = el("span", "ax-pill" + (account ? "" : " is-guest"), account ? "独立账号" : "默认空间");
    head.appendChild(pill);
    block.appendChild(head);
    var status = el("p", "ax-account-status", accountSummary());
    block.appendChild(status);

    var row = el("div", "ax-btn-row");
    if (account) {
      var logout = el("button", "btn", "退出登录 / 切换账号");
      logout.type = "button";
      logout.addEventListener("click", function () {
        logout.disabled = true;
        api("/api/v1/local/accounts/logout", { method: "POST" }).catch(function () {}).then(function () {
          storeAccount(null);
          try { localStorage.removeItem(SKIP_KEY); } catch (e) { /* ignore */ }
          location.reload();
        });
      });
      row.appendChild(logout);
    } else {
      var open = el("button", "btn primary", "登录 / 注册独立账号");
      open.type = "button";
      open.addEventListener("click", function () { showGate(); });
      row.appendChild(open);
    }
    block.appendChild(row);

    if (account) {
      var box = el("details", "advanced-connection ax-password-box");
      box.appendChild(el("summary", "", "修改登录密码"));
      var passForm = el("form", "ax-pass-form");
      var current = el("input", "text-input");
      current.type = "password";
      current.placeholder = "当前密码";
      current.autocomplete = "current-password";
      var next = el("input", "text-input");
      next.type = "password";
      next.placeholder = "新密码（至少 10 个字符）";
      next.autocomplete = "new-password";
      var pmsg = el("span", "ax-note");
      var pbtn = el("button", "btn", "更新密码");
      pbtn.type = "submit";
      passForm.appendChild(current);
      passForm.appendChild(next);
      passForm.appendChild(pbtn);
      passForm.appendChild(pmsg);
      passForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var cur = current.value.trim();
        var nxt = next.value.trim();
        if (!cur || !nxt) { pmsg.textContent = "请填写当前密码与新密码"; pmsg.style.color = "var(--rose)"; return; }
        if (nxt.length < 10) { pmsg.textContent = "新密码至少需要 10 个字符"; pmsg.style.color = "var(--rose)"; return; }
        if (nxt === cur) { pmsg.textContent = "新密码不能与当前密码相同"; pmsg.style.color = "var(--rose)"; return; }
        pbtn.disabled = true;
        pmsg.style.color = "";
        pmsg.textContent = "正在更新…";
        api("/api/v1/local/accounts/password", { method: "POST", body: { current_password: cur, new_password: nxt } })
          .then(function () {
            current.value = "";
            next.value = "";
            pmsg.style.color = "var(--green)";
            pmsg.textContent = "密码已更新，下次登录请使用新密码。";
          })
          .catch(function (err) {
            pmsg.style.color = "var(--rose)";
            pmsg.textContent = (err && err.message) || "密码更新失败";
          })
          .then(function () { pbtn.disabled = false; });
      });
      box.appendChild(passForm);
      block.appendChild(box);
    } else {
      block.appendChild(el("p", "ax-note", "注册后本机默认空间里的旧记录不会被删除：随时退出登录即可回到默认空间查看。"));
    }
    frag.appendChild(block);

    return frag;
  }

  function scanModals() {
    var modals = document.querySelectorAll(".modal");
    Array.prototype.forEach.call(modals, function (modal) {
      if (modal.querySelector("[data-ax-profile]")) return;
      var heading = modal.querySelector("h2");
      if (!heading || heading.textContent.trim() !== "学习者设置") return;
      modal.appendChild(buildProfileBlock(modal));
    });
  }

  function observeModals() {
    scanModals();
    var observer = new MutationObserver(function () { scanModals(); });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  /* ---------------- display name mirror ---------------- */

  function patchNameMirror() {
    var nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      var result = nativeSetItem.apply(this, arguments);
      try {
        if (this === window.localStorage && key === "axiom-name") {
          var acct = readAccount();
          var name = String(value == null ? "" : value).trim();
          if (acct && name && name !== acct.display_name) {
            acct.display_name = name;
            storeAccount(acct);
            api("/api/v1/local/accounts/me", { method: "PATCH", body: { display_name: name } }).catch(function () {});
          }
        }
      } catch (e) { /* never break the app's storage writes */ }
      return result;
    };
  }

  /* ---------------- boot ---------------- */

  function init() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", init);
      return;
    }
    observeModals();
    patchNameMirror();

    api("/api/v1/local/accounts/me").then(function (data) {
      var live = data && data.account;
      if (live && live.id) {
        var cached = readAccount();
        if (!cached || cached.id !== live.id || cached.email !== live.email) {
          storeAccount(live);
          setSessionName(live.display_name);
          location.reload();
          return;
        }
        if (cached.display_name !== live.display_name) storeAccount(live);
        setSessionName(live.display_name);
        hideGate();
        return;
      }
      if (account) {
        storeAccount(null);
        location.reload();
        return;
      }
      var skipped = null;
      try { skipped = localStorage.getItem(SKIP_KEY); } catch (e) { /* ignore */ }
      if (skipped === "1") hideGate();
      else showGate();
    }).catch(function () {
      /* Backend unreachable: leave the app to display its own connection error. */
    });
  }

  init();
})();
