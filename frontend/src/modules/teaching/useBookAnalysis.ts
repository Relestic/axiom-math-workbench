import { useRef, useState } from "react";
import { useAppData } from "../../app/DataProvider";
import type { LocalBook } from "../../domain/types";
import { useOperation } from "../../lib/useOperation";
import { useAIConnection } from "../ai/connection";
import { configureAIMessage } from "../ai/models";
import { useStudyGuide } from "../guidance/StudyGuide";
import { addManualCard, buildTextbook, textbookPageUrl, type GenerationMode } from "./localTextbooks";
import { withPdfPageRenderer } from "./pdfPageRenderer";

type Analysis = {
  id: string;
  mode: GenerationMode | "manual";
  text?: string;
  next: number;
  end: number;
  skipped: number[];
  firstCard?: string;
  count: number;
};

export function useBookAnalysis(book: LocalBook, onBusy: (busy: boolean) => void) {
  const { refreshLocal } = useAppData();
  const { chooseBook } = useStudyGuide();
  const { status } = useAIConnection();
  const task = useOperation("book.analyze");
  const job = useRef<Analysis | null>(null);
  const stopping = useRef(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState("");
  const [selectedId, setSelectedId] = useState("");

  function discardRun() {
    if (task.busy) return;
    job.current = null;
    stopping.current = false;
    setResult("");
    task.setError("");
  }

  function stop() {
    stopping.current = true;
    setProgress("正在等待当前请求结束，随后停止生成…");
  }

  function run(batch: Analysis) {
    job.current = batch;
    stopping.current = false;
    setResult("");
    chooseBook(book.id);
    setProgress("正在分析教材…");

    void task.run(
      async () => {
        onBusy(true);
        try {
          // If a prior request saved data but the catalog failed to load, only
          // refresh here. Never regenerate the successfully completed pages.
          if (batch.next > batch.end) {
            await refreshLocal();
            return;
          }
          if (batch.mode === "manual") {
            const { cards } = await addManualCard(book.id, batch.next, batch.text!);
            if (!cards?.length) throw new Error("摘录没有保存，请检查内容后重试。");
            batch.firstCard = cards[0].id;
            batch.count = cards.length;
            batch.next = batch.end + 1;
            await refreshLocal();
            return;
          }
          // Reject scans before opening a worker when the provider is missing.
          // For text pages the server can check its live configuration directly.
          if (
            batch.mode === "ai" &&
            status?.state === "unset" &&
            book.pages.slice(batch.next - 1, batch.end).some((page) => page.needs_ocr)
          ) {
            throw new Error(configureAIMessage);
          }
          const mode = batch.mode;
          const countBefore = batch.count;
          await withPdfPageRenderer(textbookPageUrl(book.id, batch.next), (renderPages) =>
            buildTextbook(book, batch.next, batch.end, {
              mode,
              requestId: batch.id,
              renderPages,
              refresh: refreshLocal,
              windowSize: mode === "ai" && status?.provider === "codex" ? 4 : 10,
              stopped: () => stopping.current,
              progress: (text) => {
                if (!stopping.current) setProgress(text);
              },
              cardsAdded: (id, total) => {
                batch.firstCard ??= id;
                setSelectedId(batch.firstCard);
                batch.count = countBefore + total;
              },
              skippedPages: (numbers) => batch.skipped.push(...numbers),
              checkpoint: (page) => {
                batch.next = page;
              },
            }),
          );
        } finally {
          onBusy(false);
        }
      },
      () => {
        if (batch.firstCard) setSelectedId(batch.firstCard);
        const count = `已生成 ${batch.count} 张学习卡片`;
        if (stopping.current) setResult(count + " · 已停止后续生成");
        else if (batch.count) setResult(batch.mode === "manual" ? "摘录已保存为学习卡片" : count);
        else
          setResult(
            batch.mode === "local"
              ? "所选页没有可提取的文字。可手动摘录，或配置支持看图的 AI 后重试。"
              : "所选页码范围未发现可提取的定义或定理",
          );
      },
      batch.mode,
    );
  }

  const batch = job.current;
  return {
    busy: task.busy,
    error: task.error,
    selectedId,
    setSelectedId,
    status,
    notice: task.busy ? progress : result,
    skipped: batch?.skipped ?? [],
    stopped: stopping.current,
    stop,
    discardRun,
    canResume: !!batch && !task.busy && (!!task.error || (stopping.current && batch.next <= batch.end)),
    nextPage: batch?.next,
    refreshOnly: !!batch && batch.next > batch.end,
    mode: batch?.mode,
    resume: () => {
      if (batch) run(batch);
    },
    analyze: (mode: Analysis["mode"], start: number, end: number, text?: string) =>
      run({ id: crypto.randomUUID(), mode, next: start, end, text, skipped: [], count: 0 }),
  };
}
