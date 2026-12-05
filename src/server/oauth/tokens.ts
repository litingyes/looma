import type { AgentScope } from "@/lib/types";
import { createAgentTokenRecord, revokeAgentTokenRecord } from "../agent/record";
import { hashToken, parseAgentToken, randomBase64Url } from "../agent/seal";
import { getAgentTokenStore } from "../agent/store";
import { clientDisplayName, getOAuthClient, scopeString, tokenTokenName } from "./clients";
import { consumeAuthorizationCode } from "./codes";
import { OAuthError } from "./errors";
import { verifyPkce } from "./pkce";
import { normalizeResource } from "./resource";
import { getOAuthStore } from "./store";
import {
  MCP_SCOPE_OFFLINE,
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_GRANT_TTL_SECONDS,
  OAUTH_REFRESH_TOKEN_TTL_SECONDS,
  type MCPScope,
  type OAuthGrantRecord,
  type OAuthGrantSummary,
  type OAuthTokenResponse,
} from "./types";

function tokenScopes(scopes: MCPScope[]): AgentScope[] {
  return scopes.filter(
    (scope): scope is Exclude<MCPScope, typeof MCP_SCOPE_OFFLINE> => scope !== MCP_SCOPE_OFFLINE,
  );
}
const REUSED_REFRESH_TOMBSTONE_SECONDS = 5 * 60;
const REVOKED_GRANT_TTL_SECONDS = 24 * 60 * 60;

async function requireStore() {
  const store = await getOAuthStore();
  if (!store) {
    throw new OAuthError(503, "temporarily_unavailable", "OAuth storage is not configured.");
  }
  return store;
}

export async function revokeOAuthGrant(grantId: string, userId?: string) {
  const store = await getOAuthStore();
  if (!store) return false;

  const grant = await store.getGrant(grantId);
  if (!grant) return false;
  if (userId && grant.userId !== userId) return false;

  grant.revokedAt = Date.now();
  await store.putGrant(grant, REVOKED_GRANT_TTL_SECONDS);
  return true;
}

export interface ExchangeAuthorizationCodeInput {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri?: string;
  resource?: string;
}

export async function exchangeAuthorizationCode(
  input: ExchangeAuthorizationCodeInput,
): Promise<OAuthTokenResponse> {
  const store = await requireStore();
  const client = await getOAuthClient(input.clientId);
  if (!client) {
    throw new OAuthError(400, "invalid_client", "Unknown client.");
  }

  const codeRecord = await consumeAuthorizationCode(input.code);
  if (codeRecord.clientId !== client.clientId) {
    throw new OAuthError(400, "invalid_grant", "The authorization code does not match the client.");
  }

  const redirectUri = input.redirectUri ?? codeRecord.redirectUri;
  if (redirectUri !== codeRecord.redirectUri || !client.redirectUris.includes(redirectUri)) {
    throw new OAuthError(
      400,
      "invalid_grant",
      "redirect_uri does not match the authorization code.",
    );
  }

  const resource = normalizeResource(input.resource ?? codeRecord.resource);
  if (resource !== codeRecord.resource) {
    throw new OAuthError(
      400,
      "invalid_target",
      "The resource does not match the authorization code.",
    );
  }

  if (!(await verifyPkce(input.codeVerifier, codeRecord.codeChallenge))) {
    throw new OAuthError(400, "invalid_grant", "PKCE verification failed.");
  }

  const now = Date.now();
  const grantId = `gr_${randomBase64Url(18)}`;
  const grant: OAuthGrantRecord = {
    v: 1,
    id: grantId,
    clientId: client.clientId,
    clientName: clientDisplayName(client),
    userId: codeRecord.userId,
    scopes: codeRecord.scopes,
    audience: resource,
    selection: codeRecord.selection,
    cookies: codeRecord.sealedCookies,
    createdAt: now,
    expiresAt: now + OAUTH_GRANT_TTL_SECONDS * 1000,
  };
  await store.putGrant(grant, OAUTH_GRANT_TTL_SECONDS);

  let access: { token: string; record: { id: string } };
  try {
    access = await createAgentTokenRecord({
      userId: grant.userId,
      name: tokenTokenName(client),
      scopes: tokenScopes(codeRecord.scopes),
      selection: grant.selection,
      sealedCookies: grant.cookies,
      expiresAt: now + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
      oauth: {
        clientId: client.clientId,
        grantId,
        audience: resource,
      },
    });
  } catch (error) {
    await store.putGrant({ ...grant, revokedAt: Date.now() }, REVOKED_GRANT_TTL_SECONDS);
    if (error instanceof OAuthError) throw error;
    throw new OAuthError(500, "server_error", "Could not create the access token.");
  }

  let refreshToken: string | undefined;
  if (grant.scopes.includes(MCP_SCOPE_OFFLINE)) {
    refreshToken = randomBase64Url(32);
    await store.putRefresh(
      await hashToken(refreshToken),
      {
        v: 1,
        grantId,
        clientId: client.clientId,
        userId: grant.userId,
        accessTokenId: access.record.id,
        createdAt: now,
        expiresAt: now + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
      },
      OAUTH_REFRESH_TOKEN_TTL_SECONDS,
    );
  }

  grant.lastUsedAt = now;
  await store.putGrant(grant, OAUTH_GRANT_TTL_SECONDS);

  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    scope: scopeString(grant.scopes),
  };
}

export interface RefreshOAuthTokenInput {
  clientId: string;
  refreshToken: string;
  resource?: string;
}

export async function refreshOAuthToken(
  input: RefreshOAuthTokenInput,
): Promise<OAuthTokenResponse> {
  const store = await requireStore();
  const hash = await hashToken(input.refreshToken);
  const current = await store.getRefresh(hash);
  if (!current) {
    throw new OAuthError(400, "invalid_grant", "The refresh token is invalid or expired.");
  }

  if (current.usedAt) {
    await revokeOAuthGrant(current.grantId);
    await store.deleteRefresh(hash);
    throw new OAuthError(400, "invalid_grant", "The refresh token was already used.");
  }

  if (current.expiresAt <= Date.now()) {
    await store.deleteRefresh(hash);
    throw new OAuthError(400, "invalid_grant", "The refresh token is expired.");
  }

  const client = await getOAuthClient(input.clientId);
  if (!client || current.clientId !== client.clientId) {
    throw new OAuthError(400, "invalid_grant", "The refresh token does not match the client.");
  }

  const grant = await store.getGrant(current.grantId);
  if (!grant || grant.revokedAt || grant.expiresAt <= Date.now()) {
    throw new OAuthError(400, "invalid_grant", "The authorization grant is no longer valid.");
  }
  if (!grant.scopes.includes(MCP_SCOPE_OFFLINE)) {
    throw new OAuthError(400, "invalid_grant", "This grant does not allow refresh tokens.");
  }

  if (input.resource) {
    const resource = normalizeResource(input.resource);
    if (resource !== grant.audience) {
      throw new OAuthError(400, "invalid_target", "The resource does not match the grant.");
    }
  }

  const now = Date.now();
  current.usedAt = now;
  await store.putRefresh(hash, current, REUSED_REFRESH_TOMBSTONE_SECONDS);

  const agentStore = await getAgentTokenStore();
  if (agentStore) {
    try {
      await revokeAgentTokenRecord(agentStore, current.accessTokenId);
    } catch {
      // The old access token is short-lived; a failed cleanup must not block rotation.
    }
  }

  let access: { token: string; record: { id: string } };
  try {
    access = await createAgentTokenRecord({
      userId: grant.userId,
      name: tokenTokenName(client),
      scopes: tokenScopes(grant.scopes),
      selection: grant.selection,
      sealedCookies: grant.cookies,
      expiresAt: now + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
      oauth: {
        clientId: client.clientId,
        grantId: grant.id,
        audience: grant.audience,
      },
    });
  } catch (error) {
    if (error instanceof OAuthError) throw error;
    throw new OAuthError(500, "server_error", "Could not refresh the access token.");
  }

  const refreshToken = randomBase64Url(32);
  await store.putRefresh(
    await hashToken(refreshToken),
    {
      v: 1,
      grantId: grant.id,
      clientId: client.clientId,
      userId: grant.userId,
      accessTokenId: access.record.id,
      createdAt: now,
      expiresAt: now + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000,
    },
    OAUTH_REFRESH_TOKEN_TTL_SECONDS,
  );

  grant.lastUsedAt = now;
  grant.expiresAt = now + OAUTH_GRANT_TTL_SECONDS * 1000;
  await store.putGrant(grant, OAUTH_GRANT_TTL_SECONDS);

  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: scopeString(grant.scopes),
  };
}

export interface RevokeOAuthTokenInput {
  token: string;
  clientId?: string;
}

export async function revokeOAuthToken(input: RevokeOAuthTokenInput) {
  const store = await getOAuthStore();
  if (!store) return { ok: true as const };

  const access = parseAgentToken(input.token);
  if (access) {
    const agentStore = await getAgentTokenStore();
    const record = agentStore ? await agentStore.get(access.id) : null;
    if (record?.oauth) {
      if (input.clientId && record.oauth.clientId !== input.clientId) {
        return { ok: true as const };
      }
      await revokeOAuthGrant(record.oauth.grantId);
      if (agentStore) await revokeAgentTokenRecord(agentStore, record.id);
    }
    return { ok: true as const };
  }

  const hash = await hashToken(input.token);
  const refresh = await store.getRefresh(hash);
  if (refresh) {
    if (input.clientId && refresh.clientId !== input.clientId) {
      return { ok: true as const };
    }
    await revokeOAuthGrant(refresh.grantId);
    refresh.usedAt = Date.now();
    await store.putRefresh(hash, refresh, 60);
  }
  return { ok: true as const };
}

export async function listOAuthGrants(userId: string): Promise<OAuthGrantSummary[]> {
  const store = await getOAuthStore();
  if (!store) return [];

  const now = Date.now();
  const grants = await store.listGrants(userId);
  return grants
    .filter((grant) => !grant.revokedAt && grant.expiresAt > now)
    .sort((left, right) => right.createdAt - left.createdAt)
    .map((grant) => ({
      id: grant.id,
      clientId: grant.clientId,
      clientName: grant.clientName,
      scopes: grant.scopes,
      createdAt: grant.createdAt,
      lastUsedAt: grant.lastUsedAt,
    }));
}

export async function getOAuthGrantForToken(grantId: string): Promise<OAuthGrantRecord | null> {
  const store = await getOAuthStore();
  if (!store) return null;
  return store.getGrant(grantId);
}
