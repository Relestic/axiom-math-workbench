import type { Attempt } from "../domain/types";
import { describeError, journal } from "../modules/diagnostics/journal";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import { operationMessage, withDeadline } from "../lib/operation";
import { emptyCatalog, mapLocalCatalog } from "../modules/teaching/localCatalog";

export function useLocalCatalog(enabled: boolean) {
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(enabled);
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const response = await apiFetch<unknown>(
        "/api/v1/local/bootstrap-extras",
        { signal: withDeadline(controller.signal, 20_000) },
        { auth: false },
      );
      if (controller.signal.aborted) return;
      setCatalog(mapLocalCatalog(response));
      setAvailable(true);
      setError("");
    } catch (error) {
      if (controller.signal.aborted) return;
      journal.record("catalog.refresh", "error", describeError(error));
      // Keep both cached data and the workstation identity on transient failures.
      setError(operationMessage(error));
      throw error;
    } finally {
      if (pending.current === controller && !controller.signal.aborted) setLoading(false);
    }
  }, [enabled]);
  useEffect(() => {
    void refresh().catch(() => {
      /* Static preview retains its local lessons. */
    });
    return () => pending.current?.abort();
  }, [refresh]);
  const acceptAttempt = useCallback(
    (attempt: Attempt) => {
      setCatalog((previous) => ({
        ...previous,
        attempts: [attempt, ...previous.attempts.filter((item) => item.id !== attempt.id)],
      }));
      void refresh().catch(() => undefined);
    },
    [refresh],
  );
  return { catalog, available, refresh, acceptAttempt, error, loading };
}
