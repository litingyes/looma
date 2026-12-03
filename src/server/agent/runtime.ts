export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ keys: Array<{ name: string }>; list_complete: boolean; cursor?: string }>;
}

interface WorkersEnv {
  AGENT_KV?: KVNamespaceLike;
}

export function isWorkersRuntime(): boolean {
  if (process.env.RUNTIME === "workers") return true;
  return typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";
}

export async function getWorkersEnv(): Promise<WorkersEnv | null> {
  if (!isWorkersRuntime()) return null;

  try {
    // Keep the specifier non-literal so Vite's Node dev server never tries to
    // resolve the workerd built-in. The branch only runs inside Workers.
    const specifier = ["cloudflare", "workers"].join(":");
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: WorkersEnv };
    return mod.env ?? null;
  } catch {
    return null;
  }
}
