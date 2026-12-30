/* Axiom enhancement: formula input assistant (Σ)
 *
 * A focus-following launcher attaches to every writable text field. The panel
 * offers three palettes (plain text for proofs, LaTeX for notes / chat, plain
 * expressions for the function & surface blackboards), inserts at the caret
 * through the native value setter so React's controlled inputs stay in sync,
 * and renders a live KaTeX preview of what has been written.
 */
(function () {
  "use strict";
  if (window.__axiomFormula) return;
  window.__axiomFormula = true;

  function katexReady() {
    return !!(window.katex && typeof window.katex.renderToString === "function");
  }

  /* ---------------- palettes ---------------- */

  function pair(label, before, after) {
    return { label: label, before: before, after: after == null ? "" : after };
  }
  function texKey(label, tex) {
    return { label: label, tex: tex, insert: tex };
  }
  function template(label, tex, before, after) {
    return { label: label, tex: tex, before: before, after: after };
  }
  function op(label, tex) {
    return { label: label, tex: tex, insert: tex + " " };
  }

  var PACKS = {
    text: [
      {
        id: "symbols",
        label: "常用符号",
        keys: [
          "∀", "∃", "∈", "∉", "⊂", "⊆", "∪", "∩", "∅", "ℝ", "ℕ", "ℤ", "ℚ", "ℂ",
          "≤", "≥", "≠", "≈", "→", "⇒", "⇔", "±", "×", "÷", "∞", "√", "∑", "∏", "∫", "∮",
          "π", "∂", "∇", "Δ", "α", "β", "γ", "δ", "ε", "θ", "λ", "μ", "σ", "φ", "ω", "ξ", "η", "τ", "ρ"
        ]
      },
      {
        id: "functions",
        label: "函数",
        keys: [
          pair("sin()", "sin(", ")"), pair("cos()", "cos(", ")"), pair("tan()", "tan(", ")"),
          pair("ln()", "ln(", ")"), pair("log()", "log(", ")"), pair("exp()", "exp(", ")"),
          pair("√()", "√(", ")"), pair("abs()", "abs(", ")"), pair("max()", "max(", ")"),
          pair("min()", "min(", ")"), pair("lim", "lim ", ""), pair("|x|", "|", "|")
        ]
      },
      {
        id: "structure",
        label: "结构",
        keys: [
          "^", "_", pair("( )", "(", ")"), pair("f(x)", "f(", ")"), pair("[ ]", "[", "]"),
          "a/b", "Δx", "dx", "x→a", "x→∞", "ε-δ", "f'(x)", "⇒", "⇔", "…", "∵", "∴"
        ]
      }
    ],
    latex: [
      {
        id: "common",
        label: "常用",
        keys: [
          texKey("π", "\\pi"), texKey("∞", "\\infty"), texKey("±", "\\pm"), texKey("×", "\\times"),
          texKey("÷", "\\div"), texKey("≤", "\\le"), texKey("≥", "\\ge"), texKey("≠", "\\ne"),
          texKey("≈", "\\approx"), texKey("→", "\\to"), texKey("⇒", "\\Rightarrow"), texKey("⇔", "\\Leftrightarrow"),
          texKey("∀", "\\forall"), texKey("∃", "\\exists"), texKey("∈", "\\in"), texKey("∉", "\\notin"),
          texKey("⊂", "\\subset"), texKey("⊆", "\\subseteq"), texKey("∪", "\\cup"), texKey("∩", "\\cap"),
          texKey("∅", "\\varnothing"), texKey("ℝ", "\\mathbb{R}"), texKey("ℕ", "\\mathbb{N}"),
          texKey("ℤ", "\\mathbb{Z}"), texKey("ℚ", "\\mathbb{Q}"), texKey("ℂ", "\\mathbb{C}"),
          texKey("∂", "\\partial"), texKey("∇", "\\nabla"), texKey("Δ", "\\Delta")
        ]
      },
      {
        id: "greek",
        label: "希腊字母",
        keys: [
          texKey("α", "\\alpha"), texKey("β", "\\beta"), texKey("γ", "\\gamma"), texKey("δ", "\\delta"),
          texKey("ε", "\\varepsilon"), texKey("ζ", "\\zeta"), texKey("η", "\\eta"), texKey("θ", "\\theta"),
          texKey("λ", "\\lambda"), texKey("μ", "\\mu"), texKey("ν", "\\nu"), texKey("ξ", "\\xi"),
          texKey("π", "\\pi"), texKey("ρ", "\\rho"), texKey("σ", "\\sigma"), texKey("τ", "\\tau"),
          texKey("φ", "\\varphi"), texKey("χ", "\\chi"), texKey("ψ", "\\psi"), texKey("ω", "\\omega"),
          texKey("Γ", "\\Gamma"), texKey("Δ", "\\Delta"), texKey("Θ", "\\Theta"), texKey("Λ", "\\Lambda"),
          texKey("Ξ", "\\Xi"), texKey("Π", "\\Pi"), texKey("Σ", "\\Sigma"), texKey("Φ", "\\Phi"),
          texKey("Ψ", "\\Psi"), texKey("Ω", "\\Omega")
        ]
      },
      {
        id: "templates",
        label: "模板",
        keys: [
          template("分式", "\\frac{a}{b}", "\\frac{", "}{}"),
          template("根式", "\\sqrt{x}", "\\sqrt{", "}"),
          template("n 次根", "\\sqrt[n]{x}", "\\sqrt[", "]{x}"),
          template("上标", "x^{n}", "x^{", "}"),
          template("下标", "x_{n}", "x_{", "}"),
          { label: "定积分", tex: "\\int_{a}^{b} f(x)\\,dx", insert: "\\int_{a}^{b} f(x)\\,dx" },
          { label: "不定积分", tex: "\\int f(x)\\,dx", insert: "\\int f(x)\\,dx" },
          { label: "求和", tex: "\\sum_{n=1}^{\\infty} a_n", insert: "\\sum_{n=1}^{\\infty} a_n" },
          { label: "连乘", tex: "\\prod_{k=1}^{n} a_k", insert: "\\prod_{k=1}^{n} a_k" },
          { label: "极限", tex: "\\lim_{x \\to a} f(x)", insert: "\\lim_{x \\to a} f(x)" },
          { label: "导数", tex: "\\frac{d}{dx}", insert: "\\frac{d}{dx}" },
          { label: "偏导", tex: "\\frac{\\partial}{\\partial x}", insert: "\\frac{\\partial}{\\partial x}" },
          template("括号", "\\left( x \\right)", "\\left(", "\\right)"),
          template("绝对值", "\\left| x \\right|", "\\left|", "\\right|"),
          template("向量", "\\vec{v}", "\\vec{", "}"),
          template("上横线", "\\overline{A}", "\\overline{", "}"),
          template("组合数", "\\binom{n}{k}", "\\binom{", "}{}"),
          { label: "2×2 矩阵", tex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", insert: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
          { label: "分段函数", tex: "\\begin{cases} x, & x\\ge 0 \\\\ -x, & x<0 \\end{cases}", insert: "\\begin{cases} x, & x\\ge 0 \\\\ -x, & x<0 \\end{cases}" }
        ]
      },
      {
        id: "operators",
        label: "函数与算子",
        keys: [
          op("sin", "\\sin"), op("cos", "\\cos"), op("tan", "\\tan"),
          op("arcsin", "\\arcsin"), op("arccos", "\\arccos"), op("arctan", "\\arctan"),
          op("sinh", "\\sinh"), op("cosh", "\\cosh"), op("tanh", "\\tanh"),
          op("ln", "\\ln"), op("log", "\\log"), op("exp", "\\exp"),
          op("lim", "\\lim"), op("max", "\\max"), op("min", "\\min"), op("sup", "\\sup"), op("inf", "\\inf"),
          { label: "空格", tex: "\\quad", insert: "\\quad " },
          { label: "窄空格", tex: "\\,", insert: "\\, " }
        ]
      }
    ],
    expr: [
      {
        id: "functions",
        label: "函数",
        keys: [
          pair("sin()", "sin(", ")"), pair("cos()", "cos(", ")"), pair("tan()", "tan(", ")"),
          pair("asin()", "asin(", ")"), pair("acos()", "acos(", ")"), pair("atan()", "atan(", ")"),
          pair("sinh()", "sinh(", ")"), pair("cosh()", "cosh(", ")"), pair("tanh()", "tanh(", ")"),
          pair("exp()", "exp(", ")"), pair("log()", "log(", ")"), pair("sqrt()", "sqrt(", ")"),
          pair("abs()", "abs(", ")"), pair("floor()", "floor(", ")"), pair("ceil()", "ceil(", ")"),
          pair("round()", "round(", ")"), pair("sign()", "sign(", ")"), pair("max(,)", "max(", ")"),
          pair("min(,)", "min(", ")")
        ]
      },
      {
        id: "constants",
        label: "常量与运算",
        keys: ["pi", "e", "x", "y", "+", "-", "*", "/", "^", "(", ")", ",", "^2", "^3"]
      },
      {
        id: "templates",
        label: "模板",
        keys: [
          "x^2", "x^3", pair("e^x", "e^(", ")"), pair("1/x", "1/(", ")"), pair("|x|", "abs(", ")"),
          "a*x", "x*y", "1/(1+x^2)", pair("sin(x)", "sin(", ")"), pair("cos(x)", "cos(", ")"),
          pair("sqrt(x)", "sqrt(", ")"), "x*y^2"
        ]
      }
    ]
  };

  /* ---------------- unicode → TeX for preview ---------------- */

  var UNICODE_TO_TEX = {
    "∀": "\\forall ", "∃": "\\exists ", "ε": "\\varepsilon ", "δ": "\\delta ", "ξ": "\\xi ", "η": "\\eta ",
    "θ": "\\theta ", "α": "\\alpha ", "β": "\\beta ", "γ": "\\gamma ", "λ": "\\lambda ", "μ": "\\mu ",
    "ν": "\\nu ", "π": "\\pi ", "ρ": "\\rho ", "σ": "\\sigma ", "τ": "\\tau ", "φ": "\\varphi ",
    "χ": "\\chi ", "ψ": "\\psi ", "ω": "\\omega ", "Γ": "\\Gamma ", "Δ": "\\Delta ", "Θ": "\\Theta ",
    "Λ": "\\Lambda ", "Ξ": "\\Xi ", "Π": "\\Pi ", "Σ": "\\Sigma ", "∑": "\\sum ", "∏": "\\prod ",
    "Φ": "\\Phi ", "Ψ": "\\Psi ", "Ω": "\\Omega ", "∞": "\\infty ", "∫": "\\int ", "∮": "\\oint ",
    "≤": "\\le ", "≥": "\\ge ", "≠": "\\ne ", "≈": "\\approx ", "∈": "\\in ", "∉": "\\notin ",
    "⊂": "\\subset ", "⊆": "\\subseteq ", "∪": "\\cup ", "∩": "\\cap ", "∅": "\\varnothing ",
    "→": "\\to ", "⇒": "\\Rightarrow ", "⇔": "\\Leftrightarrow ", "±": "\\pm ", "×": "\\times ",
    "÷": "\\div ", "·": "\\cdot ", "√": "\\surd ", "∂": "\\partial ", "∇": "\\nabla ",
    "°": "^{\\circ}", "ℝ": "\\mathbb{R} ", "ℕ": "\\mathbb{N} ", "ℤ": "\\mathbb{Z} ",
    "ℚ": "\\mathbb{Q} ", "ℂ": "\\mathbb{C} "
  };

  var CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

  /* ---------------- state ---------------- */

  var state = {
    field: null,
    mode: "text",
    tabId: "symbols",
    open: false,
    panelPos: null,
    sel: null
  };
  var launcher = null;
  var panel = null;
  var previewBody = null;
  var footError = null;
  var previewTimer = 0;

  /* ---------------- field helpers ---------------- */

  function isVisibleField(el) {
    if (!el || !el.isConnected) return false;
    if (el.disabled || el.readOnly) return false;
    var style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    var rect = el.getBoundingClientRect();
    return rect.width >= 36 && rect.height >= 18;
  }

  function isSupportedField(el) {
    if (el instanceof HTMLTextAreaElement) return isVisibleField(el);
    if (el instanceof HTMLInputElement) {
      var type = (el.getAttribute("type") || "text").toLowerCase();
      if (["text", "search"].indexOf(type) === -1) return false;
      if (el.hasAttribute("readonly") || el.hasAttribute("disabled")) return false;
      return isVisibleField(el);
    }
    return false;
  }

  function defaultMode(field) {
    if (field.matches("#surface-expression, .surface-expression, .fw-formula")) return "expr";
    var label = field.getAttribute("aria-label") || "";
    var placeholder = field.getAttribute("placeholder") || "";
    if (label === "向小刻提问" || label === "新笔记" || placeholder.indexOf("写下图像中的观察") === 0) {
      return "latex";
    }
    return "text";
  }

  function tabsFor(mode) {
    return PACKS[mode] || PACKS.text;
  }

  function defaultTab(mode) {
    var tabs = tabsFor(mode);
    return tabs.length ? tabs[0].id : "";
  }

  /* ---------------- DOM helpers ---------------- */

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function preventBlur(e) {
    // Keep the caret inside the text field while interacting with the palette.
    e.preventDefault();
  }

  /* ---------------- value insertion ---------------- */

  function setNativeValue(el, value) {
    var proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) descriptor.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function currentSelection(el) {
    if (typeof el.selectionStart === "number" && typeof el.selectionEnd === "number") {
      return { start: el.selectionStart, end: el.selectionEnd };
    }
    if (state.sel) return state.sel;
    return { start: el.value.length, end: el.value.length };
  }

  function insideMath(text, pos) {
    var before = text.slice(0, pos);
    var doubles = (before.match(/\$\$/g) || []).length;
    if (doubles % 2 === 1) return true;
    var singles = (before.replace(/\$\$/g, "").match(/\$/g) || []).length;
    return singles % 2 === 1;
  }

  function flash(message) {
    if (!footError) return;
    footError.textContent = message || "";
    if (message) {
      window.clearTimeout(footError._timer);
      footError._timer = window.setTimeout(function () { footError.textContent = ""; }, 2600);
    }
  }

  function insertAtCaret(text, caretIn) {
    var el = state.field;
    if (!el || !el.isConnected) return;
    var sel = currentSelection(el);
    var value = el.value;
    var start = clamp(sel.start, 0, value.length);
    var end = clamp(sel.end, 0, value.length);
    var next = value.slice(0, start) + text + value.slice(end);
    if (el.maxLength > 0 && next.length > el.maxLength) {
      flash("已达到该输入框的字数上限");
      return;
    }
    setNativeValue(el, next);
    var pos = start + clamp(caretIn, 0, text.length);
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
    try { el.setSelectionRange(pos, pos); } catch (e3) { /* ignore */ }
    state.sel = { start: pos, end: pos };
    window.requestAnimationFrame(function () {
      if (document.activeElement === el && el.isConnected) {
        try { el.setSelectionRange(pos, pos); } catch (e4) { /* ignore */ }
      }
    });
    schedulePreview();
  }

  function insertKey(def, mode) {
    if (!state.field) return;
    var before = def.insert !== undefined ? def.insert : (def.before || "");
    var after = def.insert !== undefined ? "" : (def.after || "");
    var wrap = false;
    if (mode === "latex" && (def.tex || def.insert)) {
      var sel = currentSelection(state.field);
      wrap = !insideMath(state.field.value, sel.start);
    }
    var body = before + after;
    var text = wrap ? "$" + body + "$" : body;
    var caretIn = (wrap ? 1 : 0) + before.length;
    insertAtCaret(text, caretIn);
  }

  /* ---------------- preview ---------------- */

  function lastLine(text) {
    var lines = text.split(/\r?\n/);
    for (var i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].trim()) return lines[i];
    }
    return "";
  }

  function lastMathSegment(text) {
    var re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    var match;
    var last = "";
    while ((match = re.exec(text))) {
      last = match[1] != null ? match[1] : match[2];
    }
    return last;
  }

  function normalizeMath(raw) {
    var s = raw.replace(/\s+/g, " ").trim();
    if (!s) return "";
    s = s.replace(/(^|[^\\A-Za-z])sqrt\s*\(([^()]*)\)/g, "$1\\sqrt{$2}");
    s = s.replace(/(^|[^\\A-Za-z])abs\s*\(([^()]*)\)/g, "$1\\left|$2\\right|");
    s = s.replace(/(^|[^\\A-Za-z])(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|exp|ln|log|lim|max|min|sup|inf)\s*\(/g, "$1\\$2(");
    s = s.replace(/(^|[^\w\\])pi(?![A-Za-z])/g, "$1\\pi ");
    s = s.replace(/<=/g, "\\le ").replace(/>=/g, "\\ge ").replace(/!=/g, "\\ne ")
      .replace(/->/g, "\\to ").replace(/=>/g, "\\Rightarrow ");
    var chars = Array.from(s);
    for (var i = 0; i < chars.length; i += 1) {
      if (UNICODE_TO_TEX[chars[i]]) chars[i] = UNICODE_TO_TEX[chars[i]];
    }
    s = chars.join("").replace(/\*/g, "\\cdot ");
    return s;
  }

  function setPreview(tex, placeholder) {
    if (!previewBody) return;
    if (!tex) {
      previewBody.innerHTML = "";
      var span = document.createElement("span");
      span.className = "ax-f-placeholder";
      span.textContent = placeholder || "输入或点击上方符号后，这里会实时预览。";
      previewBody.appendChild(span);
      return;
    }
    if (!katexReady()) {
      previewBody.textContent = tex;
      return;
    }
    try {
      previewBody.innerHTML = window.katex.renderToString(tex, {
        throwOnError: false,
        strict: "ignore",
        displayMode: false,
        trust: false
      });
    } catch (e) {
      previewBody.textContent = tex;
    }
  }

  function refreshPreview() {
    if (!state.field || !state.open) return;
    var value = state.field.value || "";
    var mode = state.mode;
    var tex = "";
    var placeholder = "输入或点击上方符号后，这里会实时预览。";
    if (mode === "latex") {
      var segment = lastMathSegment(value);
      if (segment) {
        tex = segment.trim();
      } else {
        var line = lastLine(value);
        if (line && !CJK_RE.test(line) && /[\\^_=<>+\-*/]/.test(line)) tex = normalizeMath(line);
        else placeholder = "在笔记或对话里，用 $...$ 包起来的公式会显示在这里。";
      }
    } else {
      var code = lastLine(value);
      if (!code) {
        placeholder = mode === "expr"
          ? "先输入或点选上面的函数与常量，这里会预览表达式。"
          : "先写下最后一行公式或点选符号，这里会实时预览。";
      } else if (CJK_RE.test(code)) {
        placeholder = mode === "expr"
          ? "表达式只支持数学符号（不要包含中文）。"
          : "最后一行包含中文，暂不渲染公式预览；纯公式行会自动预览。";
      } else {
        tex = normalizeMath(code);
      }
    }
    if (tex && tex.length > 320) tex = tex.slice(0, 320);
    setPreview(tex, placeholder);
  }

  function schedulePreview() {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(refreshPreview, 90);
  }

  /* ---------------- launcher ---------------- */

  function ensureLauncher() {
    if (launcher) return launcher;
    launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "ax-f-launcher";
    launcher.title = "公式输入助手";
    launcher.setAttribute("aria-label", "打开公式输入助手");
    launcher.textContent = "Σ";
    launcher.hidden = true;
    launcher.addEventListener("mousedown", preventBlur);
    launcher.addEventListener("click", function () {
      if (state.open) closePanel();
      else openPanel();
    });
    document.body.appendChild(launcher);
    return launcher;
  }

  function placeLauncher() {
    var field = state.field;
    if (!field || !launcher) return;
    var rect = field.getBoundingClientRect();
    if (rect.width < 30 || rect.height < 12) {
      launcher.hidden = true;
      return;
    }
    var size = 32;
    var gap = 6;
    var left = rect.right + gap;
    var top;
    if (left + size > window.innerWidth - 6) {
      // No room beside the field (e.g. the companion panel on the right):
      // tuck the launcher into the field's own bottom-right corner instead.
      left = Math.max(6, rect.right - size - 6);
      top = field instanceof HTMLTextAreaElement
        ? Math.max(rect.top + 4, rect.bottom - size - 6)
        : rect.top + (rect.height - size) / 2;
    } else if (field instanceof HTMLTextAreaElement) {
      top = Math.min(rect.bottom - size - 6, rect.top + rect.height - size);
    } else {
      top = rect.top + (rect.height - size) / 2;
    }
    top = clamp(top, 6, window.innerHeight - size - 6);
    launcher.style.left = Math.round(Math.max(6, left)) + "px";
    launcher.style.top = Math.round(top) + "px";
    launcher.hidden = false;
  }

  function hideLauncher() {
    if (launcher) launcher.hidden = true;
  }

  /* ---------------- panel ---------------- */

  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.className = "ax-f-panel";
    panel.id = "ax-f-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "公式输入助手");

    var head = document.createElement("header");
    head.className = "ax-f-head";
    var title = document.createElement("span");
    title.className = "ax-f-title";
    var mark = document.createElement("b");
    mark.textContent = "Σ";
    title.appendChild(mark);
    title.appendChild(document.createTextNode("公式输入助手"));

    var modes = document.createElement("div");
    modes.className = "ax-f-modes";
    modes.setAttribute("role", "tablist");
    [["text", "文本"], ["latex", "LaTeX"], ["expr", "表达式"]].forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-mode", item[0]);
      btn.textContent = item[1];
      modes.appendChild(btn);
    });

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ax-f-close";
    closeBtn.setAttribute("aria-label", "关闭公式助手");
    closeBtn.textContent = "×";

    head.appendChild(title);
    head.appendChild(modes);
    head.appendChild(closeBtn);

    var tabs = document.createElement("nav");
    tabs.className = "ax-f-tabs";
    tabs.setAttribute("aria-label", "符号分类");

    var keys = document.createElement("div");
    keys.className = "ax-f-keys";
    keys.setAttribute("role", "group");
    keys.setAttribute("aria-label", "数学符号面板");

    var preview = document.createElement("div");
    preview.className = "ax-f-preview";
    var previewLabel = document.createElement("small");
    previewLabel.textContent = "预览";
    previewBody = document.createElement("span");
    previewBody.className = "ax-f-preview-body";
    preview.appendChild(previewLabel);
    preview.appendChild(previewBody);

    var foot = document.createElement("footer");
    foot.className = "ax-f-foot";
    var tip = document.createElement("span");
    tip.textContent = "点击符号插入到光标处 · 拖动标题栏可移动 · Esc 关闭";
    footError = document.createElement("span");
    footError.className = "ax-f-error";
    foot.appendChild(tip);
    foot.appendChild(footError);

    panel.appendChild(head);
    panel.appendChild(tabs);
    panel.appendChild(keys);
    panel.appendChild(preview);
    panel.appendChild(foot);

    // Buttons inside the panel must not steal focus (keeps selection in field).
    panel.addEventListener("mousedown", function (e) {
      var target = e.target;
      if (target && target.closest && target.closest("button")) e.preventDefault();
    });

    modes.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button[data-mode]") : null;
      if (!btn) return;
      setMode(btn.getAttribute("data-mode"));
    });

    tabs.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button[data-tab]") : null;
      if (!btn) return;
      state.tabId = btn.getAttribute("data-tab");
      renderPanel();
    });

    closeBtn.addEventListener("click", closePanel);

    installDrag(head);

    document.body.appendChild(panel);
    return panel;
  }

  function installDrag(handle) {
    handle.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var target = e.target;
      if (target && target.closest && target.closest("button")) return;
      if (window.matchMedia("(max-width: 720px)").matches) return;
      var rect = panel.getBoundingClientRect();
      var startX = e.clientX;
      var startY = e.clientY;
      var originLeft = rect.left;
      var originTop = rect.top;
      var width = rect.width;
      var height = rect.height;
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      function onMove(ev) {
        var left = clamp(originLeft + ev.clientX - startX, 6, Math.max(6, window.innerWidth - width - 6));
        var top = clamp(originTop + ev.clientY - startY, 6, Math.max(6, window.innerHeight - height - 6));
        state.panelPos = { left: left, top: top };
        applyPanelPos();
      }
      function onUp() {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
      }
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
      e.preventDefault();
    });
  }

  function applyPanelPos() {
    if (!panel || !state.panelPos) return;
    var rect = panel.getBoundingClientRect();
    var left = clamp(state.panelPos.left, 6, Math.max(6, window.innerWidth - rect.width - 6));
    var top = clamp(state.panelPos.top, 6, Math.max(6, window.innerHeight - rect.height - 6));
    panel.style.left = Math.round(left) + "px";
    panel.style.top = Math.round(top) + "px";
  }

  function positionPanel() {
    if (!panel || !state.field) return;
    if (state.panelPos) {
      applyPanelPos();
      return;
    }
    var rect = state.field.getBoundingClientRect();
    var panelRect = panel.getBoundingClientRect();
    var width = panelRect.width || 460;
    var height = panelRect.height || 340;
    var gap = 12;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var left;
    var top;
    var spaceAbove = rect.top - gap - 8;
    var spaceBelow = vh - rect.bottom - gap - 8;

    if (spaceAbove >= height) {
      // Preferred: float above the field, right edges aligned.
      left = clamp(rect.right - width, 8, Math.max(8, vw - width - 8));
      top = rect.top - height - gap;
    } else if (spaceBelow >= height) {
      left = clamp(rect.right - width, 8, Math.max(8, vw - width - 8));
      top = rect.bottom + gap;
    } else if (rect.right + gap + width <= vw - 8) {
      // Side placement keeps the field fully visible on tall textareas.
      left = rect.right + gap;
      top = clamp(rect.top, 8, Math.max(8, vh - height - 8));
    } else if (rect.left - gap - width >= 8) {
      left = rect.left - gap - width;
      top = clamp(rect.top, 8, Math.max(8, vh - height - 8));
    } else if (spaceAbove >= spaceBelow) {
      left = clamp(rect.right - width, 8, Math.max(8, vw - width - 8));
      top = 8;
    } else {
      left = clamp(rect.right - width, 8, Math.max(8, vw - width - 8));
      top = Math.max(8, vh - height - 8);
    }
    panel.style.left = Math.round(left) + "px";
    panel.style.top = Math.round(top) + "px";
  }

  function renderKeys() {
    var keysBox = panel.querySelector(".ax-f-keys");
    var packs = tabsFor(state.mode);
    var pack = null;
    for (var i = 0; i < packs.length; i += 1) {
      if (packs[i].id === state.tabId) pack = packs[i];
    }
    if (!pack) {
      pack = packs[0];
      state.tabId = pack ? pack.id : "";
    }
    keysBox.innerHTML = "";
    if (!pack) return;
    pack.keys.forEach(function (raw) {
      var def = typeof raw === "string" ? { label: raw, insert: raw } : raw;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ax-f-key";
      btn.title = def.label;
      btn.setAttribute("aria-label", "插入 " + def.label);
      var rendered = false;
      if (state.mode === "latex" && def.tex && katexReady()) {
        try {
          btn.innerHTML = window.katex.renderToString(def.tex, {
            throwOnError: false,
            strict: "ignore",
            displayMode: false
          });
          rendered = true;
        } catch (e) { rendered = false; }
      }
      if (!rendered) {
        btn.textContent = def.label;
        btn.classList.add("is-text");
      }
      btn.addEventListener("mousedown", preventBlur);
      btn.addEventListener("click", function () { insertKey(def, state.mode); });
      keysBox.appendChild(btn);
    });
  }

  function renderPanel() {
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll(".ax-f-modes button"), function (btn) {
      btn.className = btn.getAttribute("data-mode") === state.mode ? "is-active" : "";
    });
    var tabs = panel.querySelector(".ax-f-tabs");
    tabs.innerHTML = "";
    tabsFor(state.mode).forEach(function (pack) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ax-f-tab" + (pack.id === state.tabId ? " is-active" : "");
      btn.setAttribute("data-tab", pack.id);
      btn.textContent = pack.label;
      btn.addEventListener("mousedown", preventBlur);
      tabs.appendChild(btn);
    });
    renderKeys();
    refreshPreview();
    window.requestAnimationFrame(function () {
      if (panel && state.open) {
        if (state.panelPos) applyPanelPos();
        else positionPanel();
      }
    });
  }

  function setMode(mode) {
    if (!PACKS[mode]) return;
    state.mode = mode;
    state.tabId = defaultTab(mode);
    renderPanel();
  }

  function openPanel() {
    ensurePanel();
    ensureLauncher();
    state.open = true;
    state.panelPos = null;
    panel.hidden = false;
    launcher.classList.add("is-open");
    renderPanel();
    positionPanel();
  }

  function closePanel() {
    state.open = false;
    if (panel) panel.hidden = true;
    if (launcher) launcher.classList.remove("is-open");
  }

  /* ---------------- field events ---------------- */

  function attachField(el) {
    if (el.__axFormulaBound) return;
    el.__axFormulaBound = true;
    function onEdit() {
      if (!state.open) return;
      schedulePreview();
    }
    el.addEventListener("input", function () {
      state.sel = currentSelection(el);
      onEdit();
    });
    el.addEventListener("keyup", function () {
      state.sel = currentSelection(el);
      onEdit();
    });
    el.addEventListener("click", function () {
      state.sel = currentSelection(el);
      onEdit();
    });
  }

  document.addEventListener("focusin", function (e) {
    var target = e.target;
    if (!isSupportedField(target)) return;
    ensureLauncher();
    if (state.field !== target) {
      state.field = target;
      state.sel = currentSelection(target);
      state.panelPos = null;
      state.mode = defaultMode(target);
      state.tabId = defaultTab(state.mode);
      attachField(target);
      if (state.open) renderPanel();
    }
    placeLauncher();
  });

  document.addEventListener("focusout", function (e) {
    if (e.target !== state.field) return;
    window.setTimeout(function () {
      if (state.open) return;
      var active = document.activeElement;
      if (active === launcher || (panel && panel.contains(active))) return;
      hideLauncher();
    }, 0);
  });

  document.addEventListener("mousedown", function (e) {
    if (!state.open) return;
    var target = e.target;
    if (panel && panel.contains(target)) return;
    if (launcher && (target === launcher || launcher.contains(target))) return;
    if (state.field && (target === state.field || state.field.contains(target))) return;
    closePanel();
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && state.open) closePanel();
  });

  function repositionAll() {
    if (!state.field) return;
    if (!isSupportedField(state.field)) {
      hideLauncher();
      if (state.open) closePanel();
      return;
    }
    if (launcher && !launcher.hidden) placeLauncher();
    if (state.open && panel && !panel.hidden) {
      if (state.panelPos) applyPanelPos();
      else positionPanel();
    }
  }
  window.addEventListener("scroll", repositionAll, true);
  window.addEventListener("resize", repositionAll);
})();
