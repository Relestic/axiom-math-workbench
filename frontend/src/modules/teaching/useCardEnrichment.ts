import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAppData } from "../../app/DataProvider";
import type { CurriculumUnit } from "../../domain/types";
import { useAIConnection } from "../ai/connection";
import { useCardActivity } from "./useCardActivity";
import { operationMessage } from "../../lib/operation";
import { describeError, journal } from "../diagnostics/journal";
import { generateCardExercises, generateCardProof, generateCardVisual } from "./localTextbooks";

const preference = "axiom-auto-enrich";
const steps = [
  ["proof", "证明", generateCardProof, "proof.generate"],
  ["visual", "配图", generateCardVisual, "visual.create"],
  ["exercises", "练习", generateCardExercises, "exercise.create"],
] as const;

function previousFailure(key: string) {
  try {
    return sessionStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function autoEnabled(unit: CurriculumUnit) {
  // Explicitly opting into a local excerpt must not trigger a model request.
  if (unit.method) return false;
  try {
    return localStorage.getItem(preference) !== "false";
  } catch {
    return false;
  }
}

// The desk mounts this hook with a key for the selected local card.
export function useCardEnrichment(unit: CurriculumUnit, hasDrawing: boolean) {
  const { data, refreshLocal } = useAppData();
  const ai = useAIConnection();
  const failureKey = `axiom-enrich-failure-${unit.id}`;
  const { busy: occupied, acquire } = useCardActivity(unit.id);
  const [autoEnrich, setAuto] = useState(() => autoEnabled(unit));
  const [error, setError] = useState(() => previousFailure(failureKey));
  const [stopping, setStopping] = useState(false);
  const cancelled = useRef(false);
  const [busy, setBusy] = useState<"automatic" | "manual" | null>(null);
  const [progress, setProgress] = useState("");
  const [visible, setVisible] = useState(() => !document.hidden);
  const proof = !unit.proofSteps?.length;
  const exercises = !data.exercises.some((item) => item.topicId === unit.id);
  const visual = !hasDrawing;
  const complete = !proof && !exercises && !visual;
  const ready = ai.status?.state === "ready";
  const mounted = useRef(false);
  const running = useRef(false);
  const attempted = useRef(false);
  const latest = useRef({ proof, exercises, visual, autoEnrich, ready });
  useLayoutEffect(() => {
    latest.current = { proof, exercises, visual, autoEnrich, ready };
  });
  useLayoutEffect(() => {
    mounted.current = true;
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", changed);
    };
  }, []);

  const enrich = useCallback(
    async (mode: "automatic" | "manual") => {
      if (running.current || !mounted.current) return;
      if (mode === "automatic") {
        const failure = previousFailure(failureKey);
        if (failure) {
          setError(failure);
          return;
        }
        if (attempted.current || !latest.current.autoEnrich || !latest.current.ready || document.hidden)
          return;
      }
      const release = acquire();
      if (!release) return;
      running.current = true;
      cancelled.current = false;
      setStopping(false);
      setError("");
      attempted.current = true;
      setBusy(mode);
      const failures: string[] = [];
      try {
        for (const [part, label, generate, action] of steps) {
          if (!mounted.current || cancelled.current) break;
          if (
            mode === "automatic" &&
            (!latest.current.autoEnrich || !latest.current.ready || document.hidden)
          ) {
            attempted.current = false;
            break;
          }
          if (!latest.current[part]) continue;
          const finish = journal.begin(action, { mode: "ai" });
          try {
            setProgress(`正在为本卡生成${label}…`);
            await generate(unit.id);
            finish("ok");
          } catch (cause) {
            finish("error", describeError(cause));
            failures.push(label + "：" + operationMessage(cause));
          }
        }
        if (mounted.current) setProgress("正在刷新书桌…");
        await refreshLocal();
      } catch (cause) {
        failures.push(operationMessage(cause, "刷新书桌失败"));
      } finally {
        const failure = failures.join("；");
        release();
        try {
          if (failure) sessionStorage.setItem(failureKey, failure);
          else sessionStorage.removeItem(failureKey);
        } catch {
          /* Retain the in-memory error when storage is unavailable. */
        }
        running.current = false;
        if (mounted.current) {
          setError(failure);
          setBusy(null);
        }
      }
    },
    [unit.id, failureKey, refreshLocal, acquire],
  );

  useEffect(() => {
    if (!autoEnrich || !ready || complete || error || !visible || occupied || attempted.current) return;
    const timer = window.setTimeout(() => void enrich("automatic"), 1500);
    return () => window.clearTimeout(timer);
  }, [autoEnrich, ready, complete, error, visible, occupied, enrich]);

  function toggle(enabled: boolean) {
    setAuto(enabled);
    if (enabled) attempted.current = false;
    if (unit.method) return;
    try {
      localStorage.setItem(preference, String(enabled));
    } catch {
      /* Session only. */
    }
  }

  function dismiss() {
    // Closing an error is not consent to immediately request the model again.
    attempted.current = true;
    setError("");
    try {
      sessionStorage.removeItem(failureKey);
    } catch {
      /* In-memory only. */
    }
  }

  return {
    autoEnrich,
    toggle,
    busy,
    progress,
    disabled: occupied,
    complete,
    error,
    dismiss,
    configured: ai.status?.configured,
    stopping,
    stop: () => {
      cancelled.current = true;
      setStopping(true);
    },
    generate: () => void enrich("manual"),
  };
}
