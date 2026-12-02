import { setCookie } from "@tanstack/react-start/server";
import { createAuth } from "./auth";
import { readCookie, type RequestContext } from "./context";

const API_BASE = "https://api.cloudflare.com/client/v4";
const SELECTION_COOKIE = "looma_cf";

export interface CloudflareSelection {
  cloudflareAccountId: string;
  accountName?: string;
  vaultId: string;
}

export interface CloudflareAccount {
  id: string;
  name: string;
}

interface CfEnvelope<T> {
  success: boolean;
  result: T;
  errors?: Array<{ code: number; message: string }>;
}

function envValue(key: string, fallback = "") {
  return process.env[key] ?? fallback;
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function cookieKey() {
  const secret =
    envValue("APP_COOKIE_SECRET") || envValue("BETTER_AUTH_SECRET") || "dev-only-cookie-secret";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptSelection(selection: CloudflareSelection) {
  const key = await cookieKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(selection));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded),
  );
  return base64Url(new Uint8Array([...iv, ...ciphertext]));
}

async function decryptSelection(value: string): Promise<CloudflareSelection | null> {
  try {
    const key = await cookieKey();
    const bytes = fromBase64Url(value);
    const iv = bytes.slice(0, 12);
    const ciphertext = bytes.slice(12);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext)) as CloudflareSelection;
  } catch {
    return null;
  }
}

export async function readSelection(ctx: RequestContext): Promise<CloudflareSelection | null> {
  const value = readCookie(ctx.headers, SELECTION_COOKIE);
  return value ? decryptSelection(value) : null;
}

export async function writeSelection(selection: CloudflareSelection) {
  const value = await encryptSelection(selection);
  setCookie(SELECTION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: envValue("APP_ORIGIN").startsWith("https://"),
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearSelection() {
  setCookie(SELECTION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: envValue("APP_ORIGIN").startsWith("https://"),
    path: "/",
    maxAge: 0,
  });
}

export async function getCloudflareAccessToken(ctx: RequestContext): Promise<string | null> {
  if (!envValue("BETTER_AUTH_SECRET") || !envValue("CLOUDFLARE_OAUTH_CLIENT_SECRET")) return null;

  const auth = createAuth();
  const response = await auth.api.getAccessToken({
    body: { useAccountCookie: true },
    headers: ctx.headers,
    asResponse: true,
  });

  for (const cookie of response.headers.getSetCookie?.() ?? []) {
    ctx.appendSetCookie(cookie);
  }

  if (!response.ok) return null;
  const data = (await response.json()) as { accessToken?: string };
  return data.accessToken ?? null;
}

export async function cloudflareApi<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const payload = (await response.json()) as CfEnvelope<T>;
  if (!response.ok || !payload.success) {
    const message =
      payload.errors?.map((error) => error.message).join("; ") ??
      `Cloudflare API ${response.status}`;
    throw new Error(message);
  }
  return payload.result;
}

export async function listCloudflareAccounts(token: string): Promise<CloudflareAccount[]> {
  return cloudflareApi<CloudflareAccount[]>("/accounts", token);
}

export interface D1Statement {
  sql: string;
  params?: unknown[];
}

export class CloudflareDataPlane {
  constructor(
    private readonly token: string,
    private readonly accountId: string,
    private readonly databaseId: string,
    private readonly bucket: string,
  ) {}

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await cloudflareApi<Array<{ results: T[] }>>(
      `/accounts/${this.accountId}/d1/database/${this.databaseId}/query`,
      this.token,
      { method: "POST", body: JSON.stringify({ sql, params }) },
    );
    return result[0]?.results ?? [];
  }

  async batch(statements: D1Statement[]) {
    return cloudflareApi<unknown>(
      `/accounts/${this.accountId}/d1/database/${this.databaseId}/query`,
      this.token,
      { method: "POST", body: JSON.stringify({ batch: statements }) },
    );
  }

  async getObject(key: string): Promise<Response> {
    return fetch(
      `${API_BASE}/accounts/${this.accountId}/r2/buckets/${this.bucket}/objects/${key
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      { headers: { Authorization: `Bearer ${this.token}` } },
    );
  }

  async putObject(key: string, body: ArrayBuffer, contentType: string) {
    const response = await fetch(
      `${API_BASE}/accounts/${this.accountId}/r2/buckets/${this.bucket}/objects/${key
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      {
        method: "PUT",
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": contentType },
        body,
      },
    );
    if (!response.ok) throw new Error(`R2 upload failed: ${response.status}`);
  }

  async deleteObject(key: string) {
    const response = await fetch(
      `${API_BASE}/accounts/${this.accountId}/r2/buckets/${this.bucket}/objects/${key
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${this.token}` } },
    );
    if (!response.ok) throw new Error(`R2 delete failed: ${response.status}`);
  }
}

export async function getDataPlane(ctx: RequestContext): Promise<CloudflareDataPlane | null> {
  const token = await getCloudflareAccessToken(ctx);
  const selection = await readSelection(ctx);
  if (!token || !selection) return null;

  const expectedAccount = envValue("CLOUDFLARE_ACCOUNT_ID");
  if (expectedAccount && expectedAccount !== selection.cloudflareAccountId) {
    throw new Error(
      "The selected Cloudflare account does not match CLOUDFLARE_ACCOUNT_ID. Reconnect or update the env var.",
    );
  }

  const databaseId = envValue("D1_DATABASE_ID");
  if (!databaseId) throw new Error("D1_DATABASE_ID is not configured.");

  return new CloudflareDataPlane(
    token,
    selection.cloudflareAccountId,
    databaseId,
    envValue("R2_BUCKET_NAME", "looma-blobs"),
  );
}

export async function prepareDataPlane(
  ctx: RequestContext,
  accountId: string,
): Promise<CloudflareDataPlane> {
  const token = await getCloudflareAccessToken(ctx);
  if (!token) throw new Error("No Cloudflare access token. Complete OAuth login first.");

  const databaseId = envValue("D1_DATABASE_ID");
  if (!databaseId) throw new Error("D1_DATABASE_ID is not configured.");

  return new CloudflareDataPlane(
    token,
    accountId,
    databaseId,
    envValue("R2_BUCKET_NAME", "looma-blobs"),
  );
}

export async function ensureVault(plane: CloudflareDataPlane, vaultId: string) {
  const now = Date.now();
  await plane.query(
    `INSERT OR IGNORE INTO vaults (id, name, description, settings_json, status, created_at, updated_at)
     VALUES (?, 'My Vault', NULL, '{}', 'active', ?, ?)`,
    [vaultId, now, now],
  );
}
