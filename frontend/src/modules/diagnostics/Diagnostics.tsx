import { useState, useSyncExternalStore } from "react";
import { Bug, Check, CircleAlert, Copy, Download, Trash2 } from "lucide-react";
import { actionLabels, eventLimit, journal, type LogEvent } from "./journal";
import { downloadReport, reportText } from "./runtime";
import "./diagnostics.css";

const outcomes = {
  pending: "进行中",
  ok: "正常",
  error: "异常",
  cancelled: "已取消",
  interrupted: "中断",
};

function EventRow({ event }: { event: LogEvent }) {
  const { at, action, method, endpoint, status, elapsedMs, errorCode, errorType, outcome } = event;
  const time = new Date(at).toLocaleTimeString("zh-CN", { hour12: false });
  return (
    <li>
      <time dateTime={at}>{time}</time>
      <div>
        <strong>
          {action === "http" ? [method, endpoint].filter(Boolean).join(" ") : actionLabels[action]}
        </strong>
        <small>
          {[status, errorCode || errorType, elapsedMs != null && elapsedMs + " ms"]
            .filter(Boolean)
            .join(" · ")}
        </small>
        {outcome === "error" && event.requestId && <small>请求编号 {event.requestId}</small>}
      </div>
      <span data-outcome={outcome}>{outcomes[outcome]}</span>
    </li>
  );
}

export function DiagnosticsPanel() {
  const events = useSyncExternalStore(journal.subscribe, journal.getSnapshot);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const [onlyErrors, setOnlyErrors] = useState(false);
  const failures = events.filter((event) => event.outcome === "error");
  const recent = (onlyErrors ? failures : events).slice(-10).reverse();

  function clear() {
    journal.clear();
    setOnlyErrors(false);
    setConfirming(false);
    setNotice(journal.persisted ? "已清空当前标签页的日志。" : "已清空内存日志。浏览器存储不可用。");
  }

  return (
    <section className="diagnostics-panel" aria-label="问题排查">
      <header>
        <Bug size={17} aria-hidden="true" />
        <h3>问题排查</h3>
        <span className="diagnostics-count" data-errors={failures.length > 0}>
          {events.length} 条记录 · {failures.length} 条异常
        </span>
      </header>
      <p>
        仅记录本标签页最近 {eventLimit}{" "}
        条操作和错误。导出文件不含密钥、教材原文、提问或作答，不会自动上传。
      </p>
      {!journal.persisted && <p>浏览器存储不可用，请在刷新前导出。</p>}
      {events.length > 0 && (
        <details>
          <summary>查看近期记录</summary>
          <div className="diagnostics-filter">
            <span>预览最近 {recent.length} 条，导出包含全部记录</span>
            <label>
              <input
                type="checkbox"
                checked={onlyErrors}
                onChange={(event) => setOnlyErrors(event.target.checked)}
              />
              只看异常
            </label>
          </div>
          {recent.length ? (
            <ol>
              {recent.map((event, index) => (
                <EventRow key={index} event={event} />
              ))}
            </ol>
          ) : (
            <p>当前没有异常记录。</p>
          )}
        </details>
      )}
      {confirming ? (
        <div className="diagnostics-confirm">
          <p>清空本标签页的诊断日志？学习记录和草稿会保留。</p>
          <div className="button-row">
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              取消
            </button>
            <button type="button" className="btn" onClick={clear}>
              确认清空
            </button>
          </div>
        </div>
      ) : (
        <LogActions
          onAction={() => setNotice("")}
          onClear={events.length ? () => setConfirming(true) : undefined}
        />
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

// Also usable from a failed workspace, before the app or its providers load.
export function LogActions({
  compact,
  onAction,
  onClear,
}: {
  compact?: boolean;
  onAction?: () => void;
  onClear?: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");
  async function exportLog(copy: boolean) {
    onAction?.();
    setFallback("");
    const text = reportText();
    try {
      if (copy) await navigator.clipboard.writeText(text);
      else downloadReport(text);
      setNotice(copy ? "已复制诊断日志。" : "已请求下载 JSON 日志，请在浏览器下载列表中查看。");
    } catch {
      setNotice(copy ? "无法访问剪贴板，请手动复制下方日志。" : "下载未完成，请手动复制下方日志。");
      setFallback(text);
    }
  }

  return (
    <div className={"diagnostics-actions" + (compact ? " compact" : "")}>
      <div className="button-row">
        <button
          type="button"
          className={compact ? "text-button" : "btn primary"}
          onClick={() => void exportLog(false)}
        >
          <Download size={14} aria-hidden="true" />
          导出日志
        </button>
        {!compact && (
          <>
            <button type="button" className="btn" onClick={() => void exportLog(true)}>
              <Copy size={14} aria-hidden="true" />
              复制日志
            </button>
            <button type="button" className="text-button" disabled={!onClear} onClick={onClear}>
              <Trash2 size={14} aria-hidden="true" />
              清空日志
            </button>
          </>
        )}
      </div>
      {notice && (
        <p role="status">
          {fallback ? (
            <CircleAlert size={13} aria-hidden="true" />
          ) : (
            <Check size={13} aria-hidden="true" />
          )}
          {notice}
        </p>
      )}
      {fallback && (
        <textarea
          aria-label="手动复制诊断日志"
          readOnly
          value={fallback}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
