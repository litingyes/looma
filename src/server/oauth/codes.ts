import type { AgentSelection } from "../agent/types";
import { hashToken, randomBase64Url } from "../agent/seal";
import { OAuthError } from "./errors";
import { getOAuthStore } from "./store";
import { OAUTH_CODE_TTL_SECONDS, type MCPScope, type OAuthCodeRecord } from "./types";

export interface CreateAuthorizationCodeInput {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: MCPScope[];
  resource: string;
  userId: string;
  selection: AgentSelection;
  sealedCookies: string;
}

export async function createAuthorizationCode(input: CreateAuthorizationCodeInput) {
  const store = await getOAuthStore();
  if (!store) {
    throw new OAuthError(503, "temporarily_unavailable", "OAuth storage is not configured.");
  }

  const code = randomBase64Url(32);
  const record: OAuthCodeRecord = {
    v: 1,
    clientId: input.clientId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    scopes: input.scopes,
    resource: input.resource,
    userId: input.userId,
    selection: input.selection,
    sealedCookies: input.sealedCookies,
    createdAt: Date.now(),
  };

  await store.putCode(await hashToken(code), record, OAUTH_CODE_TTL_SECONDS);
  return { code, record };
}

export async function consumeAuthorizationCode(code: string) {
  const store = await getOAuthStore();
  if (!store) {
    throw new OAuthError(503, "temporarily_unavailable", "OAuth storage is not configured.");
  }

  const hash = await hashToken(code);
  const record = await store.getCode(hash);
  if (!record) {
    throw new OAuthError(400, "invalid_grant", "The authorization code is invalid or expired.");
  }
  if (record.usedAt) {
    await store.deleteCode(hash);
    throw new OAuthError(400, "invalid_grant", "The authorization code was already used.");
  }

  // KV has no CAS; mark before deleting so a racing request can observe the
  // used flag where KV consistency allows it.
  record.usedAt = Date.now();
  await store.putCode(hash, record, 60);
  await store.deleteCode(hash);
  return record;
}
