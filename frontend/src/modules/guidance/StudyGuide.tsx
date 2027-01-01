import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ClipboardCheck,
  FileSearch,
  FileUp,
  ListChecks,
  ChartSpline,
} from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { useExerciseSelection } from "../practice/selection";
import { currentSubmission, readDraft, subscribeToDrafts } from "../practice/submission";
import { readCardEdits, type Board } from "../visualization/cardVisual";
import { studyMaterial, studyPath, steps, type Step, type StudyPath } from "./studyPath";
import "./guide.css";

type Navigation = {
  path: StudyPath;
  chooseBook: (bookId: string, cardId?: string) => void;
  go: (step: Step, openPane?: (pane: string) => void) => void;
  target: Step | null;
  clearTarget: () => void;
};

const GuideContext = createContext<Navigation | null>(null);
const bookKey = "axiom-study-book";

function lastBook() {
  try {
    return localStorage.getItem(bookKey) || "";
  } catch {
    return "";
  }
}

type StudySelection = { bookId?: string; cardId?: string; board?: Board };

export function useCurrentPath({ bookId, cardId, board }: StudySelection = {}) {
  const { data, localBooks, selectedConceptId } = useAppData();
  const material = {
    books: localBooks,
    units: data.units,
    preferredBookId: bookId,
    selectedCardId: cardId ?? selectedConceptId,
  };
  const { card } = studyMaterial(material);
  const selectedExerciseId = useExerciseSelection(card?.id ?? "");
  const input = {
    ...material,
    exercises: data.exercises,
    attempts: data.attempts,
    selectedExerciseId,
    editedBoard: board ?? (card ? readCardEdits(card.id, false).board : undefined),
  };
  const path = studyPath(input);
  // Only invalidate the guide when the answer stops (or starts) matching the
  // last submission. Keystrokes should not re-render the entire workstation.
  const id = path.submitted?.exerciseId;
  const changed = useSyncExternalStore(
    subscribeToDrafts,
    () => !!id && !currentSubmission(data.attempts, id, readDraft(id)),
  );
  return changed && id ? studyPath({ ...input, draft: readDraft(id) }) : path;
}

export function StudyGuideProvider({
  children,
  navigate,
  desk,
}: {
  children: ReactNode;
  navigate: (route: string) => void;
  desk: boolean;
}) {
  const { selectedConceptId, selectConcept } = useAppData();
  // Previewing an extraction is separate from opening a lesson. The atlas
  // must continue to point at the last lesson actually studied.
  const [preview, setPreview] = useState<StudySelection>(() => ({ bookId: lastBook() }));
  const chooseBook = useCallback((bookId: string, cardId?: string) => {
    setPreview((current) => {
      if (current.bookId === bookId && (!cardId || current.cardId === cardId)) return current;
      return { bookId, cardId };
    });
  }, []);
  const [target, setTarget] = useState<Step | null>(null);
  const path = useCurrentPath(desk ? undefined : preview);
  const selectedBookId = path.card?.id === selectedConceptId ? path.book?.id : undefined;

  useEffect(() => {
    if (desk && selectedBookId) chooseBook(selectedBookId, selectedConceptId);
  }, [desk, selectedBookId, selectedConceptId, chooseBook]);

  useEffect(() => {
    if (!preview.bookId) return;
    try {
      localStorage.setItem(bookKey, preview.bookId);
    } catch {
      /* Derive from catalog on reload. */
    }
  }, [preview.bookId]);

  function go(step: Step, openPane = navigate) {
    if (!path.available[step]) return;
    setTarget(step === "visual" && path.board ? null : step);
    if (step === "upload" || step === "analyze") {
      if (path.book) chooseBook(path.book.id);
      navigate("books");
      return;
    }
    if (path.card && path.card.id !== selectedConceptId) selectConcept(path.card.id);
    openPane(step === "visual" ? (path.board ?? "textbook") : "exercises");
  }

  return (
    <GuideContext.Provider value={{ path, chooseBook, go, target, clearTarget: () => setTarget(null) }}>
      {children}
    </GuideContext.Provider>
  );
}

export function useStudyGuide() {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error("StudyGuideProvider is missing");
  return guide;
}

// Each destination announces itself after it mounts. A lazy-loaded pane may
// arrive well after the frame in which the learner clicked the step bar.
export function useStudyTarget<T extends HTMLElement>(step?: Step) {
  const { target, clearTarget } = useStudyGuide();
  const ref = useRef<T>(null);
  useEffect(() => {
    const node = ref.current;
    if (step !== target || !node || node.closest("[hidden]") || node.matches(":disabled")) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
    clearTarget();
  }, [target, step, clearTarget]);
  return ref;
}

const icons = {
  upload: FileUp,
  analyze: FileSearch,
  visual: ChartSpline,
  practice: ListChecks,
  grade: ClipboardCheck,
};

export function StudySteps({
  path,
  current = path.next,
  go,
}: {
  path: StudyPath;
  current?: Step;
  go: (step: Step) => void;
}) {
  return (
    <nav className="study-steps" aria-label="教材学习流程">
      {steps.map(([id, label], index) => {
        const Icon = path.done[id] ? Check : icons[id];
        return (
          <button
            type="button"
            key={id}
            disabled={!path.available[id]}
            data-done={path.done[id]}
            aria-current={current === id ? "step" : undefined}
            aria-label={`第 ${index + 1} 步 ${label}${path.done[id] ? "，已完成" : ""}`}
            onClick={() => go(id)}
          >
            <span className="study-marker">
              <Icon size={17} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="study-step-copy">
              <small>0{index + 1}</small>
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

const nextCopy: Record<Step, [string, string, string]> = {
  upload: ["从一本教材开始", "选择一份 PDF，逐步把课本里的知识点变成图像和练习。", "上传教材"],
  analyze: ["选一段内容来学", "选好页码，提取学习卡片。文字版 PDF 可直接在本机分析。", "去分析教材"],
  visual: ["让知识点看得见", "从卡片提取函数绘图，或把文字整理成要点图。", "去创建图像"],
  practice: ["把观察变成练习", "配图已就绪，为当前卡片创建一道习题。", "去创建习题"],
  grade: ["写下你的答案", "提交后查看批改反馈，回到教材核对关键步骤。", "继续作答"],
};

export function DashboardGuide() {
  const { path, go } = useStudyGuide();
  const [title, detail, action] = path.complete
    ? ["本轮已完成", "可以回看批改结果，订正答案或再练一道。", "查看批改"]
    : path.next === "grade" && path.submitted
      ? ["作答已保存，待核对", "这道题还没有可确认的判分结果。请对照解答自行核对。", "去核对答案"]
      : nextCopy[path.next];
  return (
    <section className="study-home card" aria-label="教材学习">
      <div className="study-home-head">
        <div>
          <span className="study-kicker">
            <BookOpenCheck size={15} /> 教材学习
            {path.book && (
              <span>
                《{path.book.title}》{path.card && " · " + path.card.title}
              </span>
            )}
          </span>
          <h2>{title}</h2>
          <p>{detail}</p>
        </div>
        <div className="study-home-actions">
          <button className="btn primary" type="button" onClick={() => go(path.next)}>
            {action} <ArrowRight size={16} />
          </button>
          {path.book && (
            <button className="text-button" onClick={() => go("upload")}>
              上传教材
            </button>
          )}
        </div>
      </div>
      <StudySteps path={path} go={go} />
    </section>
  );
}
