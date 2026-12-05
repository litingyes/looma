import type { AgentScope } from "@/lib/types";
import { getCloudflareAccessToken, readSelection, type CloudflareSelection } from "../cloudflare";
import type { RequestContext } from "../context";
import { ApiError } from "../errors";
import { filterSessionCookies, mergeSetCookies } from "./cookies";
import { generateAgentToken, hashToken, sealString } from "./seal";
import { getAgentTokenStore } from "./store";
import type { AgentSelection, OAuthTokenBinding, StoredAgentToken } from "./types";

export const AGENT_REVOKED_TTL_SECONDS = 24 * 60 * 60;

function isDemoMode() {
  return process.env.DEMO_MODE === "1";
}

export function selectionFrom(value: CloudflareSelection): AgentSelection {
  return {
    cloudflareAccountId: value.cloudflareAccountId,
    accountName: value.accountName,
    vaultId: value.vaultId,
    databaseId: value.databaseId,
    bucketName: value.bucketName,
  };
}

/**
 * Resolve the Cloudflare selection and capture the browser session cookies that
 * an agent token replays. This is shared by manual Agent Tokens and the MCP
 * OAuth consent flow; it performs the same Cloudflare token refresh so callers
 * can forward the refreshed Set-Cookie headers.
 */
export async function resolveAgentSession(
  ctx: RequestContext,
): Promise<{ selection: AgentSelection; sealedCookies: string }> {
  const demo = isDemoMode();
  let selection = await readSelection(ctx);
  if (!selection) {
    if (!demo) {
      throw new ApiError(
        409,
        "workspace_not_connected",
        "Select a Cloudflare account before creating an agent token.",
      );
    }
    selection = { cloudflareAccountId: "demo", accountName: "Demo", vaultId: "vault_default" };
  }

  const refreshedCookies: string[] = [];
  let jar = filterSessionCookies(ctx.headers);

  if (!demo) {
    const captureContext: RequestContext = {
      ...ctx,
      appendSetCookie(cookie) {
        refreshedCookies.push(cookie);
        ctx.appendSetCookie(cookie);
      },
    };

    try {
      const accessToken = await getCloudflareAccessToken(captureContext);
      if (!accessToken) {
        throw new ApiError(
          409,
          "cloudflare_connection_missing",
          "Cloudflare access token is missing. Reconnect Cloudflare first.",
        );
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        409,
        "cloudflare_connection_missing",
        "Could not read the Cloudflare access token. Reconnect Cloudflare first.",
      );
    }

    jar = mergeSetCookies(jar, refreshedCookies);
    if (!jar) {
      throw new ApiError(
        409,
        "agent_session_missing",
        "No browser session cookies are available for the agent token.",
      );
    }
  }

  return {
    selection: selectionFrom(selection),
    sealedCookies: await sealString(jar),
  };
}

export interface CreateAgentTokenRecordInput {
  userId: string;
  name: string;
  scopes: AgentScope[];
  selection: AgentSelection;
  sealedCookies: string;
  expiresAt: number;
  oauth?: OAuthTokenBinding;
}

/**
 * Persist one opaque agent token record. The caller has already resolved the
 * user/session; this function never reads the browser request so the OAuth
 * token exchange can run server-to-server.
 */
export async function createAgentTokenRecord(
  input: CreateAgentTokenRecordInput,
): Promise<{ token: string; record: StoredAgentToken }> {
  const store = await getAgentTokenStore();
  if (!store) {
    throw new ApiError(
      503,
      "agent_store_unavailable",
      "LOOMA_KV is not configured. Run `wrangler kv namespace create looma-kv` and add the binding.",
    );
  }

  const now = Date.now();
  const token = generateAgentToken();
  const record: StoredAgentToken = {
    v: 1,
    id: token.id,
    name: input.name,
    secretHash: await hashToken(token.token),
    userId: input.userId,
    selection: input.selection,
    scopes: input.scopes,
    createdAt: now,
    expiresAt: input.expiresAt,
    cookies: input.sealedCookies,
    ...(input.oauth ? { oauth: input.oauth } : {}),
  };

  await store.put(record, Math.max(60, Math.ceil((record.expiresAt - now) / 1000)));
  return { token: token.token, record };
}

export async function revokeAgentTokenRecord(
  store: {
    get(id: string): Promise<StoredAgentToken | null>;
    put(record: StoredAgentToken, ttl: number): Promise<void>;
  },
  id: string,
  ttlSeconds = AGENT_REVOKED_TTL_SECONDS,
) {
  const record = await store.get(id);
  if (!record) return false;
  record.revokedAt = Date.now();
  await store.put(record, ttlSeconds);
  return true;
}
