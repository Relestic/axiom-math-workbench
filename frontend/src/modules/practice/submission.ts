import type { Attempt } from "../../domain/types";
import { describeError, journal } from "../diagnostics/journal";

export function assessment(attempt: Attempt) {
  if (typeof attempt.feedback?.score === "number" || attempt.feedback?.status === "auto_checked")
    return "graded";
  if (attempt.aiReview) return "reviewed";
  if (attempt.selfRating === "understood" || attempt.selfRating === "revisit") return "self";
  return "pending";
}

// Attempts arrive newest first. A deliberately cleared draft ("") is different
// from a new device with no saved draft (null).
export function currentSubmission(attempts: Attempt[], id: string, draft?: string | null) {
  const latest = attempts.find((item) => item.exerciseId === id);
  if (!latest || (draft != null && latest.answer.trim() !== draft.trim())) return;
  return latest;
}

const drafts = new Map<string, string>();
const event = "axiom:answer-draft";

export function readDraft(id: string) {
  if (drafts.has(id)) return drafts.get(id)!;
  try {
    return localStorage.getItem("axiom-draft-" + id);
  } catch {
    return null;
  }
}

export function writeDraft(id: string, answer: string) {
  let persisted = true;
  try {
    localStorage.setItem("axiom-draft-" + id, answer);
    drafts.delete(id);
  } catch (cause) {
    if (!drafts.has(id)) journal.record("answer.draft", "error", describeError(cause));
    drafts.set(id, answer);
    persisted = false;
  }
  window.dispatchEvent(new Event(event));
  return persisted;
}

export function subscribeToDrafts(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}
