import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, FileSearch, FileText, Pencil, Sparkles, Trash2 } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import { MathText } from "../../components/Math";
import type { CurriculumUnit, LocalBook } from "../../domain/types";
import { useOperation } from "../../lib/useOperation";
import { configureAIMessage } from "../ai/models";
import { useStudyGuide, useStudyTarget } from "../guidance/StudyGuide";
import { deleteTextbook, pageLabel, renameTextbook } from "./localTextbooks";
import { useBookAnalysis } from "./useBookAnalysis";

export type ShelfActions = {
  visible: boolean;
  read: (id: string, page: number) => void;
  openCard: (id: string) => void;
  onBuildChange: (active: boolean) => void;
};

function useElapsed(running: boolean) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!running) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  return elapsed;
}

function BookManagement({
  book,
  cardCount,
  disabled,
}: {
  book: LocalBook;
  cardCount: number;
  disabled: boolean;
}) {
  const { refreshLocal } = useAppData();
  const task = useOperation("book.manage");
  const [editing, setEditing] = useState<"name" | "delete" | null>(null);
  const [name, setName] = useState(book.title);
  function close() {
    task.setError("");
    setEditing(null);
  }

  function save() {
    if (!editing) return;
    void task.run(async () => {
      if (editing === "name") await renameTextbook(book.id, name.trim());
      else await deleteTextbook(book.id);
      // The change is already committed. A failed refresh gets a separate retry.
      await refreshLocal().catch(() => undefined);
    }, close);
  }

  return (
    <>
      <div className="shelf-book-heading">
        <div>
          <FileText size={19} />
          <h2>{book.title}</h2>
        </div>
        <div className="shelf-actions">
          <button
            className="btn"
            type="button"
            disabled={disabled || task.busy}
            onClick={() => {
              task.setError("");
              setName(book.title);
              setEditing("name");
            }}
          >
            <Pencil size={14} />
            重命名
          </button>
          <button
            className="btn"
            type="button"
            disabled={disabled || task.busy}
            onClick={() => {
              task.setError("");
              setEditing("delete");
            }}
          >
            <Trash2 size={14} />
            删除
          </button>
        </div>
      </div>
      {editing && (
        <form
          className="shelf-inline"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {editing === "name" ? (
            <label>
              教材名称
              <input
                value={name}
                maxLength={200}
                required
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          ) : (
            <p>
              确认删除《{book.title}》？{cardCount > 0 && `关联的 ${cardCount} 张学习卡片也会删除。`}
            </p>
          )}
          <button
            className={editing === "delete" ? "btn danger" : "btn"}
            disabled={disabled || task.busy || (editing === "name" && !name.trim())}
          >
            {editing === "name" ? "保存名称" : "确认删除"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={task.busy}
            autoFocus={editing === "delete"}
            onClick={close}
          >
            取消
          </button>
        </form>
      )}
      {task.error && <Recovery title="书架操作未完成" message={task.error} dismiss={close} />}
    </>
  );
}

function CardPicker({
  card,
  cards,
  select,
  open,
}: {
  card: CurriculumUnit;
  cards: CurriculumUnit[];
  select: (id: string) => void;
  open: (id: string) => void;
}) {
  return (
    <div className="shelf-card-picker">
      <div>
        <label>
          选择学习卡片
          <select value={card.id} onChange={(event) => select(event.target.value)}>
            {cards.map((item) => (
              <option key={item.id} value={item.id}>
                {pageLabel(item.textbookSource!.pageStart, item.textbookSource!.pageEnd)} · {item.title}
              </option>
            ))}
          </select>
        </label>
        <p>
          <MathText>{card.definition.slice(0, 130) + (card.definition.length > 130 ? "…" : "")}</MathText>
        </p>
      </div>
      <div className="shelf-open-card">
        <button type="button" className="btn primary" onClick={() => open(card.id)}>
          查看学习卡片 <ArrowRight size={15} />
        </button>
        <small>{card.visual ? "继续查看配图与练习" : "下一步 · 创建图像"}</small>
      </div>
    </div>
  );
}

export function BookEntry({
  book,
  visible,
  read,
  openCard,
  onBuildChange,
}: ShelfActions & { book: LocalBook }) {
  const { data, selectedConceptId } = useAppData();
  const { chooseBook, path } = useStudyGuide();
  const startPage = useStudyTarget<HTMLInputElement>(path.book?.id === book.id ? "analyze" : undefined);
  const analysis = useBookAnalysis(book, onBuildChange);
  const elapsed = useElapsed(analysis.busy);
  const [start, setStart] = useState("1");
  const [end, setEnd] = useState("1");
  const [manual, setManual] = useState(false);
  const [text, setText] = useState("");
  const first = Number(start),
    last = Number(end);
  const valid =
    Number.isInteger(first) &&
    first >= 1 &&
    Number.isInteger(last) &&
    first <= last &&
    last <= book.page_count;
  const scans = book.pages.filter((item) => item.needs_ocr && item.page >= first && item.page <= last);
  const cards = data.units
    .filter((item) => item.textbookSource?.textbookId === book.id)
    .sort((a, b) => a.textbookSource!.pageStart - b.textbookSource!.pageStart);
  const activeBook = path.book?.id === book.id;
  const picked = analysis.selectedId || (activeBook ? path.card?.id : selectedConceptId);
  const selected = cards.find((item) => item.id === picked) ?? cards.at(-1);
  const disabled = analysis.busy;
  const configured = !!analysis.status?.configured;
  const skipped = analysis.skipped;
  const resumeLabel = analysis.refreshOnly ? "重试加载卡片" : "重试分析";

  // The shelf can keep analyzing in the background. Its picker must agree
  // with the step bar, but a late result must never switch an active desk.
  useEffect(() => {
    if (visible && activeBook && selected && selected.id !== path.card?.id) {
      chooseBook(book.id, selected.id);
    }
  }, [visible, activeBook, book.id, selected, path.card?.id, chooseBook]);

  function range(a: string, b: string) {
    analysis.discardRun();
    setStart(a);
    setEnd(b);
  }
  function toggleManual() {
    if (!manual && skipped.length) range(String(skipped[0]), String(skipped[0]));
    else analysis.discardRun();
    setManual(!manual);
  }
  function analyze(mode: "ai" | "local") {
    if (!valid || disabled) return;
    setManual(false);
    analysis.analyze(mode, first, last);
  }
  return (
    <article
      className="card shelf-book"
      aria-label={book.title}
      aria-busy={disabled}
      onFocusCapture={() => chooseBook(book.id)}
      onPointerDownCapture={() => chooseBook(book.id)}
    >
      <BookManagement book={book} cardCount={cards.length} disabled={disabled} />
      <div className="shelf-actions">
        <span className="shelf-meta">
          共 {book.page_count} 页 · {cards.length} 张学习卡片
        </span>
        <button type="button" className="text-button" onClick={() => read(book.id, valid ? first : 1)}>
          <BookOpen size={14} />
          在书桌阅读
        </button>
      </div>
      <section className="shelf-extract" aria-label="分析教材">
        <h3>分析教材</h3>
        <div className="shelf-inline">
          <label>
            起始页
            <input
              ref={startPage}
              type="number"
              min={1}
              max={book.page_count}
              required
              disabled={disabled}
              value={start}
              onChange={(event) =>
                range(event.target.value, Number(event.target.value) > last ? event.target.value : end)
              }
            />
          </label>
          <label>
            结束页
            <input
              type="number"
              min={first || 1}
              max={book.page_count}
              required
              disabled={disabled}
              value={end}
              onChange={(event) => range(start, event.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => range("1", String(book.page_count))}
          >
            选整本书
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => {
              const next = Math.max(0, ...cards.map((card) => card.textbookSource!.pageEnd)) + 1;
              range(String(Math.min(next, book.page_count)), String(book.page_count));
            }}
          >
            接续未提页码
          </button>
        </div>
        {!valid && (
          <p className="shelf-error">
            请输入 1 到 {book.page_count} 之间的连续页码，结束页不能小于起始页。
          </p>
        )}
        {scans.length > 0 && (
          <p className="shelf-scan-note">
            含 {scans.length} 页待识别扫描页 · 提取时将自动看图识公式并本地缓存（仅 AI
            分析）。本地分析会跳过这些页。
          </p>
        )}
        <div className="shelf-actions">
          <button
            type="button"
            className={configured ? "btn" : "btn primary"}
            disabled={disabled || !valid}
            onClick={() => analyze("local")}
          >
            <FileSearch size={15} />
            本地分析
          </button>
          <button
            type="button"
            className={configured ? "btn primary" : "btn"}
            disabled={disabled || !valid}
            onClick={() => analyze("ai")}
          >
            <Sparkles size={15} />
            AI 快速建书
          </button>
          <button
            type="button"
            className="text-button"
            disabled={disabled || !valid}
            onClick={toggleManual}
          >
            {manual ? "收起摘录" : "手动摘录"}
          </button>
          {disabled && analysis.mode !== "manual" && (
            <button type="button" className="btn" disabled={analysis.stopped} onClick={analysis.stop}>
              停止后续生成
            </button>
          )}
        </div>
        <p className="shelf-explain">
          本地分析按页摘录原文和可识别的函数，每页最多 3000 字。AI
          快速建书会把所选内容交给已配置的模型提取知识点。
        </p>
        {!configured && !analysis.error && (
          <p className="shelf-explain">如需 AI 分析，{configureAIMessage}。</p>
        )}
        {manual && (
          <form
            className="shelf-manual"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim() && valid) analysis.analyze("manual", first, first, text.trim());
            }}
          >
            <label>
              教材原文摘录
              <textarea
                rows={4}
                required
                value={text}
                maxLength={3000}
                disabled={disabled}
                placeholder="输入这一页的定义、公式或定理，例如 y = 2*x + 1。"
                onChange={(event) => {
                  analysis.discardRun();
                  setText(event.target.value);
                }}
              />
            </label>
            <div className="shelf-actions">
              <button className="btn primary" disabled={disabled || !text.trim() || !valid}>
                保存摘录
              </button>
              <small>
                关联第 {first} 页 · {text.length}/3000 字 · 不修改原 PDF
              </small>
            </div>
          </form>
        )}
        {analysis.error && (
          <Recovery
            title={analysis.refreshOnly ? "卡片已保存，书架刷新失败" : "教材分析未完成"}
            message={analysis.error}
            retryLabel={resumeLabel}
            retry={analysis.resume}
            dismiss={analysis.discardRun}
          >
            {analysis.mode === "ai" && !analysis.refreshOnly && (
              <button
                type="button"
                className="btn"
                onClick={() => analysis.analyze("local", analysis.nextPage!, last)}
              >
                改用本地分析
              </button>
            )}
          </Recovery>
        )}
        {analysis.notice && (
          <p className="shelf-progress" role="status">
            {analysis.notice}
          </p>
        )}
        {disabled && elapsed >= 2 && (
          <p className="muted">已运行 {elapsed} 秒 · 每批完成后会立即保存，离开书架也能继续。</p>
        )}
        {!disabled && skipped.length > 0 && (
          <p className="shelf-scan-note">
            已跳过第 {skipped.slice(0, 8).join("、")}
            {skipped.length > 8 ? " 等 " + skipped.length : ""} 页。可以选择这些页并手动摘录。
          </p>
        )}
        {!analysis.error && analysis.canResume && (
          <button type="button" className="btn" onClick={analysis.resume}>
            从第 {analysis.nextPage} 页继续分析
          </button>
        )}
      </section>
      {selected && (
        <CardPicker card={selected} cards={cards} select={analysis.setSelectedId} open={openCard} />
      )}
    </article>
  );
}
