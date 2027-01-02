import { Recovery } from "../../components/Recovery";
import { useOperation } from "../../lib/useOperation";
import { useAppData } from "../../app/DataProvider";
import { MathText } from "../../components/Math";
import type { Attempt } from "../../domain/types";
import { useAIConnection } from "../ai/connection";
import { configureAIMessage } from "../ai/models";
import { generateLocalVariant } from "./api";
import { explainAttempt } from "./review";
import { selectExercise } from "./selection";

export function AttemptInsights({
  attempt,
  navigate,
}: {
  attempt: Attempt;
  navigate: (to: string) => void;
}) {
  const { refreshLocal, selectConcept } = useAppData();
  const { status } = useAIConnection();
  const task = useOperation("exercise.variant");
  const review = attempt.aiReview;
  function generate() {
    if (!status?.configured) {
      task.setError(configureAIMessage);
      return;
    }
    if (!attempt.feedback) {
      task.setError("请先在本机工作台重新提交这条旧作答，再生成针对它的变式题。");
      return;
    }
    const focus = review?.error_focus || attempt.feedback.missing_steps?.[0];
    void task.run(
      async (signal) => {
        const result = await generateLocalVariant(attempt.id, focus, signal);
        if (!result?.code) throw new Error("没有收到有效的变式题。");
        await refreshLocal();
        return result.code;
      },
      (code) => {
        selectConcept(attempt.topicId);
        selectExercise(attempt.topicId, code);
        navigate("exercises");
      },
    );
  }
  function explain() {
    window.dispatchEvent(
      new CustomEvent("axiom:explain-attempt", {
        detail: {
          content: explainAttempt(attempt),
          reviewed: !!review,
          title: attempt.title,
        },
      }),
    );
  }
  return (
    <section className="attempt-insights" aria-label="作答讲评">
      {review && (
        <>
          <h4>AI 逐步审阅</h4>
          <MathText>{review.summary}</MathText>
          <ol>
            {review.steps.map((step, i) => (
              <li key={i}>
                <strong>
                  <MathText>{step.step}</MathText>
                </strong>
                <p>
                  <MathText>{step.assessment}</MathText>
                </p>
                <p>
                  <MathText>{step.suggestion}</MathText>
                </p>
              </li>
            ))}
          </ol>
          <p>
            练习重点 · <MathText>{review.error_focus}</MathText>
          </p>
        </>
      )}
      {attempt.feedback?.ai_review_notice && <p role="status">{attempt.feedback.ai_review_notice}</p>}
      <div className="button-row">
        <button type="button" className="btn" onClick={explain}>
          让小刻讲讲错在哪
        </button>
        {task.busy ? (
          <button type="button" className="btn" onClick={task.cancel}>
            停止等待变式题
          </button>
        ) : (
          <button type="button" className="btn" onClick={generate}>
            针对这个薄弱点再出一道变式题
          </button>
        )}
      </div>
      {task.error && (
        <Recovery
          title="变式题未生成"
          message={task.error}
          retry={status?.configured && attempt.feedback ? generate : undefined}
          retryLabel="重试出题"
          dismiss={task.cancel}
        />
      )}
    </section>
  );
}
