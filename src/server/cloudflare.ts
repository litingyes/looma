import { setCookie } from "@tanstack/react-start/server";
import { APIError } from "cloudflare/error";
import { BaseAccounts } from "cloudflare/resources/accounts/accounts";
import { BaseDatabase } from "cloudflare/resources/d1/database/database";
import { createClient } from "cloudflare/tree-shakable";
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

export async function encodeSelection(selection: CloudflareSelection): Promise<string> {
  const key = await cookieKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(selection));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded),
  );
  return base64Url(new Uint8Array([...iv, ...ciphertext]));
}

export async function decodeSelection(value: string): Promise<CloudflareSelection | null> {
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
  return value ? decodeSelection(value) : null;
}

export async function writeSelection(selection: CloudflareSelection) {
  const value = await encodeSelection(selection);
  setCookie(SELECTION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: envValue("APP_ORIGIN").startsWith("https://"),
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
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

function createCloudflareClient(token: string) {
  return createClient({
    apiToken: token,
    // Keep the old explicit-fetch behaviour: retrying a D1 POST can duplicate writes.
    maxRetries: 0,
    logLevel: "off",
    timeout: 30_000,
    resources: [BaseDatabase, BaseAccounts],
  });
}

function cloudflareError(error: unknown): Error {
  if (!(error instanceof APIError)) {
    return error instanceof Error ? error : new Error("Cloudflare API request failed");
  }

  const messages = error.errors.map((item) => item.message).filter(Boolean);
  if (messages.length > 0) return new Error(messages.join("; "));

  const payload = error.error as { message?: unknown } | undefined;
  if (typeof payload?.message === "string" && payload.message) {
    return new Error(payload.message);
  }

  if (error.status == null) return new Error(error.message);
  return new Error(`Cloudflare API ${error.status}`);
}

export async function listCloudflareAccounts(token: string): Promise<CloudflareAccount[]> {
  const client = createCloudflareClient(token);
  try {
    // One page matches the old raw `/accounts` call. The SDK's async
    // iterator keeps requesting pages until it sees an empty result, which
    // is not safe for a Worker subrequest budget.
    const page = await client.accounts.list();
    return page.result.map((account) => ({ id: account.id, name: account.name }));
  } catch (error) {
    throw cloudflareError(error);
  }
}

export interface D1Statement {
  sql: string;
  params?: unknown[];
}

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta?: unknown;
}

export class CloudflareDataPlane {
  private readonly client: ReturnType<typeof createCloudflareClient>;

  constructor(
    private readonly token: string,
    private readonly accountId: string,
    private readonly databaseId: string,
    private readonly bucket: string,
  ) {
    this.client = createCloudflareClient(token);
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    try {
      const page = await this.client.d1.database.query(this.databaseId, {
        account_id: this.accountId,
        sql,
        // D1 accepts strings, numbers, booleans and null at runtime; the SDK
        // narrows params to string[], so only the type assertion changes.
        params: params as string[],
      });
      return (page.result[0]?.results ?? []) as T[];
    } catch (error) {
      throw cloudflareError(error);
    }
  }

  async batch<T = unknown>(statements: D1Statement[]): Promise<Array<D1Result<T>>> {
    try {
      const page = await this.client.d1.database.query(this.databaseId, {
        account_id: this.accountId,
        batch: statements.map((statement) => ({
          sql: statement.sql,
          params: statement.params as string[],
        })),
      });
      return page.result.map((result) => ({
        results: (result.results ?? []) as T[],
        success: result.success ?? true,
        meta: result.meta,
      }));
    } catch (error) {
      throw cloudflareError(error);
    }
  }

  // R2's object API requires slashes in object keys to be sent literally and
  // forbids percent-encoding them as %2F. The official SDK's path encoder
  // percent-encodes slashes, so object I/O stays on fetch.
  // https://developers.cloudflare.com/api/go/resources/r2/subresources/buckets/subresources/objects/methods/get/
  private objectUrl(key: string) {
    const objectKey = key.split("/").map(encodeURIComponent).join("/");
    return `${API_BASE}/accounts/${this.accountId}/r2/buckets/${this.bucket}/objects/${objectKey}`;
  }

  async getObject(key: string): Promise<Response> {
    return fetch(this.objectUrl(key), {
      headers: { Authorization: `Bearer ${this.token}` },
    });
  }

  async putObject(key: string, body: ArrayBuffer, contentType: string) {
    const response = await fetch(this.objectUrl(key), {
      method: "PUT",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": contentType },
      body,
    });
    if (!response.ok) throw new Error(`R2 upload failed: ${response.status}`);
  }

  async deleteObject(key: string) {
    const response = await fetch(this.objectUrl(key), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${this.token}` },
    });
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
