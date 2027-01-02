import { safeEndpoint } from "./endpoints";
import { describeError, journal } from "./journal";

export { safeEndpoint };

// Keep the caller's response handling intact. Never clone, parse a second
// time, buffer a PDF/ZIP, or inspect request headers and bodies for logging.
export async function observeRequest<T>(
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
) {
  const finish = journal.begin("http", {
    endpoint: safeEndpoint(url),
    method: init.method?.toUpperCase() ?? "GET",
  });
  let response: Response | undefined;
  try {
    response = await fetch(url, init);
    const data = await read(response);
    const invalid =
      data === null && response.ok && response.headers.get("content-type")?.includes("application/json");
    finish(response.ok && !invalid ? "ok" : "error", {
      ...responseDetails(response, response.ok ? undefined : data),
      errorType: invalid ? "InvalidResponse" : undefined,
    });
    return { response, data };
  } catch (cause) {
    const failure = describeError(init.signal?.aborted ? init.signal.reason : cause);
    if (!response && failure.errorType === "TypeError") failure.errorType = "NetworkError";
    finish(failure.errorType === "AbortError" ? "cancelled" : "error", {
      ...responseDetails(response),
      ...failure,
    });
    throw cause;
  }
}

// Older installations only return their error code in the JSON envelope.
function bodyErrorCode(data: unknown) {
  if (!data || typeof data !== "object" || !("error" in data)) return;
  const error = data.error;
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }
}

function responseDetails(response?: Response, failure?: unknown) {
  if (!response) return {};
  const requestId =
    failure &&
    typeof failure === "object" &&
    "request_id" in failure &&
    typeof failure.request_id === "string"
      ? failure.request_id
      : undefined;
  const timing = response.headers.get("Server-Timing")?.match(/(?:^|,\s*)axiom;dur=(\d+(?:\.\d+)?)/);
  return {
    status: response.status,
    requestId: response.headers.get("X-Request-ID") ?? requestId,
    errorCode: response.headers.get("X-Axiom-Error-Code") ?? bodyErrorCode(failure),
    serverMs: timing ? Number(timing[1]) : undefined,
    serverFault: response.headers.get("X-Axiom-Fault") ?? undefined,
  };
}

export async function diagnosticFetch(url: string, init: RequestInit = {}) {
  const { response } = await observeRequest(url, init, async () => undefined);
  return response;
}
