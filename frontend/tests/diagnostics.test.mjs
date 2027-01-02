import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: 'export * from "./journal"; export * from "./network";',
    resolveDir: process.cwd() + "/src/modules/diagnostics",
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { createJournal, journal, observeRequest, diagnosticFetch, safeEndpoint, describeError } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

function storage(initial = null) {
  return {
    value: initial,
    setItem(_, value) {
      this.value = value;
    },
    getItem() {
      return this.value;
    },
    removeItem() {
      this.value = null;
    },
  };
}

test("only known endpoint templates survive, without query parameters or identifiers", () => {
  assert.equal(safeEndpoint("https://PRIVATE:secret@host/api/v1/search?q=PRIVATE"), "/api/v1/search");
  assert.equal(
    safeEndpoint("/api/v1/local/textbooks/PRIVATE/file?probe=1#page=12"),
    "/api/v1/local/textbooks/:id/file",
  );
  assert.equal(
    safeEndpoint("/api/v1/local/cards/PRIVATE/exercises"),
    "/api/v1/local/cards/:id/exercises",
  );
  assert.equal(safeEndpoint("/api/v1/notes/PRIVATE"), "/api/v1/notes/:id");
  assert.equal(safeEndpoint("/api/v1/auth/PRIVATE"), "other");
  assert.equal(safeEndpoint("data:text/plain,PRIVATE"), "other");
});

test("limit, interrupted requests, invalid storage and clearing while a request is in flight", () => {
  const store = storage("not valid JSON");
  const first = createJournal(store);
  for (let i = 0; i < 210; i++) first.record("page.view");
  first.begin("http", { method: "POST" });
  const restored = createJournal(store);
  assert.equal(restored.getSnapshot().length, 200);
  assert.equal(restored.getSnapshot().at(-1).outcome, "interrupted");
  const finish = restored.begin("http");
  restored.clear();
  finish("ok");
  assert.equal(restored.getSnapshot().length, 0);
  assert.equal(createJournal(store).getSnapshot().length, 0);
});

test("storage failure never prevents recording and journal restore rejects untrusted fields", () => {
  const denied = () => {
    throw new Error("Denied");
  };
  const memory = createJournal({ getItem: denied, setItem: denied, removeItem: denied });
  memory.record("page.view");
  assert.equal(memory.getSnapshot().length, 1);
  memory.clear();
  const stored = storage(
    JSON.stringify([
      {
        at: new Date().toISOString(),
        action: "http",
        page: "dashboard",
        outcome: "error",
        message: "PRIVATE",
        endpoint: "/api/PRIVATE",
        requestId: "PRIVATE",
        errorCode: "PRIVATE",
        serverFault: "C:/PRIVATE.py:23",
        payload: { password: "PRIVATE" },
      },
    ]),
  );
  const restored = createJournal(stored);
  assert.doesNotMatch(JSON.stringify(restored.getSnapshot()), /PRIVATE/);
});

test("record HTTP metadata without consuming the original response or exposing private fields", async (t) => {
  const requestId = "a".repeat(32);
  const data = { error: { code: "upstream_error", message: "PRIVATE" } };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(data, {
      status: 502,
      headers: {
        "x-request-id": requestId,
        "server-timing": "axiom;dur=34.7",
        "x-axiom-fault": "app.modules.local_practice:162",
        "set-cookie": "PRIVATE",
      },
    }),
  );
  journal.clear();
  const result = await observeRequest(
    "/api/v1/local/attempts?PRIVATE",
    {
      method: "POST",
      headers: { Authorization: "Bearer PRIVATE" },
      body: "PRIVATE",
    },
    (response) => response.json(),
  );
  assert.deepEqual(result.data, data);
  const event = journal.getSnapshot()[0];
  assert.equal(event.outcome, "error");
  assert.equal(event.requestId, requestId);
  assert.equal(event.status, 502);
  assert.equal(event.serverMs, 34.7);
  assert.equal(event.serverFault, "app.modules.local_practice:162");
  assert.equal(event.errorCode, "upstream_error");
  assert.doesNotMatch(JSON.stringify(event), /PRIVATE/);
  assert.deepEqual(await (await diagnosticFetch("/api/ai/plot")).json(), data);
});

test("abort, timeout, and malformed responses are distinct and preserve the original error", async (t) => {
  journal.clear();
  const abort = new DOMException("PRIVATE", "AbortError");
  const timeout = new DOMException("PRIVATE", "TimeoutError");
  const failures = [abort, timeout];
  t.mock.method(globalThis, "fetch", async () => {
    if (failures.length) throw failures.shift();
    return new Response("PRIVATE");
  });
  await assert.rejects(diagnosticFetch("/api/ai/plot"), (error) => error === abort);
  await assert.rejects(diagnosticFetch("/api/ai/plot"), (error) => error === timeout);
  await assert.rejects(
    observeRequest("/api/ai/plot", {}, (response) => response.json()),
    SyntaxError,
  );
  assert.deepEqual(
    journal.getSnapshot().map(({ outcome, errorType }) => [outcome, errorType]),
    [
      ["cancelled", "AbortError"],
      ["error", "TimeoutError"],
      ["error", "SyntaxError"],
    ],
  );
  assert.doesNotMatch(JSON.stringify(journal.getSnapshot()), /PRIVATE/);
  const error = new Error("PRIVATE");
  error.name = "PRIVATE";
  error.stack = "PRIVATE at https://PRIVATE/assets/index-b1KbK22a.js:14:723";
  assert.deepEqual(describeError(error), { errorType: "Error", frame: "b1KbK22a:14:723" });
  const hostile = {
    get name() {
      throw new Error("PRIVATE");
    },
  };
  assert.doesNotThrow(() => describeError(hostile));
});
