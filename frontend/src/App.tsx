import { WorkbenchShell, ThemeSwitch } from "./app/layout/WorkbenchShell";
import { StudyGuideProvider } from "./modules/guidance/StudyGuide";
import { Recovery } from "./components/Recovery";
import { WorkspaceBoundary } from "./components/WorkspaceBoundary";
import { NavRail } from "./app/layout/NavRail";
import type { DeskPanes } from "./modules/companion/workspace";
import { DeskWorkbench } from "./app/layout/DeskWorkbench";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  StickyNote,
  Search,
  CircleHelp,
  Bell,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  X,
  Menu,
  Check,
  Sparkles,
  LogOut,
} from "lucide-react";
const Exploration = lazy(() => import("./pages/FunctionWorkspace"));
const DiagramWorkspace = lazy(() => import("./modules/visualization/diagram/DiagramWorkspace"));
const Textbook = lazy(() =>
  import("./pages/Learning").then((module) => ({ default: module.Textbook })),
);
const Proof = lazy(() =>
  import("./pages/Learning").then((module) => ({ default: module.Proof })),
);
const Exercises = lazy(() =>
  import("./pages/Learning").then((module) => ({ default: module.Exercises })),
);
const Review = lazy(() =>
  import("./pages/Learning").then((module) => ({ default: module.Review })),
);
const KnowledgeMap = lazy(() =>
  import("./pages/Maps").then((module) => ({ default: module.KnowledgeMap })),
);
const PracticeMap = lazy(() =>
  import("./pages/Maps").then((module) => ({ default: module.PracticeMap })),
);
const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((module) => ({ default: module.Dashboard })),
);
const Notes = lazy(() =>
  import("./pages/Notes").then((module) => ({ default: module.Notes })),
);
const Bookmarks = lazy(() => import("./pages/maps/Bookmarks"));
const LocalTextbook = lazy(() =>
  import("./pages/LocalTextbook").then((module) => ({
    default: module.LocalTextbook,
  })),
);
const TextbookReader = lazy(() => import("./pages/LocalTextbook").then((module) => ({ default: module.TextbookReader })));
import type { CurriculumUnit } from "./domain/types";
import type { ReadingPosition } from "./modules/teaching/localTextbooks";
const SurfaceWorkspace = lazy(
  () => import("./modules/visualization/three-d/SurfaceWorkspace"),
);
import { navigation, pageFromHash, normalizeRoute, subpages } from "./navigation";
import { useAppData } from "./app/DataProvider";
import { searchRequest } from "./lib/api";
import { useSession } from "./lib/session";
import { aiStatusLabel, DeepSeekSettings } from "./modules/ai/DeepSeekSettings";
import { useAIConnection } from "./modules/ai/connection";
import { providerLabels } from "./modules/ai/models";
import { DiagnosticsPanel } from "./modules/diagnostics/Diagnostics";
import { journal } from "./modules/diagnostics/journal";
import { setDiagnosticContext } from "./modules/diagnostics/runtime";

const LearningArchiveSettings = lazy(() => import("./modules/records/LearningArchiveSettings")
  .then((module) => ({ default: module.LearningArchiveSettings })));

export default function App() {
  const session = useSession();
  const app = useAppData();
  const ai = useAIConnection();
  const aiSettingsLabel = `个人 ${providerLabels[ai.status?.provider || "deepseek"]} 接入设置`;
  const aiState = ai.failed ? "error" : ai.status?.state || (ai.effective?.configured ? "ready" : "unset");
  const [route, setRoute] = useState(() => pageFromHash());
  const lastPage = useRef("");
  useEffect(() => {
    setDiagnosticContext(session.serverMode, ai.status?.provider, ai.status?.configured);
  }, [session.serverMode, ai.status?.provider, ai.status?.configured]);
  useEffect(() => {
    if (lastPage.current === route) return;
    lastPage.current = route;
    journal.record("page.view");
  }, [route]);
  const [section, subpage] = route.split("/");
  const page = subpage || section;
  const [activePane, setActivePane] = useState(page);
  const [deskPanes, setDeskPanes] = useState<DeskPanes>({study:"textbook", board:"explore", collapsed:false});
  const [reading, setReading] = useState({ bookId: "", page: 1, revision: 0 });
  const [openSourceWithStudy, setOpenSourceWithStudy] = useState(false);
  const [activeBookBuilds, setActiveBookBuilds] = useState(0);
  useEffect(() => {
    if (section === "desk") setOpenSourceWithStudy(false);
  }, [section]);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [modal, setModal] = useState("");
  const [remoteResults, setRemoteResults] = useState<
    { id: string; label: string; page: string; type: string }[]
  >([]);
  const [name, setName] = useState(
    () => session.user?.display_name || localStorage.getItem("axiom-name") || "林越",
  );
  const notes = app.data.notes;
  const sectionTitle = navigation.find(([id]) => id === section)?.[1] || "学习主页";
  const children: Readonly<Record<string,string>> = section in subpages ? subpages[section as keyof typeof subpages] : {};
  const title = Object.entries(children).find(([key]) => key === page)?.[1] || sectionTitle;
  const notify = (text: string) => {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 3500);
  };
  function navigate(id: string) {
    const next = normalizeRoute(id);
    if (!next) {
      notify("请从左侧选择学习模块");
      return;
    }
    if (location.hash !== '#' + next) location.hash = next;
    setRoute(next);
    setActivePane(next.split('/')[1] || next);
    setSidebar(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0 });

  }
  async function saveNote(text: string, conceptId?: string) {
    try {
      await app.saveNote(text, conceptId);
      notify("已保存到我的笔记");
    } catch (cause) {
      notify(
        cause instanceof Error ? cause.message : "保存笔记失败，请稍后再试",
      );
    }
  }
  useEffect(() => {
    setName(session.user?.display_name || localStorage.getItem("axiom-name") || "林越");
  }, [session.user?.display_name]);
  useEffect(() => {
    if (!query.trim() || !session.serverMode) {
      setRemoteResults([]);
      return;
    }
    let active = true;
    const handle = setTimeout(async () => {
      try {
        const result = await searchRequest(query.trim());
        if (!active) return;
        const pageByType: Record<string, string> = {
          concept: "textbook",
          classic: "textbook",
          proposition: "textbook",
          proof: "proof",
          exercise: "exercises",
        };
        setRemoteResults(
          result.items.map((item) => ({
            id: item.id,
            label: item.title,
            page: pageByType[item.type] || "textbook",
            type:
              {
                concept: "知识点",
                classic: "经典案例",
                proposition: "命题",
                proof: "证明",
                exercise: "练习",
              }[item.type] || item.type,
          })),
        );
      } catch {
        if (active) setRemoteResults([]);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [query, session.serverMode]);
  useEffect(() => {
    const hash = () => {
      const next = pageFromHash();
      setRoute(next);
      setActivePane(next.split('/')[1] || next);
      setSidebar(false);
      setSearchOpen(false);
      window.scrollTo(0, 0);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModal("");
        setSearchOpen(false);
        setSidebar(false);
      }
    };
    const reveal = (event: Event) => {
      const pane = (event as CustomEvent<{pane:string}>).detail?.pane;
      if (pane && Object.hasOwn(subpages.desk, pane)) {
        if (location.hash !== "#desk/" + pane) location.hash = "desk/" + pane;
        setRoute("desk/" + pane);
        setActivePane(pane);
      }
    };
    window.addEventListener("axiom:reveal-pane", reveal);
    window.addEventListener("hashchange", hash);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("axiom:reveal-pane", reveal);
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("keydown", key);
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    document.title = `${title} · Axiom 公理`;
  }, [title]);
  useEffect(() => {
    const previous = normalizeRoute(localStorage.getItem("axiom-last-page") || "");
    if (route === "dashboard" && previous && previous !== route && !history.state?.resume) {
      history.replaceState({...history.state, resume:previous}, "");
    }
    localStorage.setItem("axiom-last-page", route);
  }, [route]);
  function seekTextbook(position: ReadingPosition) {
    setReading((previous) => ({ ...position, revision: previous.revision + 1 }));
  }
  function readTextbook(bookId: string, page: number) {
    seekTextbook({ bookId, page });
    navigate("pdf");
  }
  function readGraphUnit(unit: CurriculumUnit) {
    app.selectConcept(unit.id);
    const source = unit.textbookSource;
    if (source) seekTextbook({ bookId: source.textbookId, page: source.pageStart });
    setOpenSourceWithStudy(Boolean(source));
    navigate("textbook");
  }
  const common = { onNavigate: navigate, onSaveNote: saveNote, notify };
  const localSearchResults = [
    ...app.data.units.map((unit) => ({
      id: unit.id,
      label: unit.title,
      page: "textbook",
      type: "知识点",
    })),
    ...navigation.map(([id, label]) => ({ id, label, page: id, type: "工作区" })),
  ].filter((x) => x.label.toLowerCase().includes(query.toLowerCase()));
  const searchResults = remoteResults.length
    ? remoteResults
    : localSearchResults;
  return (
    <StudyGuideProvider navigate={navigate} desk={section === "desk"}>
    <WorkbenchShell desk={section === "desk" ? deskPanes : undefined} page={section === "desk" ? activePane : page} collapsed={railCollapsed} rail={<NavRail page={section} sidebar={sidebar} collapsed={railCollapsed}
      onToggle={() => setRailCollapsed(!railCollapsed)} closeMobile={() => setSidebar(false)} navigate={navigate} />}>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="打开导航"
            onClick={() => setSidebar(true)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumbs">
            <span>{sectionTitle}</span>
            <ChevronRight size={14} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-right">
            <ThemeSwitch />
            <button className={`btn ai-status-badge ai-status-${aiState}`} onClick={() => setModal("ai")}
              aria-label={`${aiSettingsLabel}，AI ${aiStatusLabel(aiState)}`}>
              <Sparkles size={14} aria-hidden="true" />
              <span>AI {aiStatusLabel(aiState)}</span>
            </button>
            <label className="search-wrap">
              <Search size={16} />
              <input
                aria-label="搜索知识点、定理、反例"
                placeholder="搜索知识点、定理、反例…"
                value={query}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && searchResults[0]) {
                    if (searchResults[0].type === "知识点")
                      app.selectConcept(searchResults[0].id);
                    navigate(searchResults[0].page);
                  }
                }}
              />
              {searchOpen && (
                <>
                  <div
                    className="search-dismiss"
                    onClick={() => setSearchOpen(false)}
                  />
                  <div className="search-results">
                    <small>{query ? "搜索结果" : "快速前往"}</small>
                    {searchResults.slice(0, 9).map((r) => (
                      <button
                        key={r.type + r.id}
                        onClick={() => {
                          if (r.type === "知识点") app.selectConcept(r.id);
                          navigate(r.page);
                        }}
                      >
                        <Search size={14} />
                        {r.label}
                        <span>{r.type}</span>
                      </button>
                    ))}
                    {!searchResults.length && (
                      <p>没有找到相关内容，试试“连续”或“积分”。</p>
                    )}
                  </div>
                </>
              )}
            </label>
            <button
              className="icon-button"
              aria-label="使用帮助"
              onClick={() => setModal("help")}
            >
              <CircleHelp size={18} />
            </button>
            <button
              className="icon-button notification"
              aria-label="学习通知"
              onClick={() => setModal("notifications")}
            >
              <Bell size={18} />
              <i />
            </button>
            <div className="top-divider" />
            <button aria-label="个人设置" className="top-profile" onClick={() => setModal("profile")}>
              <span className="avatar pale">{name.slice(0, 1)}</span>
              <span>{name}</span>
              <ChevronDown size={13} />
            </button>
          </div>
        </header>
        <main className="page-content">
          {app.localError && <Recovery title="教材和学习记录暂时无法刷新"
            message={app.localError} retryLabel={app.localLoading ? "正在刷新…" : "重新加载书架"}
            retry={() => { if (!app.localLoading) void app.refreshLocal().catch(() => undefined); }} />}
          <WorkspaceBoundary scope={page} title="当前页面暂时无法显示">
          <Suspense fallback={<div className="page-loading">正在载入页面…</div>}>
          {page === "dashboard" && (
            <Dashboard
              name={name}
              onNavigate={navigate}
            />
          )}
          {section === "desk" && <DeskWorkbench pane={page} initialBoard={openSourceWithStudy ? "pdf" : "explore"} navigate={navigate} onActivePane={setActivePane} onPanesChange={setDeskPanes} renderPane={id => {
            switch (id) {
              case "textbook": return <Textbook {...common} onReadSource={readTextbook}/>;
              case "proof": return <Proof {...common} onReadSource={readTextbook}/>;
              case "exercises": return <Exercises {...common}/>;
              case "review": return <Review {...common}/>;
              case "explore": return <Exploration {...common}/>;
              case "surface": return <SurfaceWorkspace/>;
              case "diagram": return <DiagramWorkspace/>;
              case "pdf": return <TextbookReader position={reading} change={seekTextbook} openShelf={() => navigate("books")}/>;
            }
          }}/>}
          {(section === "atlas" || section === "shelf") && <nav className="section-tabs segmented" aria-label={sectionTitle}>
            {Object.entries(subpages[section]).map(([id,label]) => <button key={id} className={page === id ? "active" : ""}
              aria-current={page === id ? "page" : undefined} onClick={()=>navigate(id)}>{label}</button>)}
          </nav>}
          {(page === "books" || activeBookBuilds > 0) && <div hidden={page !== "books"}>
            <LocalTextbook visible={page === "books"} read={readTextbook} openCard={(id) => {
              app.selectConcept(id); navigate("textbook");
            }} onBuildChange={active => setActiveBookBuilds(count => count + (active ? 1 : -1))} />
          </div>}
          {page === "archive" && <LearningArchiveSettings/>}
          {page === "practice-map" && (
            <PracticeMap onNavigate={navigate} notify={notify} />
          )}
          {page === "knowledge-map" && (
            <KnowledgeMap onRead={readGraphUnit} />
          )}
          {page === "notes" && (
            <Notes
              notes={notes}
              save={async (text) => {
                await app.saveNote(text);
                notify("已保存到我的笔记");
              }}
              remove={(id) => {
                void (async () => {
                  try {
                    await app.deleteNote(id);
                    notify("笔记已删除");
                  } catch (cause) {
                    notify(
                      cause instanceof Error
                        ? cause.message
                        : "删除笔记失败，请稍后再试",
                    );
                  }
                })();
              }}
            />
          )}
          {page === "bookmarks" && <Bookmarks onRead={readGraphUnit} notify={notify} />}
          </Suspense>
          </WorkspaceBoundary>
        </main>
        <footer className="app-footer">
          Axiom 公理 <span>从图像直觉，走向严谨证明</span>
          <span>
            {session.serverMode
              ? `已连接后端 · ${session.user?.email || ""}`
              : "本地学习空间"}
          </span>
        </footer>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal("");
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={modal === "ai" ? aiSettingsLabel : "工作台设置"}
          >
            <button
              className="icon-button modal-close"
              autoFocus
              aria-label="关闭弹窗"
              onClick={() => setModal("")}
            >
              <X size={20} />
            </button>
            {modal === "ai" && (
              <>
                <h2>个人 AI 接入设置</h2>
                <DeepSeekSettings />
              </>
            )}
            {modal === "help" && (
              <>
                <span className="tile-icon">
                  <CircleHelp />
                </span>
                <h2>从一个问题开始</h2>
                <p className="muted">
                  在学习书桌阅读讲义、对照黑板图像、梳理证明，再完成练习。
                </p>
                <div className="info-strip">
                  {session.serverMode
                    ? "当前已登录后端：内容、练习、作答、笔记和学习进度都来自服务端。"
                    : "本地学习记录可在「书架与笔记」中导出和恢复。"}
                  可从顶部 AI 徽章选择已登录的本机 Codex（免填 Key），或配置 DeepSeek、ChatGPT (OpenAI) 的 API Key。
                </div>
                <p>
                  图像页可输入 sin(a*x^2)，或配置模型后发送“换成分段函数”。
                  经典预设和三维投影在“经典教学与三维示例”入口中。
                </p>
                <button
                  className="btn primary"
                  onClick={() => {
                    setModal("");
                    navigate("explore");
                  }}
                >
                  开始图像探索
                  <ArrowRight size={16} />
                </button>
              </>
            )}
            {modal === "notifications" && (
              <>
                <h2>学习通知</h2>
                <div className="notification-item">
                  <span className="tile-icon">
                    <Sparkles size={18} />
                  </span>
                  <div>
                    <strong>学习空间已准备就绪</strong>
                    <p className="muted">
                      从连续性到定积分，8 个主题已开放演示。
                    </p>
                  </div>
                </div>
                <div className="notification-item">
                  <span className="tile-icon teal">
                    <StickyNote size={18} />
                  </span>
                  <div>
                    <strong>
                      {session.serverMode ? "笔记已同步到后端" : "笔记保存在当前浏览器"}
                    </strong>
                    <p className="muted">
                      {session.serverMode
                        ? "换设备登录同一账号后仍可查看。可在“我的笔记”导出 Markdown 备份。"
                        : "可在“我的笔记”导出备份。清除浏览器数据会删除本地记录。"}
                    </p>
                  </div>
                </div>
              </>
            )}
            {modal === "profile" && (
              <>
                <h2>学习者设置</h2>
                <p className="muted">
                  {session.serverMode
                    ? `已登录：${session.user?.email}（${session.user?.role === "admin" ? "管理员" : "学生"}）`
                    : "当前为本地学习空间。"}
                </p>
                <label className="field-label">
                  显示名称
                  <input
                    className="text-input"
                    value={name}
                    maxLength={16}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <button
                  className="btn primary"
                  onClick={async () => {
                    const next = name.trim() || "学习者";
                    try {
                      await session.updateName(next);
                      setName(next);
                      setModal("");
                      notify("显示名称已保存");
                    } catch {
                      notify("名称保存失败，请检查后端连接");
                    }
                  }}
                >
                  保存设置
                </button>
                {!session.serverMode && (
                  <details className="advanced-connection"><summary>高级连接选项</summary><button className="btn" onClick={session.switchToServer}>切换到服务器模式</button></details>
                )}
                {session.serverMode && (
                  <button
                    className="btn"
                    style={{ marginTop: 10, width: "100%" }}
                    onClick={() => void session.logout()}
                  >
                    <LogOut size={15} />
                    退出登录
                  </button>
                )}
                <button className="btn" onClick={() => {setModal(""); navigate("archive");}}>管理学习存档</button>
              </>
            )}
            {(modal === "help" || modal === "profile") && <DiagnosticsPanel />}
          </section>
        </div>
      )}
    </WorkbenchShell>
    </StudyGuideProvider>
  );
}
