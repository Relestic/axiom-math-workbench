import { useCallback, useEffect, useRef, useState } from "react";
import { operationMessage } from "./operation";

// Only the currently mounted operation may publish results. Cancellation also
// invalidates work such as PDF decoding which may finish after fetch aborts.
export function useOperation() {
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

  const run = useCallback(async function run<T>(
    work: (signal: AbortSignal) => Promise<T>,
    accept?: (result: T) => void,
  ) {
    if (current.current) return;
    const request = new AbortController();
    current.current = request;
    setBusy(true);
    setError("");
    try {
      const result = await work(request.signal);
      if (current.current === request) accept?.(result);
    } catch (cause) {
      if (current.current === request) setError(operationMessage(cause));
    } finally {
      if (current.current === request) {
        current.current = null;
        setBusy(false);
      }
    }
  }, []);

  return { run, busy, error, cancel, setError };
}
