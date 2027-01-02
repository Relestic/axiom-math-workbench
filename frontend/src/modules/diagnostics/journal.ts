import { z } from "zod";
import { normalizeRoute } from "../../navigation";
import { isEndpoint } from "./endpoints";

const storageKey = "axiom:diagnostics:v1";
export const eventLimit = 200;

export const actionLabels = {
  "app.start": "启动工作台",
  "page.view": "切换页面",
  "runtime.error": "运行时异常",
  "runtime.rejection": "异步异常",
  "runtime.resource": "加载页面资源",
  "runtime.render": "渲染界面",
  "connection.online": "恢复网络",
  "connection.offline": "网络离线",
  http: "接口请求",
  "catalog.refresh": "加载本机题库",
  "book.upload": "读取教材",
  "book.read": "查看教材",
  "book.manage": "管理教材",
  "book.analyze": "分析教材",
  "proof.generate": "生成推导",
  "visual.create": "创建图像",
  "visual.edit": "修改图像",
  "visual.render": "绘制图像",
  "exercise.create": "创建习题",
  "exercise.help": "查看解题帮助",
  "exercise.variant": "生成错题变式",
  "exercise.parameter": "切换参数题",
  "exercise.generated": "打开生成题",
  "answer.submit": "提交批改",
  "answer.rate": "保存自评",
  "answer.draft": "保存草稿",
  "companion.reply": "伴学问答",
  "recovery.retry": "重试操作",
} as const;
export type Action = keyof typeof actionLabels;

const errorTypes = z.enum([
  "Error",
  "ApiError",
  "AbortError",
  "TimeoutError",
  "TypeError",
  "SyntaxError",
  "ReferenceError",
  "RangeError",
  "QuotaExceededError",
  "SecurityError",
  "ZodError",
  "ChunkLoadError",
  "NetworkError",
  "InvalidPDFException",
  "PasswordException",
  "InvalidFileType",
  "EmptyFile",
  "FileTooLarge",
  "InvalidResponse",
  "InvalidVisual",
  "WorkspaceChanged",
  "ActionRejected",
]);

const errorCodes = z.enum([
  "bad_request",
  "invalid_json",
  "unauthorized",
  "forbidden",
  "not_found",
  "method_not_allowed",
  "conflict",
  "payload_too_large",
  "unsupported_media_type",
  "unprocessable",
  "rate_limited",
  "internal",
  "service_unavailable",
  "upstream_error",
]);

// The same allowlist is applied to live events and untrusted sessionStorage.
// No free-form message, object dump, raw stack or URL is accepted.
const duration = z.number().min(0).max(604_800_000).optional().catch(undefined);
const entry = z.object({
  at: z.iso.datetime(),
  page: z
    .string()
    .refine((value) => normalizeRoute(value) === value)
    .optional()
    .catch(undefined),
  action: z.enum(Object.keys(actionLabels) as Action[]),
  outcome: z.enum(["pending", "ok", "error", "cancelled", "interrupted"]),
  mode: z.enum(["local", "ai", "manual"]).optional().catch(undefined),
  endpoint: z.string().refine(isEndpoint).optional().catch(undefined),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]).optional().catch(undefined),
  status: z.number().int().min(100).max(599).optional().catch(undefined),
  requestId: z
    .string()
    .regex(/^[\da-f]{32}$/i)
    .optional()
    .catch(undefined),
  elapsedMs: duration,
  serverMs: duration,
  serverFault: z
    .string()
    .regex(/^app(?:\.[a-z_][a-z_0-9]{0,59}){1,5}:\d{1,7}$/)
    .optional()
    .catch(undefined),
  errorCode: errorCodes.optional().catch(undefined),
  errorType: errorTypes.optional().catch(undefined),
  frame: z
    .string()
    .regex(/^[\w-]{8}:\d{1,8}:\d{1,9}$/)
    .optional()
    .catch(undefined),
});
export type LogEvent = z.infer<typeof entry>;
type Result = "ok" | "error" | "cancelled";
type Fields = Omit<LogEvent, "at" | "page" | "outcome" | "action" | "method" | "errorCode"> & {
  method?: string;
  errorCode?: string;
};

export function describeError(cause: unknown): Pick<LogEvent, "errorType" | "frame"> {
  try {
    const error = cause instanceof Error || cause instanceof DOMException ? cause : undefined;
    const errorType = errorTypes.safeParse(error?.name).data ?? "Error";
    const location = error?.stack?.match(/\/assets\/[\w.-]+-([\w-]{8})\.js:(\d{1,8}):(\d{1,9})\b/);
    if (location) return { errorType, frame: location.slice(1).join(":") };
    return { errorType };
  } catch {
    return { errorType: "Error" };
  }
}

function getStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function restore(storage?: Store): LogEvent[] {
  try {
    const json = storage?.getItem(storageKey);
    if (!json || json.length > 250_000) return [];
    const raw: unknown = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    const entries: LogEvent[] = [];
    for (const value of raw.slice(-eventLimit)) {
      const event = entry.safeParse(value);
      if (!event.success) continue;
      if (event.data.outcome === "pending") event.data.outcome = "interrupted";
      entries.push(event.data);
    }
    return entries;
  } catch {
    return [];
  }
}

export function createJournal(storage = getStorage()) {
  let events = restore(storage);
  let persisted = !!storage;
  const listeners = new Set<() => void>();

  function publish(next: LogEvent[]) {
    events = next;
    try {
      if (events.length) storage?.setItem(storageKey, JSON.stringify(events));
      else storage?.removeItem(storageKey);
      persisted = !!storage;
    } catch {
      // Keep the in-memory history usable when storage is full or disabled.
      persisted = false;
    }
    listeners.forEach((listener) => listener());
  }

  function append(action: Action, outcome: Result | "pending", fields: Fields) {
    const page = typeof location === "undefined" ? undefined : normalizeRoute(location.hash.slice(1));
    const parsed = entry.safeParse({ ...fields, action, outcome, at: new Date().toISOString(), page });
    if (!parsed.success) return;
    publish([...events.slice(1 - eventLimit), parsed.data]);
    return parsed.data;
  }

  function begin(action: Action, fields: Fields = {}) {
    const start = performance.now();
    const pending = append(action, "pending", fields);
    return (outcome: Result, details: Fields = {}) => {
      // A completion must not reinsert a cleared, expired or already finished event.
      if (!pending || !events.includes(pending)) return;
      const result = entry.safeParse({
        ...pending,
        ...details,
        outcome,
        elapsedMs: Math.round(performance.now() - start),
      });
      if (result.success) publish(events.map((event) => (event === pending ? result.data : event)));
    };
  }

  return {
    begin,
    record(action: Action, outcome: Result = "ok", fields: Fields = {}) {
      append(action, outcome, fields);
    },
    getSnapshot: () => events,
    get persisted() {
      return persisted;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => publish([]),
  };
}

export const journal = createJournal();
