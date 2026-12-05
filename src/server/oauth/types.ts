import type { AgentScope } from "@/lib/types";
import type { AgentSelection } from "../agent/types";

/** Scopes the MCP authorization server understands. */
export const MCP_SCOPE_READ = "vault:read" as const;
export const MCP_SCOPE_PROPOSE = "vault:propose" as const;
export const MCP_SCOPE_WRITE = "vault:write" as const;
export const MCP_SCOPE_OFFLINE = "offline_access" as const;

export type MCPScope =
  | typeof MCP_SCOPE_READ
  | typeof MCP_SCOPE_PROPOSE
  | typeof MCP_SCOPE_WRITE
  | typeof MCP_SCOPE_OFFLINE;

export const MCP_SUPPORTED_SCOPES: MCPScope[] = [
  MCP_SCOPE_READ,
  MCP_SCOPE_PROPOSE,
  MCP_SCOPE_WRITE,
  MCP_SCOPE_OFFLINE,
];

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_CODE_TTL_SECONDS = 5 * 60;
export const OAUTH_GRANT_TTL_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_CLIENT_TTL_SECONDS = 365 * 24 * 60 * 60;

export interface OAuthClientRecord {
  v: 1;
  clientId: string;
  clientName?: string;
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethod: "none";
  scope?: string;
  createdAt: number;
}

export interface OAuthCodeRecord {
  v: 1;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: MCPScope[];
  resource: string;
  userId: string;
  selection: AgentSelection;
  sealedCookies: string;
  createdAt: number;
  usedAt?: number;
}

export interface OAuthGrantRecord {
  v: 1;
  id: string;
  clientId: string;
  clientName?: string;
  userId: string;
  scopes: MCPScope[];
  audience: string;
  selection: AgentSelection;
  /** Sealed browser session snapshot used to mint/refresh tokens. */
  cookies: string;
  createdAt: number;
  lastUsedAt?: number;
  expiresAt: number;
  revokedAt?: number;
}

export interface OAuthRefreshRecord {
  v: 1;
  grantId: string;
  clientId: string;
  userId: string;
  accessTokenId: string;
  createdAt: number;
  expiresAt: number;
  usedAt?: number;
}

export interface OAuthGrantSummary {
  id: string;
  clientId: string;
  clientName?: string;
  scopes: MCPScope[];
  createdAt: number;
  lastUsedAt?: number;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token?: string;
  scope: string;
}

export interface OAuthAuthorizeParams {
  responseType: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  resource: string;
}

export interface OAuthAuthorizeRequest {
  params: OAuthAuthorizeParams;
  client: OAuthClientRecord;
  scopes: MCPScope[];
  resource: string;
  redirectUri: string;
}

export interface OAuthAuthorizeView {
  clientId: string;
  clientName: string;
  redirectUri: string;
  redirectHost: string;
  scopes: MCPScope[];
  accountName?: string;
  accountId?: string;
  vaultId?: string;
  demo: boolean;
  workspaceReady: boolean;
}

export interface OAuthAuthorizeError {
  error: string;
  description: string;
  /** Set only when the client and redirect URI are trusted. */
  redirectUrl?: string;
}

/** Agent token scopes exclude offline_access, which is authorization-server-only. */
export type MCPAgentScopes = AgentScope[];
