import type { LocalBook } from "../../domain/types";
import type { ExerciseDto } from "../../domain/dto";
import { apiFetch } from "../../lib/api";
import { cardVisualSchema, type CardVisual } from "../visualization/cardVisual";
import { operationMessage, withDeadline } from "../../lib/operation";
import { describeError, journal } from "../diagnostics/journal";
import type { OCRPageImage } from "./pdfPageRenderer";

const libraryPath = "/api/v1/local/textbooks";
const local = { auth: false };
const bookPath = (id: string) => `${libraryPath}/${encodeURIComponent(id)}`;

export function uploadTextbook(file: File, signal?: AbortSignal) {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<LocalBook>(
    libraryPath,
    { method: "POST", body, signal: withDeadline(signal, 120_000) },
    local,
  );
}

export type UploadFailure = { file: File; message: string };

function fileIssue(file: File) {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf")
    return ["InvalidFileType", "请选择 PDF 文件。"] as const;
  if (file.size === 0) return ["EmptyFile", "文件为空，请重新导出 PDF。"] as const;
  if (file.size > 50 * 1024 * 1024) return ["FileTooLarge", "文件超过 50 MB，请分卷或压缩后重新选择。"] as const;
}

export async function uploadBooks(files: File[], signal: AbortSignal, progress?: (index: number) => void) {
  const books: LocalBook[] = [];
  const failures: UploadFailure[] = [];
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    progress?.(index);
    const issue = fileIssue(file);
    if (issue) {
      journal.record("book.upload", "error", { errorType: issue[0] });
      failures.push({ file, message: issue[1] });
      continue;
    }
    const finish = journal.begin("book.upload");
    try {
      const book = await uploadTextbook(file, signal);
      if (!book?.id || !book.page_count) {
        finish("error", { errorType: "InvalidResponse" });
        failures.push({ file, message: "没有收到有效的教材信息，请重试。" });
        continue;
      }
      books.push(book);
      finish("ok");
    } catch (cause) {
      finish(signal.aborted ? "cancelled" : "error", describeError(cause));
      signal.throwIfAborted();
      failures.push({ file, message: operationMessage(cause) });
    }
  }
  return { books, failures };
}
export function renameTextbook(id: string, title: string) {
  return apiFetch<LocalBook>(
    bookPath(id),
    { method: "PATCH", signal: AbortSignal.timeout(20_000), body: JSON.stringify({ title }) },
    local,
  );
}
export function deleteTextbook(id: string) {
  return apiFetch(bookPath(id), { method: "DELETE", signal: AbortSignal.timeout(20_000) }, local);
}
export type GenerationMode = "ai" | "local";
type Extraction = { cards: { id: string; title: string }[]; skipped_pages?: number[] };

export function extractCards(
  id: string,
  start: number,
  end: number,
  mode: GenerationMode = "ai",
  requestId?: string,
) {
  return apiFetch<Extraction>(
    `${bookPath(id)}/extract-cards`,
    {
      method: "POST",
      signal: AbortSignal.timeout(180_000),
      headers:
        mode === "ai" && requestId ? { "Idempotency-Key": `${requestId}:${start}-${end}` } : undefined,
      body: JSON.stringify({ page_start: start, page_end: end, mode: mode === "ai" ? undefined : mode }),
    },
    local,
  );
}

export function addManualCard(id: string, page: number, text: string) {
  return apiFetch<Extraction>(
    `${bookPath(id)}/extract-cards`,
    {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ page_start: page, page_end: page, mode: "manual", text }),
    },
    local,
  );
}
export function cacheOCRPages(id: string, pages: OCRPageImage[]) {
  return apiFetch<LocalBook>(
    `${bookPath(id)}/ocr-pages`,
    {
      method: "POST",
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({ pages }),
    },
    local,
  );
}
// The individual desk buttons and the enrichment bar can request the same step.
function cardGenerator<T>(part: string) {
  const pending = new Map<string, Promise<T>>();
  return (id: string, body?: string, signal?: AbortSignal) => {
    const key = JSON.stringify([id, body]);
    const existing = pending.get(key);
    if (existing) return existing;
    const request = apiFetch<T>(
      `/api/v1/local/cards/${encodeURIComponent(id)}/${part}`,
      {
        method: "POST",
        body,
        signal: withDeadline(signal, 180_000),
      },
      local,
    ).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}
export const generateCardProof = cardGenerator<unknown>("proof");
export const generateCardVisual = cardGenerator<{ visual: CardVisual }>("visual");
export async function createVisual(
  id: string,
  mode: GenerationMode,
  signal: AbortSignal,
): Promise<CardVisual> {
  const path = `/api/v1/local/cards/${encodeURIComponent(id)}/visual`;
  const draft = await apiFetch<{ visual: unknown; preview?: boolean }>(
    path,
    {
      method: "POST",
      body: JSON.stringify({ mode, preview: true }),
      signal: withDeadline(signal, 180_000),
    },
    local,
  );
  signal.throwIfAborted();
  const result = cardVisualSchema.safeParse(draft?.visual);
  if (!result.success) {
    const error = new Error("配图未通过数学或格式检查，已保留原图。");
    error.name = "InvalidVisual";
    throw error;
  }
  // Older workstations publish the first response directly.
  if (draft.preview) {
    await apiFetch(
      path,
      {
        method: "PUT",
        body: JSON.stringify({ visual: draft.visual }),
        signal: withDeadline(signal, 20_000),
      },
      local,
    );
    signal.throwIfAborted();
  }
  return result.data;
}

export async function createExercise(
  id: string,
  mode: GenerationMode,
  requestId: string,
  signal: AbortSignal,
) {
  const response = await apiFetch<{ exercises: ExerciseDto[] }>(
    `/api/v1/local/cards/${encodeURIComponent(id)}/exercises`,
    {
      method: "POST",
      body: JSON.stringify({ mode, request_id: requestId }),
      signal: withDeadline(signal, 180_000),
    },
    local,
  );
  signal.throwIfAborted();
  if (!response?.exercises?.[0]?.code) throw new Error("没有收到可用的习题，请重试。");
  return response.exercises[0].code;
}
const requestExercises = cardGenerator<{ exercises: ExerciseDto[] }>("exercises");
export function generateCardExercises(
  id: string,
  count: 1 | 2 = 1,
  focus: "concept" | "proof" | "calculation" = "concept",
) {
  return requestExercises(id, JSON.stringify({ count, focus }));
}

export async function buildTextbook(
  book: LocalBook,
  start: number,
  end: number,
  options: {
    stopped: () => boolean;
    progress: (text: string) => void;
    cardsAdded: (firstId: string, total: number) => void;
    renderPages: (pages: number[]) => Promise<OCRPageImage[]>;
    refresh: () => Promise<void>;
    windowSize?: number;
    requestId?: string;
    mode?: GenerationMode;
    skippedPages?: (pages: number[]) => void;
    checkpoint?: (nextPage: number) => void;
  },
) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 1 ||
    start > end ||
    end > book.page_count
  ) {
    throw new Error(`请选择 1 至 ${book.page_count} 页内的连续页码范围。`);
  }
  const step = Math.max(1, Math.min(15, options.windowSize ?? 10));
  let total = 0;
  let pages = book.pages;
  for (let first = start; first <= end && !options.stopped(); first += step) {
    const last = Math.min(first + step - 1, end);
    const scans =
      options.mode === "local"
        ? []
        : pages
            .slice(first - 1, last)
            .filter((page) => page.needs_ocr)
            .map((page) => page.page);
    for (let i = 0; i < scans.length; i += 3) {
      const group = scans.slice(i, i + 3);
      options.progress(`正在识别扫描页：第 ${group[0]}–${group[group.length - 1]} / ${end} 页…`);
      const images = await options.renderPages(group);
      pages = (await cacheOCRPages(book.id, images)).pages;
      await options.refresh();
      if (options.stopped()) return total;
    }
    const action = options.mode === "local" ? "本地分析" : "快速建书";
    const progress = () =>
      options.progress(`正在${action}：第 ${first}–${last} / ${end} 页 · 已生成 ${total} 张学习卡片…`);
    progress();
    if (options.mode !== "local" && !pages.slice(first - 1, last).some((page) => page.char_count > 0)) {
      options.checkpoint?.(last + 1);
      continue;
    }
    const { cards, skipped_pages } = await extractCards(
      book.id,
      first,
      last,
      options.mode,
      options.requestId,
    );
    if (!Array.isArray(cards)) throw new Error("没有收到有效的教材分析结果。");
    if (skipped_pages?.length) options.skippedPages?.(skipped_pages);
    // A failed catalog refresh must not replay a batch already committed by the server.
    options.checkpoint?.(last + 1);
    if (cards.length) {
      total += cards.length;
      options.cardsAdded(cards[0].id, total);
      progress();
      await options.refresh();
    }
  }
  return total;
}
export function textbookPageUrl(id: string, page: number) {
  return `${bookPath(id)}/file#page=${page}`;
}
export function pageLabel(start: number, end = start) {
  return start === end ? `第 ${start} 页` : `第 ${start}–${end} 页`;
}
export type ReadingPosition = { bookId: string; page: number };
