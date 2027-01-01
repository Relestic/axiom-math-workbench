/** Report actionable errors without displaying a stack trace or a model payload. */
export function operationMessage(cause: unknown, fallback = "操作未完成，请重试。"): string {
  if (cause instanceof Error) {
    if (cause.name === "TimeoutError") return "等待超时。请检查服务连接后重试。";
    if (cause.name === "AbortError") return "操作已取消。";
    if (cause.name === "ZodError" || cause instanceof SyntaxError) {
      return "返回的内容格式不正确，已保留原有内容。";
    }
    if (cause instanceof TypeError) return "无法连接工作台。请确认本地服务仍在运行，然后重试。";
    if (cause.message && cause.message.length <= 300) return cause.message;
  }
  return fallback;
}

export function withDeadline(signal: AbortSignal | undefined, ms: number) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
