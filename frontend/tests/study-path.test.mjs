import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const source = async (entryPoint) => {
  const { outputFiles } = await build({
    entryPoints: [entryPoint],
    platform: "node",
    format: "esm",
    write: false,
    bundle: true,
    define: { "import.meta.env.VITE_API_BASE": JSON.stringify("__SAME_ORIGIN__") },
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
};

const service = await source("src/modules/teaching/localTextbooks.ts");

function book(id, total = 2) {
  return {
    id,
    title: id,
    page_count: total,
    pages: Array.from({ length: total }, (_, i) => ({ page: i + 1, char_count: 50, needs_ocr: false })),
  };
}
const a = book("a");
const b = book("b");
const unit = { id: "card-b", textbookSource: { textbookId: "b", pageStart: 1, pageEnd: 1 } };
const graph = { ...unit, visual: { board: "diagram" } };
const ex = { id: "q", topicId: "card-b" };
const attempt = { id: "r", exerciseId: "q", feedback: { correct: false, score: 0 }, answer: "draft" };
const start = { books: [], units: [], exercises: [], attempts: [] };

test("each step follows the selected textbook and question, never the sample lecture or another book", async () => {
  const { studyPath } = await source("src/modules/guidance/studyPath.ts");
  assert.equal(studyPath(start).next, "upload");
  assert.equal(studyPath({ ...start, books: [a], units: [graph] }).next, "analyze");
  assert.equal(studyPath({ ...start, books: [a, b], units: [unit] }).next, "visual");
  const illustrated = { ...start, books: [a, b], units: [graph] };
  assert.equal(studyPath(illustrated).next, "practice");
  const practiced = { ...illustrated, exercises: [ex, { ...ex, id: "different" }] };
  assert.equal(studyPath(practiced).next, "grade");
  assert.equal(
    studyPath({ ...practiced, attempts: [{ ...attempt, feedback: undefined }] }).complete,
    false,
  );
  const pending = { ...attempt, feedback: { status: "needs_review", summary: "待人工核对", score: null } };
  assert.equal(studyPath({ ...practiced, attempts: [pending] }).complete, false);
  assert.equal(
    studyPath({ ...practiced, attempts: [{ ...pending, selfRating: "understood" }] }).complete,
    true,
  );
  assert.equal(
    studyPath({ ...practiced, attempts: [{ ...pending, aiReview: { summary: "已审阅" } }] }).complete,
    true,
  );
  assert.equal(studyPath({ ...practiced, attempts: [attempt] }).complete, true);
  assert.equal(studyPath({ ...practiced, attempts: [attempt], draft: "a correction" }).complete, false);
  assert.equal(studyPath({ ...practiced, attempts: [attempt], draft: "  draft\n" }).complete, true);
  assert.equal(studyPath({ ...practiced, attempts: [attempt], draft: "" }).complete, false);
  assert.equal(
    studyPath({ ...practiced, attempts: [attempt], selectedExerciseId: "different" }).complete,
    false,
  );
  assert.equal(studyPath({ ...practiced, preferredBookId: "a", selectedCardId: "card-b" }).next, "analyze");
  assert.equal(studyPath({ ...practiced, preferredBookId: "gone", selectedCardId: "card-b" }).book.id, "b");
  assert.equal(studyPath({ ...illustrated, units: [unit], editedBoard: "explore" }).next, "practice");
});

test("only the latest matching submission restores feedback, even after a reload", async () => {
  const { currentSubmission } = await source("src/modules/practice/submission.ts");
  const attempts = [{ ...attempt, exerciseId: "other" }, attempt, { ...attempt, answer: "previous" }];
  assert.equal(currentSubmission(attempts, "q", null), attempt);
  assert.equal(currentSubmission(attempts, "q", " draft "), attempt);
  assert.equal(currentSubmission(attempts, "q", "previous"), undefined);
  assert.equal(currentSubmission(attempts, "q", ""), undefined);
  assert.equal(currentSubmission(attempts, "unknown", "draft"), undefined);
});

test("a local reading pass skips scan pages without starting OCR or AI", async (t) => {
  const material = book("math", 3);
  material.pages[1] = { page: 2, char_count: 0, needs_ocr: true };
  const skipped = [],
    added = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith("extract-cards") && body.mode === "local") {
      return Response.json({ cards: [{ id: "new", title: "导数" }], skipped_pages: [2] });
    }
    return Response.json({ error: { message: "不能调用 AI 或 OCR" } }, { status: 422 });
  });
  const count = await service.buildTextbook(material, 1, 3, {
    mode: "local",
    stopped: () => false,
    progress: () => {},
    refresh: async () => {},
    renderPages: async () => assert.fail("offline analysis must not open the OCR renderer"),
    cardsAdded: (id) => added.push(id),
    skippedPages: (pages) => skipped.push(...pages),
  });
  assert.equal(count, 1);
  assert.deepEqual(added, ["new"]);
  assert.deepEqual(skipped, [2]);
});

test("after a failed batch, resume at the first unfinished page, including after a refresh error", async (t) => {
  const material = book("math", 20);
  let next = 1,
    failed = false;
  const saved = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { page_start } = JSON.parse(init.body);
    if (page_start === 11 && !failed) {
      failed = true;
      return Response.json({ error: { message: "通讯超时" } }, { status: 503 });
    }
    return Response.json({ cards: [{ id: String(page_start), title: "Card" }] });
  });
  const options = {
    stopped: () => false,
    progress: () => {},
    cardsAdded: (id) => saved.push(id),
    renderPages: assert.fail,
    refresh: async () => {},
    checkpoint: (page) => {
      next = page;
    },
  };
  await assert.rejects(service.buildTextbook(material, next, 20, options), /通讯超时/);
  assert.equal(next, 11);
  await assert.rejects(
    service.buildTextbook(material, next, 20, {
      ...options,
      refresh: async () => {
        throw new Error("refresh unavailable");
      },
    }),
    /refresh unavailable/,
  );
  assert.equal(next, 21);
  assert.deepEqual(saved, ["1", "11"]);
});

test("cancelling a visual preview must never persist the late reply", async (t) => {
  const abort = new AbortController();
  const persisted = [];
  const preview = {
    board: "diagram",
    diagramScene: {
      version: 1,
      title: "test",
      caption: "",
      viewBox: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 },
      nodes: [{ kind: "point", id: "p", x: 1, y: 2 }],
    },
  };
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "PUT") persisted.push(JSON.parse(init.body));
    abort.abort();
    return Response.json({ preview: true, visual: preview });
  });
  assert.equal(typeof service.createVisual, "function");
  await assert.rejects(service.createVisual("lesson", "ai", abort.signal), { name: "AbortError" });
  assert.deepEqual(persisted, []);
});

test("an invalid visual never replaces a previous drawing", async (t) => {
  const persisted = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "PUT") persisted.push(JSON.parse(init.body));
    return Response.json({ preview: true, visual: { board: "explore", functionScene: { curves: [] } } });
  });
  await assert.rejects(
    async () => service.createVisual("lesson", "ai", new AbortController().signal),
    /配图|图像/,
  );
  assert.deepEqual(persisted, []);
});

test("partial uploads keep successful books, the original failed File, and a useful message", async (t) => {
  const good = new File(["pdf"], "derivative.pdf");
  const bad = new File(["not pdf"], "damaged.pdf");
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.body.get("file").name === good.name) return Response.json(a);
    return Response.json({ error: { message: "无法读取 PDF 结构" } }, { status: 422 });
  });
  const result = await service.uploadBooks([good, bad], new AbortController().signal);
  assert.deepEqual(result.books, [a]);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].file, bad);
  assert.match(result.failures[0].message, /无法读取 PDF 结构/);
});
