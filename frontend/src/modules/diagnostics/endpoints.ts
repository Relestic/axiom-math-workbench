// Return a literal template from this list. A new endpoint stays anonymous until
// reviewed. Query strings, origins and user-supplied path segments never enter the log.
const endpoints = [
  "/api/health",
  "/api/version",
  "/api/ai/status",
  "/api/ai/plot",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/logout",
  "/api/v1/auth/refresh",
  "/api/v1/auth/me",
  "/api/v1/bootstrap",
  "/api/v1/catalog",
  "/api/v1/concepts/:id",
  "/api/v1/dashboard",
  "/api/v1/graph",
  "/api/v1/progress/practice-map",
  "/api/v1/diagnostic",
  "/api/v1/search",
  "/api/v1/exercises",
  "/api/v1/exercises/:id/hint",
  "/api/v1/exercises/:id/solution",
  "/api/v1/attempts",
  "/api/v1/attempts/:id",
  "/api/v1/notes",
  "/api/v1/notes/:id",
  "/api/v1/bookmarks",
  "/api/v1/bookmarks/concept/:id",
  "/api/v1/ai/key",
  "/api/v1/ai/key/test",
  "/api/v1/ai/key/status",
  "/api/v1/ai/test",
  "/api/v1/ai/companion",
  "/api/v1/ai/local-diagram",
  "/api/v1/ai/local-surface",
  "/api/v1/ai/surface",
  "/api/v1/archive/export",
  "/api/v1/archive/import",
  "/api/v1/local/bootstrap-extras",
  "/api/v1/local/textbooks",
  "/api/v1/local/textbooks/:id",
  "/api/v1/local/textbooks/:id/file",
  "/api/v1/local/textbooks/:id/ocr-pages",
  "/api/v1/local/textbooks/:id/extract-cards",
  "/api/v1/local/cards/:id/proof",
  "/api/v1/local/cards/:id/visual",
  "/api/v1/local/cards/:id/exercises",
  "/api/v1/local/attempts",
  "/api/v1/local/attempts/:id/self-rating",
  "/api/v1/local/exercises/variant",
];

const patterns = endpoints.map((template) => ({
  template,
  match: new RegExp("^" + template.replace(":id", "[^/]+") + "$"),
}));

export function safeEndpoint(url: string) {
  try {
    const { protocol, pathname } = new URL(url, "http://localhost");
    if (protocol === "http:" || protocol === "https:") {
      return patterns.find(({ match }) => match.test(pathname))?.template ?? "other";
    }
  } catch {
    // Even malformed URL errors should reach the original caller.
  }
  return "other";
}

export function isEndpoint(value: string) {
  return value === "other" || endpoints.includes(value);
}
