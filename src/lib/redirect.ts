const MAX_REDIRECT_LENGTH = 8192;

/**
 * Only allow same-origin absolute paths as post-login destinations. This keeps
 * the OAuth authorize URL intact while rejecting protocol-relative, external,
 * and backslash-smuggled values.
 */
export function safeRedirectPath(value: unknown, fallback = "/inbox"): string {
  if (typeof value !== "string" || !value) return fallback;
  if (value.length > MAX_REDIRECT_LENGTH) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.includes("\\") || value.includes("\u0000")) return fallback;
  if (value === "/login" || value.startsWith("/login?")) return fallback;
  return value;
}
