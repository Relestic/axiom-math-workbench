import { useAppData } from "../../app/DataProvider";
import { MathText } from "../../components/Math";
import { BookmarkButton } from "../../modules/records/BookmarkButton";
import type { CurriculumUnit } from "../../domain/types";
import "./study.css";

export default function Bookmarks({
  onRead,
  notify,
}: {
  onRead: (unit: CurriculumUnit) => void;
  notify: (text: string) => void;
}) {
  const { data, localBooks } = useAppData();
  const units = new Map(data.units.map((u) => [u.id, u]));
  const ids = [
    ...new Set(data.bookmarks.filter((id) => typeof id === "string" && id)),
  ];
  return (
    <section className="atlas-study">
      <h1>我的收藏</h1>
      {!ids.length && (
        <article className="card">
          <p>还没有收藏。在讲义中点击「收藏」，就能在这里找到对应的知识点。</p>
        </article>
      )}
      {ids.map((id) => {
        const unit = units.get(id);
        const book =
          unit?.textbookSource &&
          localBooks.find((b) => b.id === unit.textbookSource?.textbookId);
        return (
          <article key={id} className="card study-bookmark">
            <div>
              {unit ? (
                <>
                  <small className="muted">
                    {book && book.title + " · "}
                    {unit.chapter}
                  </small>
                  <h2>
                    <MathText>{unit.title}</MathText>
                  </h2>
                </>
              ) : (
                <p>当前教材中找不到此知识点</p>
              )}
            </div>
            <div className="button-row">
              {unit && (
                <button className="btn primary" onClick={() => onRead(unit)}>
                  打开讲义
                </button>
              )}
              <BookmarkButton id={id} notify={notify} remove />
            </div>
          </article>
        );
      })}
    </section>
  );
}
