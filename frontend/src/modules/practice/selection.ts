import { useSyncExternalStore } from "react";
import { variantCode } from "./review";
import { journal } from "../diagnostics/journal";
import type { Exercise } from "../../domain/types";

const temporary = new Map<string, string>();
const selectionKey = (topic: string) => "axiom-exercise-variant-" + topic;
const isSelection = (value: string) => /^[2-5]$/.test(value) || variantCode.test(value);

export function isGeneratedExercise(exercise: Exercise) {
  return exercise.source === "ai-variant" || exercise.source === "textbook-exercise";
}

export function exerciseSelectionValue(exercise: Exercise) {
  return isGeneratedExercise(exercise) ? exercise.id : String(exercise.coefficient);
}

function subscribe(listener: () => void) {
  window.addEventListener("axiom:exercise-selection", listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener("axiom:exercise-selection", listener);
    window.removeEventListener("storage", listener);
  };
}

function writeSelection(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    temporary.delete(key);
  } catch {
    temporary.set(key, value);
  }
}

function readSelection(key: string) {
  try {
    const value = temporary.get(key) ?? localStorage.getItem(key);
    return value && isSelection(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function selectExercise(topic: string, value: string) {
  if (!isSelection(value)) return;
  const key = selectionKey(topic);
  const previous = readSelection(key);
  // Only crossing between generated and parameter questions changes the
  // return target. Cycling through more parameters must leave it intact.
  if (previous && variantCode.test(previous) !== variantCode.test(value)) {
    writeSelection(key + ".alternate", previous);
  }
  writeSelection(key, value);
  journal.record(variantCode.test(value) ? "exercise.generated" : "exercise.parameter");
  window.dispatchEvent(new Event("axiom:exercise-selection"));
}

export function useExerciseSelection(topic: string) {
  return useSyncExternalStore(subscribe, () => readSelection(selectionKey(topic)) ?? "2");
}

export function useAlternateExerciseSelection(topic: string) {
  return useSyncExternalStore(subscribe, () => readSelection(selectionKey(topic) + ".alternate"));
}
