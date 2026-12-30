import { useState } from "react";
import { Bookmark } from "lucide-react";
import { useAppData } from "../../app/DataProvider";

export function BookmarkButton({
  id,
  notify,
  remove = false,
}: {
  id: string;
  notify: (message: string) => void;
  remove?: boolean;
}) {
  const app = useAppData();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = app.data.bookmarks.includes(id);
  async function save() {
    if (pending) return;
    setPending(true);
    setError("");
    const desired = !remove && !active;
    try {
      await app.setBookmark(id, desired);
      notify(desired ? "已加入知识星图中的「我的收藏」" : "已取消收藏");
    } catch {
      const message =
        app.data.source === "offline"
          ? "收藏保存失败，请检查浏览器存储权限和剩余空间。"
          : "收藏同步失败，请检查登录状态和网络后重试。";
      setError(message);
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="bookmark-control">
      <button
        type="button"
        className={"btn small" + (active ? " selected" : "")}
        aria-pressed={active}
        disabled={pending}
        onClick={save}
      >
        <Bookmark size={14} fill={active ? "currentColor" : "none"} />
        {pending ? "保存中…" : remove ? "取消收藏" : active ? "已收藏" : "收藏"}
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  );
}
