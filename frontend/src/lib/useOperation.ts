import { useCallback, useEffect, useRef, useState } from "react";
import { operationMessage } from "./operation";
import { describeError, journal, type Action, type LogEvent } from "../modules/diagnostics/journal";

// Only the currently mounted operation may publish results. Cancellation also
// invalidates work such as PDF decoding which may finish after fetch aborts.
export function useOperation(action?: Action) {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setBusy(false);
    setError("");
  }, []);

  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );

  const run = useCallback(
    async function run<T>(
      work: (signal: AbortSignal) => Promise<T>,
      accept?: (result: T) => void,
      mode?: LogEvent["mode"],
    ) {
      if (current.current) return;
      const request = new AbortController();
      const finish = action && journal.begin(action, { mode });
      const onCancel = () => finish?.("cancelled");
      request.signal.addEventListener("abort", onCancel, { once: true });
      current.current = request;
      setBusy(true);
      setError("");
      try {
        const result = await work(request.signal);
        if (current.current === request) accept?.(result);
        finish?.("ok");
      } catch (cause) {
        finish?.("error", describeError(cause));
        if (current.current === request) setError(operationMessage(cause));
      } finally {
        request.signal.removeEventListener("abort", onCancel);
        if (current.current === request) {
          current.current = null;
          setBusy(false);
        }
      }
    },
    [action],
  );

  return { run, busy, error, cancel, setError };
}
