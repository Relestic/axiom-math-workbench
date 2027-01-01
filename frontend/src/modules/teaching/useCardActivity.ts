import { useCallback, useSyncExternalStore } from "react";
import { useOperation } from "../../lib/useOperation";

// A desk has independent controls for the same card. Reserve one generation
// at a time so a dwell timer cannot race a manual drawing or question.
const active = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish() {
  listeners.forEach((listener) => listener());
}

export function useCardActivity(id: string) {
  const busy = useSyncExternalStore(subscribe, () => active.has(id));
  const acquire = useCallback(() => {
    if (active.has(id)) return null;
    active.add(id);
    publish();
    return () => {
      active.delete(id);
      publish();
    };
  }, [id]);
  return { busy, acquire };
}

// All manual card actions have the same cancellation and cleanup rules.
// A rejected, aborted or unmounted action must also release its reservation.
export function useCardGeneration(id: string) {
  const task = useOperation();
  const activity = useCardActivity(id);
  function run<T>(work: (signal: AbortSignal) => Promise<T>, accept?: (value: T) => void) {
    const release = activity.acquire();
    if (release) void task.run(work, accept).finally(release);
  }
  return { ...task, run, disabled: activity.busy };
}
