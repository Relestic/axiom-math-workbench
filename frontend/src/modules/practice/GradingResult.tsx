import { Check, X } from "lucide-react";
import { MathText } from "../../components/Math";
import { useAppData } from "../../app/DataProvider";
import { Recovery } from "../../components/Recovery";
import type { Attempt, AttemptFeedback } from "../../domain/types";
import { useOperation } from "../../lib/useOperation";
import { useStudyTarget } from "../guidance/StudyGuide";
import { assessment } from "./submission";

const notes: Record<string, string> = {
  structural: "结构分检查关键步骤是否出现。证明是否严谨，仍需结合完整推理复核。",
  symbolic: "符号检查只验证最终表达式。请对照解答自行核对中间步骤。",
  source_text: "原文填空只核对文字，忽略空格和换行。等义表述请对照教材自行复核。",
};

function outcome(feedback: AttemptFeedback) {
  if (feedback.correct === true) return { score: "correct", badge: "green", label: "自动批改通过" };
  if (feedback.correct === false) return { score: "wrong", badge: "rose", label: "答案需要订正" };
  return {
    score: "structural",
    badge: "purple",
    label: typeof feedback.score === "number" ? "结构批改" : "已保存，待人工复核",
  };
}

function CheckAnswer({ attempt, solution }: { attempt: Attempt; solution: string[] }) {
  const { rateAttempt } = useAppData();
  const task = useOperation("answer.rate");
  const understood = attempt.selfRating === "understood";
  return (
    <div className="grading-self">
      {!!solution.length && (
        <details>
          <summary>对照参考解答</summary>
          <ol>
            {solution.map((step, index) => (
              <li key={index}>
                <MathText>{step}</MathText>
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="study-controls">
        <button
          type="button"
          className="btn"
          disabled={task.busy || understood}
          onClick={() => void task.run(() => rateAttempt(attempt.id, "understood"))}
        >
          已核对，已理解
        </button>
        <button
          type="button"
          className="btn"
          disabled={task.busy || attempt.selfRating === "revisit"}
          onClick={() => void task.run(() => rateAttempt(attempt.id, "revisit"))}
        >
          标记为待复习
        </button>
      </div>
      {task.error && <Recovery title="自评未保存" message={task.error} dismiss={task.cancel} />}
    </div>
  );
}

export function GradingResult({ attempt, solution }: { attempt: Attempt; solution: string[] }) {
  const feedbackPanel = useStudyTarget<HTMLElement>("grade");
  const feedback = attempt.feedback ?? {};
  const state = assessment(attempt);
  const result = outcome(feedback);
  if (state === "self") result.label = attempt.selfRating === "understood" ? "已自行核对" : "已标记待复习";
  if (state === "reviewed") result.label = "已完成 AI 讲评";
  const scope = feedback.grading_scope ?? "";
  const observations = feedback.observations?.filter(
    (item) =>
      !item.type?.startsWith("criterion_") &&
      item.type !== "symbolic_check" &&
      item.type !== "symbolic_mismatch",
  );

  return (
    <section
      ref={feedbackPanel}
      className="grading-result"
      aria-label="批改结果"
      role="status"
      tabIndex={-1}
    >
      <div className="grading-result-head">
        {typeof feedback.score === "number" && (
          <div className={"grading-score " + result.score}>
            <strong>{feedback.score}</strong>
            <span>/ 100</span>
          </div>
        )}
        <div className="grading-result-copy">
          <span className={"badge " + result.badge}>{result.label}</span>
          <p>
            <MathText>
              {state === "reviewed"
                ? "请查看下方的逐步审阅。"
                : feedback.summary || (feedback.correct ? "最终答案与参考结果等价。" : "已记录本次作答。")}
            </MathText>
          </p>
        </div>
      </div>
      {!!feedback.criteria?.length && (
        <ul className="grading-criteria">
          {feedback.criteria.map((criterion) => (
            <li key={criterion.id} className={criterion.met ? "met" : "missing"}>
              <span className="criterion-icon">
                {criterion.met ? <Check size={13} /> : <X size={13} />}
              </span>
              <span>
                <MathText>{criterion.label}</MathText>
              </span>
              <em>{criterion.weight} 分</em>
            </li>
          ))}
        </ul>
      )}
      {feedback.reference_answer && (
        <div className="grading-reference">
          {scope === "source_text" ? "原文答案" : "参考最终结果"}
          <code>
            <MathText>{feedback.reference_answer}</MathText>
          </code>
        </div>
      )}
      {observations?.map((item, index) => (
        <div className="grading-observation" key={index}>
          · <MathText>{item.message ?? ""}</MathText>
        </div>
      ))}
      <div className="grading-caveat">{notes[scope] ?? "请结合完整解答和教师反馈复核。"}</div>
      {(state === "pending" || state === "self") && <CheckAnswer attempt={attempt} solution={solution} />}
    </section>
  );
}
