import type { AgentAccessSummary, AgentScope, AgentTokenRecord } from "@/lib/types";
import { encodeSelection } from "../cloudflare";
import type { RequestContext } from "../context";
import { ApiError } from "../errors";
import { getOAuthStore } from "../oauth/store";
import { getViewer, requireViewer } from "../session";
import { buildAgentCookieHeader, mergeSetCookies } from "./cookies";
import {
  AGENT_REVOKED_TTL_SECONDS,
  createAgentTokenRecord,
  resolveAgentSession,
  revokeAgentTokenRecord,
} from "./record";
import {
  bearerToken,
  constantTimeEqual,
  hashToken,
  parseAgentToken,
  sealString,
  unsealString,
} from "./seal";
import { getAgentTokenStore } from "./store";
import {
  AGENT_ALLOWED_SCOPES,
  AGENT_SCOPE_READ,
  agentOwnerId,
  toAgentTokenRecord,
  type AgentIdentity,
  type CreateAgentTokenInput,
  type StoredAgentToken,
} from "./types";

const MAX_TOKEN_DAYS = 30;
const LAST_USED_THROTTLE_MS = 60 * 60 * 1000;

function isDemoMode() {
  return process.env.DEMO_MODE === "1";
}

export function agentMcpUrl() {
  return `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/mcp`;
}

function normalizeName(name: string) {
  const normalized = name.replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new ApiError(400, "invalid_token_name", "Token name is required.");
  }
  if (normalized.length > 60) {
    throw new ApiError(400, "invalid_token_name", "Token name must be 60 characters or fewer.");
  }
  return normalized;
}

function normalizeScopes(scopes: AgentScope[]) {
  const unique = Array.from(new Set(scopes));
  if (unique.some((scope) => !AGENT_ALLOWED_SCOPES.includes(scope))) {
    throw new ApiError(400, "invalid_scope", "Unsupported agent scope.");
  }
  if (!unique.includes(AGENT_SCOPE_READ)) {
    throw new ApiError(400, "invalid_scope", "vault:read is required for an agent token.");
  }
  return unique;
}

function normalizeDays(days: number) {
  if (days !== 7 && days !== MAX_TOKEN_DAYS) {
    throw new ApiError(400, "invalid_expiry", "Token expiry must be 7 or 30 days.");
  }
  return days;
}

export async function createAgentToken(
  ctx: RequestContext,
  input: CreateAgentTokenInput,
): Promise<{ token: string; record: AgentTokenRecord }> {
  const viewer = await requireViewer(ctx);
  const store = await getAgentTokenStore();
  if (!store) {
    throw new ApiError(
      503,
      "agent_store_unavailable",
      "LOOMA_KV is not configured. Run `wrangler kv namespace create looma-kv` and add the binding.",
    );
  }

  const name = normalizeName(input.name);
  const scopes = normalizeScopes(input.scopes);
  const days = normalizeDays(input.expiresInDays);
  const session = await resolveAgentSession(ctx);
  const created = await createAgentTokenRecord({
    userId: viewer.id,
    name,
    scopes,
    selection: session.selection,
    sealedCookies: session.sealedCookies,
    expiresAt: Date.now() + days * 24 * 60 * 60 * 1000,
  });

  return { token: created.token, record: toAgentTokenRecord(created.record) };
}

export async function listAgentTokens(ctx: RequestContext): Promise<AgentAccessSummary> {
  const viewer = await requireViewer(ctx);
  const store = await getAgentTokenStore();
  const demo = isDemoMode();
  const mcpUrl = agentMcpUrl();

  if (!store) {
    return {
      configured: false,
      demo,
      tokens: [],
      mcpUrl,
      error: "LOOMA_KV is not configured. Run `wrangler kv namespace create looma-kv`.",
    };
  }

  const now = Date.now();
  const records = await store.list();
  const tokens = records
    .filter(
      (record) =>
        record.userId === viewer.id && !record.revokedAt && record.expiresAt > now && !record.oauth,
    )
    .map(toAgentTokenRecord)
    .sort((left, right) => right.createdAt - left.createdAt);

  return { configured: true, demo, tokens, mcpUrl };
}

export async function revokeAgentToken(ctx: RequestContext, tokenId: string) {
  const viewer = await requireViewer(ctx);
  const store = await getAgentTokenStore();
  if (!store) {
    throw new ApiError(503, "agent_store_unavailable", "LOOMA_KV is not configured.");
  }

  const record = await store.get(tokenId);
  if (!record || record.userId !== viewer.id || record.oauth) {
    throw new ApiError(404, "agent_token_not_found", "Agent token not found.");
  }

  await revokeAgentTokenRecord(store, record.id, AGENT_REVOKED_TTL_SECONDS);
  return { ok: true as const };
}

export async function authenticateAgent(
  authorization: string | null | undefined,
): Promise<AgentIdentity | null> {
  const rawToken = bearerToken(authorization);
  if (!rawToken) return null;

  const parsed = parseAgentToken(rawToken);
  if (!parsed) return null;

  const store = await getAgentTokenStore();
  if (!store) return null;

  const record = await store.get(parsed.id);
  if (!record || record.v !== 1) return null;
  if (record.revokedAt || record.expiresAt <= Date.now()) return null;

  const digest = await hashToken(rawToken);
  if (!constantTimeEqual(digest, record.secretHash)) return null;

  if (record.oauth) {
    const oauthStore = await getOAuthStore();
    if (!oauthStore) return null;
    const grant = await oauthStore.getGrant(record.oauth.grantId);
    if (
      !grant ||
      grant.revokedAt ||
      grant.expiresAt <= Date.now() ||
      grant.userId !== record.userId ||
      grant.clientId !== record.oauth.clientId
    ) {
      return null;
    }
  }

  const jar = await unsealString(record.cookies);
  if (jar === null) return null;

  const selection = await encodeSelection({
    cloudflareAccountId: record.selection.cloudflareAccountId,
    accountName: record.selection.accountName,
    vaultId: record.selection.vaultId,
    databaseId: record.selection.databaseId,
    bucketName: record.selection.bucketName,
  });

  const cookieSink: string[] = [];
  const ownerId = agentOwnerId(record);
  const context: RequestContext = {
    headers: new Headers({ cookie: buildAgentCookieHeader(jar, selection) }),
    appendSetCookie(cookie) {
      cookieSink.push(cookie);
    },
    actor: {
      id: `agent:${record.id}`,
      name: record.name,
      type: "agent",
      scopes: record.scopes,
      tokenId: record.id,
      ownerId,
    },
  };

  const viewer = await getViewer(context);
  if (!viewer || viewer.id !== record.userId) return null;

  return { record, viewer, context, cookieSink, ownerId };
}

export async function persistAgentCookies(identity: AgentIdentity) {
  const store = await getAgentTokenStore();
  if (!store) return;

  try {
    const current = await store.get(identity.record.id);
    if (!current || current.revokedAt) return;

    const now = Date.now();
    if (current.expiresAt <= now) return;

    const shouldTouch = !current.lastUsedAt || now - current.lastUsedAt > LAST_USED_THROTTLE_MS;
    if (identity.cookieSink.length === 0 && !shouldTouch) return;

    const jar = await unsealString(current.cookies);
    if (jar === null) return;

    if (identity.cookieSink.length > 0) {
      current.cookies = await sealString(mergeSetCookies(jar, identity.cookieSink));
    }
    if (shouldTouch) current.lastUsedAt = now;

    await store.put(current, Math.ceil((current.expiresAt - now) / 1000));
    await persistGrantCookies(current, shouldTouch, now);
  } catch (error) {
    console.error("Failed to persist agent token cookies", error);
  }
}

async function persistGrantCookies(current: StoredAgentToken, shouldTouch: boolean, now: number) {
  if (!current.oauth) return;
  const oauthStore = await getOAuthStore();
  if (!oauthStore) return;

  const grant = await oauthStore.getGrant(current.oauth.grantId);
  if (!grant || grant.revokedAt || grant.expiresAt <= now) return;

  grant.cookies = current.cookies;
  if (shouldTouch) grant.lastUsedAt = now;

  const ttl = Math.ceil((grant.expiresAt - now) / 1000);
  if (ttl < 60) return;
  await oauthStore.putGrant(grant, ttl);
}
