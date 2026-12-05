import { ApiError } from "../errors";
import { getWorkersEnv, isWorkersRuntime, type KVNamespaceLike } from "./runtime";

const PREFIX = "agent:rate:";
const memory = new Map<string, { count: number; expiresAt: number }>();
let kvPromise: Promise<KVNamespaceLike | null> | null = null;

async function kvStore() {
  if (process.env.DEMO_MODE === "1" || !isWorkersRuntime()) return null;
  kvPromise ??= getWorkersEnv().then((env) => env?.LOOMA_KV ?? null);
  return kvPromise;
}

function windowKey(ownerId: string, bucket: string, windowSeconds: number) {
  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  return `${PREFIX}${bucket}:${ownerId}:${window}`;
}

async function increment(key: string, windowSeconds: number): Promise<number> {
  const kv = await kvStore();
  if (kv) {
    const raw = await kv.get(key);
    const current = raw ? Number(raw) : 0;
    const next = Number.isFinite(current) ? current + 1 : 1;
    await kv.put(key, String(next), { expirationTtl: Math.max(60, windowSeconds * 2) });
    return next;
  }

  const entry = memory.get(key);
  const now = Date.now();
  const next = entry && entry.expiresAt > now ? entry.count + 1 : 1;
  memory.set(key, {
    count: next,
    expiresAt: entry && entry.expiresAt > now ? entry.expiresAt : now + windowSeconds * 1000,
  });
  return next;
}

/**
 * Best-effort fixed-window limit. KV has no atomic increment, so a burst across
 * colos can exceed the limit; that is acceptable for abuse control, not for
 * billing or hard quotas.
 */
export async function checkAgentRateLimit(
  ownerId: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
) {
  const count = await increment(windowKey(ownerId, bucket, windowSeconds), windowSeconds);
  if (count > limit) {
    throw new ApiError(429, "rate_limited", "Too many requests. Retry later.", {
      retryAfter: windowSeconds,
      bucket,
    });
  }
}

export function resetAgentRateLimit() {
  memory.clear();
  kvPromise = null;
}
