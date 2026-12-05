import { ApiError } from "../errors";
import { getWorkersEnv, isWorkersRuntime, type KVNamespaceLike } from "./runtime";

const TTL_SECONDS = 24 * 60 * 60;
const PREFIX = "agent:idem:";

type StoredValue = { value: string; expiresAt: number };
const memory = new Map<string, StoredValue>();

let kvPromise: Promise<KVNamespaceLike | null> | null = null;

async function kvStore() {
  if (process.env.DEMO_MODE === "1" || !isWorkersRuntime()) return null;
  kvPromise ??= getWorkersEnv().then((env) => env?.LOOMA_KV ?? null);
  return kvPromise;
}

export function normalizeClientRequestId(value: string | undefined) {
  if (value === undefined) return undefined;
  const key = value.trim();
  if (!key) return undefined;
  if (key.length > 100) {
    throw new ApiError(
      400,
      "invalid_client_request_id",
      "clientRequestId must be 100 characters or fewer.",
    );
  }
  return key;
}

function memoryKey(key: string) {
  return `${PREFIX}${key}`;
}

export async function readIdempotentResult(key: string): Promise<Record<string, unknown> | null> {
  const kv = await kvStore();
  if (kv) {
    const raw = await kv.get(memoryKey(key));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  const entry = memory.get(memoryKey(key));
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(memoryKey(key));
    return null;
  }
  try {
    return JSON.parse(entry.value) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function writeIdempotentResult(key: string, value: Record<string, unknown>) {
  const serialized = JSON.stringify(value);
  const kv = await kvStore();
  if (kv) {
    try {
      await kv.put(memoryKey(key), serialized, { expirationTtl: TTL_SECONDS });
    } catch {
      // Best-effort: a lost idempotency record must not fail the write.
    }
    return;
  }

  memory.set(memoryKey(key), {
    value: serialized,
    expiresAt: Date.now() + TTL_SECONDS * 1000,
  });
}

export function idempotencyKey(ownerId: string, tool: string, clientRequestId: string) {
  return `${ownerId}:${tool}:${clientRequestId}`;
}

export function resetIdempotencyStore() {
  memory.clear();
  kvPromise = null;
}
