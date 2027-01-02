import { useState } from "react";
import { Bookmark, CheckCircle2, Eye, Lightbulb } from "lucide-react";
import { useAppData } from "../../app/DataProvider";
import { MathText } from "../../components/Math";
import { Recovery } from "../../components/Recovery";
import type { Exercise } from "../../domain/types";
import { useOperation } from "../../lib/useOperation";

type Help = "hint" | "solution";

export function ExerciseHelp({
  exercise,
  answer,
  record,
  saveNote,
}: {
  exercise: Exercise;
  answer: string;
  record: (kind: Help) => void;
  saveNote: (text: string) => void;
}) {
  const { loadHint, loadSolution } = useAppData();
  const request = useOperation("exercise.help");
  const [hint, setHint] = useState("");
  const [solution, setSolution] = useState<string[]>([]);
  const [kind, setKind] = useState<Help>("hint");
  const fromModel =
    exercise.provenance?.model !== "local" &&
    (exercise.source === "ai-variant" || exercise.source === "textbook-exercise");

  function reveal(part: Help) {
    if (part === "hint" && hint) return setHint("");
    if (part === "solution" && solution.length) return setSolution([]);
    record(part);
    setKind(part);
    void request.run(
      async () => {
        if (part === "hint") {
          const text = await loadHint(exercise.id);
          if (!text) throw new Error("这道题暂时没有提示，请回到卡片查看原文。");
          return text;
        }
        const steps = await loadSolution(exercise.id);
        if (!steps.length) throw new Error("这道题暂时没有参考解答，请回到卡片查看原文。");
        return steps;
      },
      (result) => (typeof result === "string" ? setHint(result) : setSolution(result)),
    );
  }

  return (
    <>
      <div className="exercise-disclosure">
        <button
          className={"btn " + (hint ? "selected" : "")}
          disabled={request.busy}
          onClick={() => reveal("hint")}
        >
          <Lightbulb size={15} />
          {hint ? "收起提示" : "给我一个提示"}
        </button>
        <button
          className={"btn " + (solution.length ? "selected" : "")}
          disabled={request.busy}
          onClick={() => reveal("solution")}
        >
          <Eye size={15} />
          {solution.length ? "收起完整解答" : "查看完整解答"}
        </button>
        <button
          className="btn"
          onClick={() => saveNote(exercise.title + "\n我的思路：" + (answer || "尚未作答"))}
        >
          <Bookmark size={15} />
          记入笔记
        </button>
      </div>
      {request.error && (
        <Recovery
          title={kind === "hint" ? "提示读取失败" : "解答读取失败"}
          message={request.error}
          retry={() => reveal(kind)}
          dismiss={request.cancel}
        />
      )}
      {hint && (
        <div className="learning-callout exercise-hint">
          <Lightbulb size={18} />
          <span>
            <MathText>{hint}</MathText>
          </span>
        </div>
      )}
      {!!solution.length && (
        <div className="solution-panel">
          <div className="section-title">
            <CheckCircle2 size={18} />
            <h3>完整解答</h3>
            <span className="badge green">{fromModel ? "AI 生成参考解答" : "参考解答"}</span>
          </div>
          <ol>
            {solution.map((text, index) => (
              <li key={index}>
                <MathText>{text}</MathText>
              </li>
            ))}
          </ol>
          <div className="solution-note">
            {exercise.type === "recall"
              ? "请回到原文，结合上下文理解该词的含义。"
              : "请逐步对照参考解答，核对条件、推理和最终结果。其他符合题意的解法也可能成立。"}
          </div>
        </div>
      )}
    </>
  );
}
