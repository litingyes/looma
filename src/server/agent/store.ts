import { isWorkersRuntime, getWorkersEnv, type KVNamespaceLike } from "./runtime";
import type { AgentTokenStore, StoredAgentToken } from "./types";

function parseRecord(value: string | null): StoredAgentToken | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as StoredAgentToken;
  } catch {
    return null;
  }
}

export class KvAgentTokenStore implements AgentTokenStore {
  constructor(private readonly kv: KVNamespaceLike) {}

  async get(id: string) {
    return parseRecord(await this.kv.get(`agent:${id}`));
  }

  async put(record: StoredAgentToken, ttlSeconds: number) {
    await this.kv.put(`agent:${record.id}`, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.floor(ttlSeconds)),
    });
  }

  async list() {
    const records: StoredAgentToken[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.kv.list({ prefix: "agent:", cursor, limit: 100 });
      const values = await Promise.all(page.keys.map((key) => this.kv.get(key.name)));
      for (const value of values) {
        const record = parseRecord(value);
        if (record) records.push(record);
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);

    return records;
  }
}

export class MemoryAgentTokenStore implements AgentTokenStore {
  private readonly records = new Map<string, { record: StoredAgentToken; expiresAt: number }>();

  async get(id: string) {
    const entry = this.records.get(id);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.records.delete(id);
      return null;
    }
    return entry.record;
  }

  async put(record: StoredAgentToken, ttlSeconds: number) {
    this.records.set(record.id, {
      record,
      expiresAt: Date.now() + Math.max(60, Math.floor(ttlSeconds)) * 1000,
    });
  }

  async list() {
    const now = Date.now();
    const records: StoredAgentToken[] = [];
    for (const [id, entry] of this.records) {
      if (entry.expiresAt <= now) {
        this.records.delete(id);
        continue;
      }
      records.push(entry.record);
    }
    return records;
  }

  clear() {
    this.records.clear();
  }
}

const memoryStore = new MemoryAgentTokenStore();
let storePromise: Promise<AgentTokenStore | null> | null = null;

async function resolveStore(): Promise<AgentTokenStore | null> {
  if (process.env.DEMO_MODE === "1" || !isWorkersRuntime()) return memoryStore;

  const env = await getWorkersEnv();
  if (!env?.LOOMA_KV) return null;
  return new KvAgentTokenStore(env.LOOMA_KV);
}

export async function getAgentTokenStore(): Promise<AgentTokenStore | null> {
  storePromise ??= resolveStore();
  return storePromise;
}

export type AgentStoreKind = "kv" | "memory" | "none";

/** Read-only probe used by the setup page; it does not create a store. */
export async function getAgentStoreKind(): Promise<AgentStoreKind> {
  if (process.env.DEMO_MODE === "1" || !isWorkersRuntime()) return "memory";
  const env = await getWorkersEnv();
  return env?.LOOMA_KV ? "kv" : "none";
}

export function resetAgentTokenStore() {
  memoryStore.clear();
  storePromise = null;
}
