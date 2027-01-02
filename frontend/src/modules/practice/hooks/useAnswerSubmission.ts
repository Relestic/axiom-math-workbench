import { useRef, useState } from "react";
import { useAppData } from "../../../app/DataProvider";
import { useOperation } from "../../../lib/useOperation";
import { currentSubmission, readDraft, writeDraft } from "../submission";

type Assistance = { hint: boolean; solution: boolean };

function readAssistance(id: string): Assistance {
  try {
    const value = JSON.parse(localStorage.getItem("axiom-assistance-" + id) || "{}");
    return { hint: value?.hint === true, solution: value?.solution === true };
  } catch {
    return { hint: false, solution: false };
  }
}

// ExerciseWorkspace is keyed by exercise id. Changing questions discards only
// this request, never the saved answer or feedback for any other exercise.
export function useAnswerSubmission(id: string, notify: (text: string) => void) {
  const { data, submitAttempt } = useAppData();
  const request = useOperation("answer.submit");
  const requestKey = useRef("");
  const [answer, setAnswer] = useState(
    () => readDraft(id) ?? currentSubmission(data.attempts, id)?.answer ?? "",
  );
  const [persisted, setPersisted] = useState(true);
  const [assistance, setAssistance] = useState(() => readAssistance(id));
  const lastAttempt = currentSubmission(data.attempts, id, answer);

  function recordAssistance(kind: keyof Assistance) {
    const next = { ...assistance, [kind]: true };
    setAssistance(next);
    try {
      localStorage.setItem("axiom-assistance-" + id, JSON.stringify(next));
    } catch {
      /* This session still records the opened hint or solution. */
    }
  }

  function updateAnswer(text: string) {
    if (request.busy) return;
    setAnswer(text);
    setPersisted(writeDraft(id, text));
    requestKey.current = "";
    request.setError("");
  }

  function submit() {
    if (lastAttempt || !answer.trim() || request.busy) return;
    // The server may have committed before a lost reply. Retries for this
    // draft must reuse its original key until the learner edits the answer.
    const idempotencyKey = (requestKey.current ||= crypto.randomUUID());
    void request.run(
      (signal) =>
        submitAttempt({
          exerciseId: id,
          idempotencyKey,
          signal,
          answer: answer.trim(),
          hintsUsed: assistance.hint ? 1 : 0,
          solutionViewed: assistance.solution,
        }),
      (attempt) => {
        const score = attempt.feedback?.score;
        notify(
          typeof score === "number"
            ? `已批改：${score} / 100`
            : attempt.feedback?.summary || "作答已保存，可前往复盘自评。",
        );
        requestAnimationFrame(() => {
          const result = document.querySelector<HTMLElement>(
            "#desk-pane-exercises:not([hidden]) .grading-result",
          );
          result?.focus({ preventScroll: true });
          result?.scrollIntoView({ block: "nearest" });
        });
      },
    );
  }

  return {
    answer,
    updateAnswer,
    persisted,
    lastAttempt,
    recordAssistance,
    submit,
    saving: request.busy,
    error: request.error,
    cancel: request.cancel,
  };
}
