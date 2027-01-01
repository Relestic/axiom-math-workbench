import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import { useOperation } from "../../lib/useOperation";
import { useStudyGuide, useStudyTarget } from "../guidance/StudyGuide";
import { uploadBooks, type UploadFailure } from "./localTextbooks";

export function BookUpload({ onBusy }: { onBusy: (active: boolean) => void }) {
  const { refreshLocal } = useAppData();
  const { chooseBook } = useStudyGuide();
  const input = useRef<HTMLInputElement>(null);
  const zone = useStudyTarget<HTMLButtonElement>("upload");
  const task = useOperation();
  const [failed, setFailed] = useState<UploadFailure[]>([]);
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);

  function upload(files: File[]) {
    if (task.busy || !files.length) return;
    setFailed([]);
    void task.run(
      async (signal) => {
        onBusy(true);
        try {
          return await uploadBooks(files, signal, (index) => {
            setNotice(`正在读取 ${index + 1}/${files.length} · ${files[index].name}`);
          });
        } finally {
          // A cancelled batch may already contain successfully stored PDFs.
          await refreshLocal().catch(() => undefined);
          onBusy(false);
        }
      },
      ({ books, failures }) => {
        setFailed(failures);
        setNotice(books.length ? `已收录 ${books.length} 本教材，请选择要分析的页码。` : "");
        if (books.length) chooseBook(books[0].id);
      },
    );
  }

  function cancel() {
    task.cancel();
    setNotice("已停止等待。已收录的教材仍保存在书架中。");
  }

  return (
    <div className="shelf-upload">
      <input
        type="file"
        accept="application/pdf,.pdf"
        aria-label="上传 PDF 教材"
        hidden
        multiple
        ref={input}
        onChange={(event) => {
          upload(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <button
        ref={zone}
        type="button"
        className="upload-zone"
        disabled={task.busy}
        data-dragging={dragging}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          upload(Array.from(event.dataTransfer.files));
        }}
      >
        <FileUp size={25} />
        <strong>{task.busy ? "正在读取教材…" : "点击选择或拖入教材 PDF"}</strong>
        <span>保存在本机书架 · 支持多选 · 每个文件最大 50 MB</span>
      </button>
      {notice && (
        <div className="shelf-upload-notice">
          <span role="status">{notice}</span>
          {task.busy && (
            <button type="button" className="btn" onClick={cancel}>
              取消读取
            </button>
          )}
        </div>
      )}
      {!!failed.length && (
        <Recovery
          title="教材读取失败"
          message={failed.map((item) => item.file.name + " · " + item.message).join("；")}
          retryLabel="重试读取"
          retry={() => upload(failed.map((item) => item.file))}
          dismiss={() => setFailed([])}
        >
          <button type="button" className="btn" onClick={() => input.current?.click()}>
            重新选择文件
          </button>
        </Recovery>
      )}
      {task.error && (
        <Recovery
          title="上传中断"
          message={task.error}
          retry={() => input.current?.click()}
          retryLabel="重新选择文件"
          dismiss={task.cancel}
        />
      )}
    </div>
  );
}
