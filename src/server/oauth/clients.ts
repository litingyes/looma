import { randomBase64Url } from "../agent/seal";
import { OAuthError } from "./errors";
import { getOAuthStore } from "./store";
import {
  MCP_SCOPE_OFFLINE,
  MCP_SCOPE_READ,
  MCP_SUPPORTED_SCOPES,
  OAUTH_CLIENT_TTL_SECONDS,
  type MCPScope,
  type OAuthClientRecord,
} from "./types";

const MAX_REDIRECT_URIS = 10;
const MAX_REDIRECT_URI_LENGTH = 2048;
const MAX_CLIENT_NAME_LENGTH = 100;

function isLoopbackHost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function validateRedirectUri(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > MAX_REDIRECT_URI_LENGTH) {
    throw new OAuthError(400, "invalid_redirect_uri", "Each redirect_uri must be a valid URL.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OAuthError(400, "invalid_redirect_uri", "Each redirect_uri must be a valid URL.");
  }

  if (url.username || url.password) {
    throw new OAuthError(400, "invalid_redirect_uri", "redirect_uri cannot contain credentials.");
  }
  if (url.hash) {
    throw new OAuthError(400, "invalid_redirect_uri", "redirect_uri cannot contain a fragment.");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopbackHost(url.hostname))) {
    throw new OAuthError(
      400,
      "invalid_redirect_uri",
      "redirect_uri must use HTTPS (HTTP is allowed only for localhost).",
    );
  }

  return value;
}

export function parseScopeString(value: string | undefined | null): MCPScope[] {
  const raw = (value ?? "").trim();
  if (!raw) return [MCP_SCOPE_READ];

  const scopes = Array.from(new Set(raw.split(/\s+/).filter(Boolean)));
  for (const scope of scopes) {
    if (!MCP_SUPPORTED_SCOPES.includes(scope as MCPScope)) {
      throw new OAuthError(400, "invalid_scope", `Unsupported scope: ${scope}`);
    }
  }
  if (!scopes.includes(MCP_SCOPE_READ)) {
    throw new OAuthError(400, "invalid_scope", "vault:read is required.");
  }
  return scopes as MCPScope[];
}

export function scopeString(scopes: MCPScope[]) {
  return scopes.join(" ");
}

function normalizeClientName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = Array.from(value)
    .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return undefined;
  return name.slice(0, MAX_CLIENT_NAME_LENGTH);
}

function clientNameFromRedirect(redirectUris: string[]) {
  try {
    return new URL(redirectUris[0]!).hostname.slice(0, MAX_CLIENT_NAME_LENGTH);
  } catch {
    return undefined;
  }
}

export function clientDisplayName(client: OAuthClientRecord) {
  return client.clientName || clientNameFromRedirect(client.redirectUris) || "Unnamed client";
}

export function tokenTokenName(client: OAuthClientRecord) {
  return `MCP · ${clientDisplayName(client)}`.slice(0, 60);
}

export interface CreateOAuthClientInput {
  clientName?: unknown;
  redirectUris?: unknown;
  grantTypes?: unknown;
  responseTypes?: unknown;
  tokenEndpointAuthMethod?: unknown;
  scope?: unknown;
}

export async function createOAuthClient(input: CreateOAuthClientInput): Promise<OAuthClientRecord> {
  if (!Array.isArray(input.redirectUris) || input.redirectUris.length === 0) {
    throw new OAuthError(400, "invalid_client_metadata", "redirect_uris is required.");
  }
  if (input.redirectUris.length > MAX_REDIRECT_URIS) {
    throw new OAuthError(
      400,
      "invalid_client_metadata",
      `At most ${MAX_REDIRECT_URIS} redirect_uris are allowed.`,
    );
  }

  const redirectUris = Array.from(
    new Set(input.redirectUris.map((uri) => validateRedirectUri(uri))),
  );

  const grantTypes = Array.isArray(input.grantTypes)
    ? input.grantTypes.filter((value): value is string => typeof value === "string")
    : ["authorization_code", "refresh_token"];
  for (const grantType of grantTypes) {
    if (grantType !== "authorization_code" && grantType !== "refresh_token") {
      throw new OAuthError(400, "invalid_client_metadata", `Unsupported grant_type: ${grantType}`);
    }
  }
  if (!grantTypes.includes("authorization_code")) {
    throw new OAuthError(
      400,
      "invalid_client_metadata",
      "The authorization_code grant type is required.",
    );
  }

  const responseTypes = Array.isArray(input.responseTypes)
    ? input.responseTypes.filter((value): value is string => typeof value === "string")
    : ["code"];
  if (responseTypes.length !== 1 || responseTypes[0] !== "code") {
    throw new OAuthError(400, "invalid_client_metadata", "Only response_type=code is supported.");
  }

  if (input.tokenEndpointAuthMethod !== undefined && input.tokenEndpointAuthMethod !== "none") {
    throw new OAuthError(
      400,
      "invalid_client_metadata",
      "Only token_endpoint_auth_method=none is supported.",
    );
  }

  const scope = parseScopeString(typeof input.scope === "string" ? input.scope : undefined);
  const client: OAuthClientRecord = {
    v: 1,
    clientId: `cl_${randomBase64Url(18)}`,
    clientName: normalizeClientName(input.clientName),
    redirectUris,
    grantTypes,
    responseTypes: ["code"],
    tokenEndpointAuthMethod: "none",
    scope: scopeString(scope),
    createdAt: Date.now(),
  };

  const store = await getOAuthStore();
  if (!store) {
    throw new OAuthError(503, "temporarily_unavailable", "OAuth storage is not configured.");
  }
  await store.putClient(client, OAUTH_CLIENT_TTL_SECONDS);
  return client;
}

export async function getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
  const store = await getOAuthStore();
  if (!store) return null;
  return store.getClient(clientId);
}

export function hasRedirectUri(client: OAuthClientRecord, redirectUri: string) {
  return client.redirectUris.includes(redirectUri);
}

export function assertOfflineAccess(scopes: MCPScope[]) {
  return scopes.includes(MCP_SCOPE_OFFLINE);
}
