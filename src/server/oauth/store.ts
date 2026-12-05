import { isWorkersRuntime, getWorkersEnv, type KVNamespaceLike } from "../agent/runtime";
import type {
  OAuthClientRecord,
  OAuthCodeRecord,
  OAuthGrantRecord,
  OAuthRefreshRecord,
} from "./types";

export interface OAuthStore {
  getClient(id: string): Promise<OAuthClientRecord | null>;
  putClient(record: OAuthClientRecord, ttlSeconds: number): Promise<void>;
  deleteClient(id: string): Promise<void>;

  getCode(hash: string): Promise<OAuthCodeRecord | null>;
  putCode(hash: string, record: OAuthCodeRecord, ttlSeconds: number): Promise<void>;
  deleteCode(hash: string): Promise<void>;

  getGrant(id: string): Promise<OAuthGrantRecord | null>;
  putGrant(record: OAuthGrantRecord, ttlSeconds: number): Promise<void>;
  listGrants(userId?: string): Promise<OAuthGrantRecord[]>;

  getRefresh(hash: string): Promise<OAuthRefreshRecord | null>;
  putRefresh(hash: string, record: OAuthRefreshRecord, ttlSeconds: number): Promise<void>;
  deleteRefresh(hash: string): Promise<void>;

  incrementRateLimit(key: string, windowSeconds: number): Promise<number>;
}

function parseRecord<T>(value: string | null): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

class KvOAuthStore implements OAuthStore {
  constructor(private readonly kv: KVNamespaceLike) {}

  async getClient(id: string) {
    return parseRecord<OAuthClientRecord>(await this.kv.get(`oauth:client:${id}`));
  }

  async putClient(record: OAuthClientRecord, ttlSeconds: number) {
    await this.kv.put(`oauth:client:${record.clientId}`, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.floor(ttlSeconds)),
    });
  }

  async deleteClient(id: string) {
    await this.kv.delete(`oauth:client:${id}`);
  }

  async getCode(hash: string) {
    return parseRecord<OAuthCodeRecord>(await this.kv.get(`oauth:code:${hash}`));
  }

  async putCode(hash: string, record: OAuthCodeRecord, ttlSeconds: number) {
    await this.kv.put(`oauth:code:${hash}`, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.floor(ttlSeconds)),
    });
  }

  async deleteCode(hash: string) {
    await this.kv.delete(`oauth:code:${hash}`);
  }

  async getGrant(id: string) {
    return parseRecord<OAuthGrantRecord>(await this.kv.get(`oauth:grant:${id}`));
  }

  async putGrant(record: OAuthGrantRecord, ttlSeconds: number) {
    await this.kv.put(`oauth:grant:${record.id}`, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.floor(ttlSeconds)),
    });
  }

  async listGrants(userId?: string) {
    const grants: OAuthGrantRecord[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.kv.list({ prefix: "oauth:grant:", cursor, limit: 100 });
      const values = await Promise.all(page.keys.map((key) => this.kv.get(key.name)));
      for (const value of values) {
        const record = parseRecord<OAuthGrantRecord>(value);
        if (!record) continue;
        if (userId && record.userId !== userId) continue;
        grants.push(record);
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);

    return grants;
  }

  async getRefresh(hash: string) {
    return parseRecord<OAuthRefreshRecord>(await this.kv.get(`oauth:refresh:${hash}`));
  }

  async putRefresh(hash: string, record: OAuthRefreshRecord, ttlSeconds: number) {
    await this.kv.put(`oauth:refresh:${hash}`, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.floor(ttlSeconds)),
    });
  }

  async deleteRefresh(hash: string) {
    await this.kv.delete(`oauth:refresh:${hash}`);
  }

  async incrementRateLimit(key: string, windowSeconds: number) {
    const value = await this.kv.get(`oauth:rate:${key}`);
    const current = value ? Number(value) : 0;
    const next = Number.isFinite(current) ? current + 1 : 1;
    await this.kv.put(`oauth:rate:${key}`, String(next), {
      expirationTtl: Math.max(60, windowSeconds * 2),
    });
    return next;
  }
}

type MemoryEntry<T> = { record: T; expiresAt: number };

class MemoryOAuthStore implements OAuthStore {
  private readonly clients = new Map<string, MemoryEntry<OAuthClientRecord>>();
  private readonly codes = new Map<string, MemoryEntry<OAuthCodeRecord>>();
  private readonly grants = new Map<string, MemoryEntry<OAuthGrantRecord>>();
  private readonly refreshes = new Map<string, MemoryEntry<OAuthRefreshRecord>>();
  private readonly rates = new Map<string, MemoryEntry<number>>();

  private read<T>(map: Map<string, MemoryEntry<T>>, key: string): T | null {
    const entry = map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      map.delete(key);
      return null;
    }
    return entry.record;
  }

  private write<T>(map: Map<string, MemoryEntry<T>>, key: string, record: T, ttlSeconds: number) {
    map.set(key, {
      record,
      expiresAt: Date.now() + Math.max(60, Math.floor(ttlSeconds)) * 1000,
    });
  }

  async getClient(id: string) {
    return this.read(this.clients, id);
  }

  async putClient(record: OAuthClientRecord, ttlSeconds: number) {
    this.write(this.clients, record.clientId, record, ttlSeconds);
  }

  async deleteClient(id: string) {
    this.clients.delete(id);
  }

  async getCode(hash: string) {
    return this.read(this.codes, hash);
  }

  async putCode(hash: string, record: OAuthCodeRecord, ttlSeconds: number) {
    this.write(this.codes, hash, record, ttlSeconds);
  }

  async deleteCode(hash: string) {
    this.codes.delete(hash);
  }

  async getGrant(id: string) {
    return this.read(this.grants, id);
  }

  async putGrant(record: OAuthGrantRecord, ttlSeconds: number) {
    this.write(this.grants, record.id, record, ttlSeconds);
  }

  async listGrants(userId?: string) {
    const now = Date.now();
    const records: OAuthGrantRecord[] = [];
    for (const [id, entry] of this.grants) {
      if (entry.expiresAt <= now) {
        this.grants.delete(id);
        continue;
      }
      if (userId && entry.record.userId !== userId) continue;
      records.push(entry.record);
    }
    return records;
  }

  async getRefresh(hash: string) {
    return this.read(this.refreshes, hash);
  }

  async putRefresh(hash: string, record: OAuthRefreshRecord, ttlSeconds: number) {
    this.write(this.refreshes, hash, record, ttlSeconds);
  }

  async deleteRefresh(hash: string) {
    this.refreshes.delete(hash);
  }

  async incrementRateLimit(key: string, windowSeconds: number) {
    const current = this.read(this.rates, key) ?? 0;
    const next = current + 1;
    const entry = this.rates.get(key);
    const expiresAt = entry?.expiresAt ?? Date.now() + windowSeconds * 1000;
    this.rates.set(key, { record: next, expiresAt });
    return next;
  }

  clear() {
    this.clients.clear();
    this.codes.clear();
    this.grants.clear();
    this.refreshes.clear();
    this.rates.clear();
  }
}

const memoryStore = new MemoryOAuthStore();
let storePromise: Promise<OAuthStore | null> | null = null;

async function resolveStore(): Promise<OAuthStore | null> {
  if (process.env.DEMO_MODE === "1" || !isWorkersRuntime()) return memoryStore;

  const env = await getWorkersEnv();
  if (!env?.LOOMA_KV) return null;
  return new KvOAuthStore(env.LOOMA_KV);
}

export async function getOAuthStore(): Promise<OAuthStore | null> {
  storePromise ??= resolveStore();
  return storePromise;
}

export function getMemoryOAuthStore() {
  return memoryStore;
}

export function resetOAuthStore() {
  memoryStore.clear();
  storePromise = null;
}
