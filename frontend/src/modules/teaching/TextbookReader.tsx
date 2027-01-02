import { useEffect, useState } from "react";
import { diagnosticFetch } from "../diagnostics/network";
import { describeError, journal } from "../diagnostics/journal";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import { operationMessage, withDeadline } from "../../lib/operation";
import { textbookPageUrl, type ReadingPosition } from "./localTextbooks";
import { renderPdfPages } from "./pdfPageRenderer";

// PDF plug-ins can fire "load" even for an HTTP error response. Check a small
// byte range and provide a PDF.js rendering path when the native viewer fails.
async function verifyFile(url: string, signal: AbortSignal) {
  const response = await diagnosticFetch(url.split("#")[0] + "?probe=1", {
    headers: { Range: "bytes=0-1023" },
    signal,
  });
  if (response.status === 404) throw new Error("找不到教材原文件，可回书架重新上传同一份 PDF。");
  if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
    throw new Error("没有读取到有效的 PDF，请检查文件和本地服务。");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("原文件没有内容，请重新上传。");
  // Older servers can ignore the range header. Never buffer the whole book here.
  const bytes = new Uint8Array(1024);
  try {
    let count = 0;
    while (count < bytes.length) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes.set(value.subarray(0, bytes.length - count), count);
      count += value.length;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
    throw new Error("文件可能已损坏，请重新选择完整的 PDF。");
  }
}

function PdfViewer({
  url,
  page,
  jump,
  openShelf,
}: {
  url: string;
  page: number;
  jump: number;
  openShelf: () => void;
}) {
  const [compat, setCompat] = useState(navigator.pdfViewerEnabled === false);
  const [revision, setRevision] = useState(0);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const request = new AbortController();
    const signal = withDeadline(request.signal, 30_000);
    setLoading(true);
    setImage("");
    setError("");
    async function read() {
      try {
        if (compat) {
          const [result] = await renderPdfPages(url, [page], signal);
          if (!signal.aborted) setImage(result.image_data_url);
        } else {
          await verifyFile(url, signal);
        }
      } catch (cause) {
        if (!request.signal.aborted) {
          journal.record("book.read", "error", describeError(signal.aborted ? signal.reason : cause));
          setError(
            signal.aborted
              ? "读取超时。请检查本地连接或切换阅读方式。"
              : compat
                ? "这一页无法渲染。可以切换阅读方式或在新窗口打开原件。"
                : operationMessage(cause),
          );
        }
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    }
    void read();
    return () => request.abort();
  }, [url, page, compat, revision, jump]);

  const toggle = (
    <button type="button" className="btn" onClick={() => setCompat(!compat)}>
      {compat ? "使用浏览器阅读" : "切换兼容阅读"}
    </button>
  );
  return (
    <>
      <div className="reader-switch">
        {loading && <span role="status">正在读取原文…</span>}
        {!error && toggle}
        <a href={url} target="_blank" rel="noreferrer">
          打开原件 <ExternalLink size={13} />
        </a>
      </div>
      {error ? (
        <Recovery
          title="教材读取失败"
          message={error}
          retryLabel="重试读取"
          retry={() => setRevision((value) => value + 1)}
        >
          {toggle}
          <button type="button" className="btn" onClick={openShelf}>
            返回书架
          </button>
        </Recovery>
      ) : loading ? null : compat ? (
        image && <img className="reader-page-image" src={image} alt={`教材原文第 ${page} 页`} />
      ) : (
        <iframe
          title="课本原文 PDF"
          src={url}
          onError={() => setError("浏览器无法打开此页，请切换兼容阅读。")}
        />
      )}
    </>
  );
}

export function TextbookReader({
  position,
  change,
  openShelf,
}: {
  position: ReadingPosition & { revision: number };
  change: (position: ReadingPosition) => void;
  openShelf: () => void;
}) {
  const { localBooks, localLoading } = useAppData();
  const book = position.bookId ? localBooks.find((item) => item.id === position.bookId) : localBooks[0];
  if (!book)
    return (
      <section className="card reader-empty">
        <h3>
          {localLoading ? "正在加载书架…" : position.bookId ? "书架中找不到这本教材" : "书架暂无教材"}
        </h3>
        <button className="btn" onClick={openShelf}>
          打开教材书架
        </button>
      </section>
    );
  const page = position.bookId === book.id ? Math.max(1, Math.min(book.page_count, position.page)) : 1;
  const url = textbookPageUrl(book.id, page);
  function seek(value: number) {
    if (book && Number.isInteger(value) && value >= 1 && value <= book.page_count)
      change({ bookId: book.id, page: value });
  }
  return (
    <section className="textbook-reader" aria-label="课本原文阅读器">
      <div className="reader-tools">
        <label>
          阅读教材
          <select value={book.id} onChange={(event) => change({ bookId: event.target.value, page: 1 })}>
            {localBooks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <form
          key={url}
          onSubmit={(event) => {
            event.preventDefault();
            seek(Number(new FormData(event.currentTarget).get("page")));
          }}
        >
          <button
            type="button"
            className="btn"
            aria-label="上一页"
            disabled={page === 1}
            onClick={() => seek(page - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          <label>
            阅读页码
            <input type="number" name="page" min={1} max={book.page_count} defaultValue={page} required />
          </label>
          <span>共 {book.page_count} 页</span>
          <button className="btn">跳页</button>
          <button
            type="button"
            className="btn"
            aria-label="下一页"
            disabled={page === book.page_count}
            onClick={() => seek(page + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </form>
      </div>
      <PdfViewer key={book.id} url={url} page={page} jump={position.revision} openShelf={openShelf} />
    </section>
  );
}
