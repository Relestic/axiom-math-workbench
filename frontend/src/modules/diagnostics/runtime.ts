import { version } from "../../../package.json";
import { normalizeRoute } from "../../navigation";
import { actionLabels, describeError, journal } from "./journal";

type Context = {
  mode?: "local" | "server";
  aiProvider?: "codex" | "deepseek" | "openai";
  aiConfigured?: boolean;
};
const context: Context = {};

export function setDiagnosticContext(serverMode: boolean, provider?: string, configured?: boolean) {
  context.mode = serverMode ? "server" : "local";
  context.aiProvider =
    provider === "codex" || provider === "deepseek" || provider === "openai" ? provider : undefined;
  context.aiConfigured = typeof configured === "boolean" ? configured : undefined;
}

// Install once at boot, outside React's development double mount. Do not replace
// console or window.fetch: either may carry lesson content or credentials.
export function installDiagnostics() {
  journal.record("app.start");
  function onError(event: Event) {
    if (event instanceof ErrorEvent) {
      journal.record("runtime.error", "error", describeError(event.error));
    } else if (event.target instanceof HTMLScriptElement || event.target instanceof HTMLLinkElement) {
      journal.record("runtime.resource", "error");
    }
  }
  function onRejection(event: PromiseRejectionEvent) {
    const failure = describeError(event.reason);
    journal.record(
      "runtime.rejection",
      failure.errorType === "AbortError" ? "cancelled" : "error",
      failure,
    );
  }
  const offline = () => journal.record("connection.offline");
  const online = () => journal.record("connection.online");
  window.addEventListener("error", onError, true);
  window.addEventListener("unhandledrejection", onRejection);
  window.addEventListener("offline", offline);
  window.addEventListener("online", online);
  return () => {
    window.removeEventListener("error", onError, true);
    window.removeEventListener("unhandledrejection", onRejection);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", online);
  };
}

function environment() {
  const ua = navigator.userAgent;
  const browser =
    ua.match(/(?:Edg|Firefox|FxiOS|OPR)\/\d+/)?.[0] ??
    ua.match(/(?:Chrome|CriOS|Version)\/\d+/)?.[0].replace("Version/", "Safari/") ??
    "other";
  const platform = ua.match(/Windows|Android|iPhone|iPad|Macintosh|Linux/)?.[0] ?? "other";
  const build = import.meta.url.match(/\/assets\/index-([\w-]{8})\.js$/)?.[1] ?? "development";
  return {
    version,
    build,
    ...context,
    browser,
    platform,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    online: navigator.onLine,
    page: normalizeRoute(location.hash.slice(1)),
    timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
    storage: journal.persisted ? "session" : "memory",
  };
}

export function diagnosticReport() {
  const events = journal.getSnapshot();
  const exportedAt = new Date().toISOString();
  return {
    format: "axiom-diagnostics/v1",
    exportedAt,
    environment: environment(),
    summary: {
      total: events.length,
      errors: events.filter((event) => event.outcome === "error").length,
      pending: events.filter((event) => event.outcome === "pending").length,
      cancelled: events.filter((event) => event.outcome === "cancelled").length,
      interrupted: events.filter((event) => event.outcome === "interrupted").length,
    },
    events: events.map((event) => ({ ...event, label: actionLabels[event.action] })),
  };
}

export function reportText() {
  return JSON.stringify(diagnosticReport(), null, 2);
}

export function downloadReport(text: string) {
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download =
      "axiom-diagnostics-" + new Date().toISOString().slice(0, 19).replaceAll(":", "-") + ".json";
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
