import type { Context } from "hono";
import { OAuthError } from "./errors";
import { getOAuthStore } from "./store";

export function clientAddress(c: Context) {
  return (
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function checkRateLimit(
  bucket: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
) {
  const store = await getOAuthStore();
  if (!store) return;

  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const count = await store.incrementRateLimit(`${bucket}:${identifier}:${window}`, windowSeconds);
  if (count > limit) {
    throw new OAuthError(429, "temporarily_unavailable", "Too many requests.", {
      headers: { "retry-after": String(windowSeconds) },
    });
  }
}
