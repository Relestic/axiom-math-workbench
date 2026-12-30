/* Axiom enhancement boot (runs synchronously in <head>, before the app bundle).
 *
 * Local accounts share one browser localStorage, so every account gets its own
 * sandbox: the unprefixed `axiom-*` keys the app reads/writes always belong to
 * the currently active profile, and the rest are parked under `axiom-acct-store`.
 * That keeps notes, drafts, scenes and bookmarks separate per account without
 * touching any of the app's storage code (and keeps archive export compatible).
 */
(function () {
  "use strict";
  var STORE_KEY = "axiom-acct-store";
  var ACCOUNT_KEY = "axiom-account";
  var SESSION_KEY = "axiom-api-session";
  var GLOBAL_KEYS = {
    "axiom-account": 1,
    "axiom-acct-store": 1,
    "axiom-api-session": 1,
    "axiom-account-skip": 1,
    "axiom-theme": 1
  };

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* storage full or disabled */ }
  }

  function isSandboxKey(key) {
    return typeof key === "string" && key.indexOf("axiom-") === 0 && !GLOBAL_KEYS[key];
  }

  function snapshot() {
    var snap = {};
    try {
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (isSandboxKey(key)) snap[key] = localStorage.getItem(key);
      }
    } catch (e) { /* ignore */ }
    return snap;
  }

  function clearSandbox() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (isSandboxKey(key)) keys.push(key);
      }
      keys.forEach(function (key) { localStorage.removeItem(key); });
    } catch (e) { /* ignore */ }
  }

  function restore(snap) {
    if (!snap || typeof snap !== "object") return;
    Object.keys(snap).forEach(function (key) {
      try {
        if (typeof snap[key] === "string") localStorage.setItem(key, snap[key]);
      } catch (e) { /* ignore */ }
    });
  }

  var serverSession = null;
  try { serverSession = localStorage.getItem(SESSION_KEY); } catch (e) { /* ignore */ }
  var serverMode = !!serverSession;
  var account = serverMode ? null : readJSON(ACCOUNT_KEY);
  if (account && (typeof account.id !== "string" || !account.id)) account = null;

  var activeId = account ? "acct:" + account.id : "guest";
  var store = readJSON(STORE_KEY);
  if (!store || typeof store !== "object" || !store.owner || typeof store.data !== "object" || !store.data) {
    store = { owner: "guest", data: {} };
  }
  if (store.owner !== activeId) {
    store.data[store.owner] = snapshot();
    clearSandbox();
    restore(store.data[activeId]);
    store.owner = activeId;
    writeJSON(STORE_KEY, store);
  }

  if (account && account.display_name) {
    try { localStorage.setItem("axiom-name", account.display_name); } catch (e) { /* ignore */ }
  }

  // Signed-in local accounts get a blank personal workspace: the built-in
  // 数学分析 sample course belongs to the guest space only, so the app bundle
  // checks this flag to skip its bundled demo units / exercises / graph.
  window.__AXIOM_BLANK__ = !!account;

  // Shown as the only "card" until the account uploads its first textbook, so
  // the study desk has a valid unit to render instead of an empty list.
  if (account) {
    window.__AXIOM_WELCOME__ = {
      id: "axiom-welcome",
      title: "开始使用你的独立空间",
      short: "开始使用",
      chapter: "我的工作区",
      definition: "这是一个只属于当前账号的空白学习空间。到左侧「书架与笔记」上传你自己的 PDF 教材，系统会按页生成知识卡片；卡片、练习、笔记、作答和进度都只保存在这个账号下。",
      formula: "",
      conditions: [
        "在「书架与笔记」上传 PDF 教材，或把文件拖到页面中",
        "生成的卡片会出现在这里，可以逐张学习、做练习、记笔记",
        "默认空间里的示例课程不会出现在这个账号中"
      ],
      proof: [],
      proofSteps: [],
      proofStatus: null,
      example: "",
      exercise: "",
      solution: [],
      hint: "",
      tools: [],
      source: "",
      prerequisites: []
    };
  }

  window.__AXIOM_ENHANCE__ = {
    account: account,
    serverMode: serverMode,
    activeOwner: activeId,
    readJSON: readJSON,
    writeJSON: writeJSON
  };
})();
