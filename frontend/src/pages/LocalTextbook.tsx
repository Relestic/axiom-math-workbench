import { useEffect, useState } from "react";
import { useAppData } from "../app/DataProvider";
import { StudySteps, useStudyGuide } from "../modules/guidance/StudyGuide";
import { BookUpload } from "../modules/teaching/BookUpload";
import { BookEntry, type ShelfActions } from "../modules/teaching/BookEntry";
import "./local-textbooks.css";

export { TextbookReader } from "../modules/teaching/TextbookReader";

export function LocalTextbook(actions: ShelfActions) {
  const { localBooks, data, localLoading } = useAppData();
  const { path, go } = useStudyGuide();
  const [active, setActive] = useState<"upload" | "analyze">(path.book ? "analyze" : "upload");

  useEffect(() => {
    setActive(path.book ? "analyze" : "upload");
  }, [path.book?.id]);

  if (data.source !== "offline")
    return (
      <section className="card">
        <h2>本地教材书架</h2>
        <p>退出当前账号并打开本地学习空间，即可管理这台电脑上的 PDF 教材。</p>
      </section>
    );

  return (
    <section className="textbook-shelf" aria-label="本地教材书架">
      <h1>本地教材书架</h1>
      <div className="study-compact">
        <StudySteps
          path={path}
          current={active === "analyze" && path.card ? path.next : active}
          go={(step) => {
            if (step === "upload" || step === "analyze") setActive(step);
            go(step);
          }}
        />
      </div>
      <div>
        <BookUpload onBusy={actions.onBuildChange} />
        {localLoading && !localBooks.length && <p role="status">正在读取本机书架…</p>}
        {[...localBooks].reverse().map((book) => (
          <div key={book.id} data-selected={path.book?.id === book.id}>
            <BookEntry book={book} {...actions} />
          </div>
        ))}
      </div>
    </section>
  );
}
