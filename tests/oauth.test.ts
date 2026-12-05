import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";
import { resetAgentTokenStore } from "../src/server/agent/store.ts";
import { createAgentTokenRecord, resolveAgentSession } from "../src/server/agent/record.ts";
import { authenticateAgent } from "../src/server/agent/service.ts";
import { apiApp } from "../src/server/api/app.ts";
import { oauthApp } from "../src/server/oauth/app.ts";
import { createOAuthClient } from "../src/server/oauth/clients.ts";
import { createAuthorizationCode } from "../src/server/oauth/codes.ts";
import {
  approveAuthorizeRequest,
  getAuthorizeViewForParams,
} from "../src/server/oauth/authorize.ts";
import { mcpResource } from "../src/server/oauth/metadata.ts";
import { s256Challenge } from "../src/server/oauth/pkce.ts";
import { getOAuthStore, resetOAuthStore } from "../src/server/oauth/store.ts";
import {
  exchangeAuthorizationCode,
  listOAuthGrants,
  refreshOAuthToken,
  revokeOAuthGrant,
} from "../src/server/oauth/tokens.ts";
import { safeRedirectPath } from "../src/lib/redirect.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
let verifier = "";
let challenge = "";

beforeEach(async () => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();
  resetOAuthStore();
  verifier = "a".repeat(64);
  challenge = await s256Challenge(verifier);
});

async function registerClient() {
  return createOAuthClient({
    clientName: "OAuth test",
    redirectUris: [redirectUri],
    grantTypes: ["authorization_code", "refresh_token"],
    responseTypes: ["code"],
    tokenEndpointAuthMethod: "none",
    scope: "vault:read offline_access",
  });
}

async function createCode(
  clientId: string,
  scopes: Array<"vault:read" | "vault:propose" | "vault:write" | "offline_access"> = [
    "vault:read",
    "offline_access",
  ],
) {
  const session = await resolveAgentSession(ctx);
  return createAuthorizationCode({
    clientId,
    redirectUri,
    codeChallenge: challenge,
    scopes,
    resource: mcpResource(),
    userId: "demo_user",
    selection: session.selection,
    sealedCookies: session.sealedCookies,
  });
}

async function mcpRequest(token: string) {
  return apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "oauth-test", version: "1.0.0" },
      },
    }),
  });
}

test("MCP protected resource metadata points at this server", async () => {
  const response = await oauthApp.request("/.well-known/oauth-protected-resource");
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    resource: string;
    authorization_servers: string[];
    scopes_supported: string[];
    bearer_methods_supported: string[];
  };
  assert.equal(body.resource, "http://localhost:3000/mcp");
  assert.deepEqual(body.authorization_servers, ["http://localhost:3000"]);
  assert.deepEqual(body.scopes_supported, ["vault:read", "vault:propose", "vault:write"]);
  assert.deepEqual(body.bearer_methods_supported, ["header"]);
});

test("authorization server metadata advertises DCR, PKCE and offline_access", async () => {
  const response = await oauthApp.request("/.well-known/oauth-authorization-server");
  assert.equal(response.status, 200);
  const body = (await response.json()) as Record<string, unknown>;
  assert.equal(body.issuer, "http://localhost:3000");
  assert.equal(body.registration_endpoint, "http://localhost:3000/oauth/register");
  assert.deepEqual(body.code_challenge_methods_supported, ["S256"]);
  assert.deepEqual(body.token_endpoint_auth_methods_supported, ["none"]);
  assert.deepEqual(body.scopes_supported, [
    "vault:read",
    "vault:propose",
    "vault:write",
    "offline_access",
  ]);
  assert.equal(body.authorization_response_iss_parameter_supported, true);
});

test("DCR registers a public client without a client secret", async () => {
  const response = await oauthApp.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "ChatGPT",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      scope: "vault:read offline_access",
    }),
  });
  assert.equal(response.status, 201);
  const body = (await response.json()) as Record<string, unknown>;
  assert.match(String(body.client_id), /^cl_/);
  assert.equal(body.token_endpoint_auth_method, "none");
  assert.equal(body.client_secret, undefined);
});

test("DCR rejects an insecure redirect URI", async () => {
  const response = await oauthApp.request("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      redirect_uris: ["http://example.com/callback"],
    }),
  });
  assert.equal(response.status, 400);
  const body = (await response.json()) as { error: string };
  assert.equal(body.error, "invalid_redirect_uri");
});

test("authorization code exchange issues an MCP-only access token", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);

  const tokens = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });
  assert.match(tokens.access_token, /^looma_agent_/);
  assert.equal(tokens.token_type, "Bearer");
  assert.equal(tokens.expires_in, 3600);
  assert.ok(tokens.refresh_token);
  assert.equal(tokens.scope, "vault:read offline_access");

  const mcp = await mcpRequest(tokens.access_token);
  assert.equal(mcp.status, 200);

  const rest = await apiApp.request("/api/v1/items", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(rest.status, 401);
});

test("a code can be exchanged only once", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);
  await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });

  await assert.rejects(
    exchangeAuthorizationCode({
      clientId: client.clientId,
      code,
      codeVerifier: verifier,
      redirectUri,
      resource: mcpResource(),
    }),
    /invalid or expired/,
  );
});

test("wrong PKCE verifier is rejected", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);

  await assert.rejects(
    exchangeAuthorizationCode({
      clientId: client.clientId,
      code,
      codeVerifier: "b".repeat(64),
      redirectUri,
      resource: mcpResource(),
    }),
    /PKCE/,
  );
});

test("OAuth access tokens carry write scopes and proposals survive refresh", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId, [
    "vault:read",
    "vault:propose",
    "offline_access",
  ]);
  const first = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });

  const identity = await authenticateAgent(`Bearer ${first.access_token}`);
  assert.ok(identity);
  assert.deepEqual(identity.record.scopes, ["vault:read", "vault:propose"]);
  assert.match(identity.ownerId, /^grant:/);

  const proposed = await apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${first.access_token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "update_content",
        arguments: { itemId: "itm_01", content: "OAuth proposed change." },
      },
    }),
  });
  const proposedBody = (await proposed.json()) as {
    result?: { structuredContent?: { proposalId?: string; status?: string } };
  };
  assert.equal(proposedBody.result?.structuredContent?.status, "proposed");
  const proposalId = proposedBody.result?.structuredContent?.proposalId;
  assert.ok(proposalId);

  const second = await refreshOAuthToken({
    clientId: client.clientId,
    refreshToken: first.refresh_token!,
    resource: mcpResource(),
  });

  const listed = await apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${second.access_token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_proposals", arguments: {} },
    }),
  });
  const listedBody = (await listed.json()) as {
    result?: { structuredContent?: { proposals?: Array<{ id: string }> } };
  };
  assert.deepEqual(
    listedBody.result?.structuredContent?.proposals?.map((proposal) => proposal.id),
    [proposalId],
  );
});

test("refresh rotates tokens, invalidates the old access token and detects reuse", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);
  const first = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });
  assert.ok(first.refresh_token);

  const second = await refreshOAuthToken({
    clientId: client.clientId,
    refreshToken: first.refresh_token,
    resource: mcpResource(),
  });
  assert.notEqual(second.access_token, first.access_token);
  assert.ok(second.refresh_token);
  assert.notEqual(second.refresh_token, first.refresh_token);

  assert.equal((await mcpRequest(first.access_token)).status, 401);
  assert.equal((await mcpRequest(second.access_token)).status, 200);

  await assert.rejects(
    refreshOAuthToken({
      clientId: client.clientId,
      refreshToken: first.refresh_token,
      resource: mcpResource(),
    }),
    /already used/,
  );

  assert.equal((await mcpRequest(second.access_token)).status, 401);
  assert.deepEqual(await listOAuthGrants("demo_user"), []);
});

test("revoking a grant invalidates its access and refresh tokens", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);
  const tokens = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });

  const grants = await listOAuthGrants("demo_user");
  assert.equal(grants.length, 1);
  assert.equal(await revokeOAuthGrant(grants[0]!.id, "demo_user"), true);

  assert.equal((await mcpRequest(tokens.access_token)).status, 401);
  await assert.rejects(
    refreshOAuthToken({
      clientId: client.clientId,
      refreshToken: tokens.refresh_token!,
      resource: mcpResource(),
    }),
    /no longer valid/,
  );
});

test("OAuth revoke endpoint accepts access tokens", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);
  const tokens = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });

  const body = new URLSearchParams({
    token: tokens.access_token,
    client_id: client.clientId,
  });
  const response = await oauthApp.request("/oauth/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  assert.equal(response.status, 200);

  assert.equal((await mcpRequest(tokens.access_token)).status, 401);
});

test("MCP returns an OAuth challenge when unauthenticated", async () => {
  const response = await apiApp.request("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(response.status, 401);
  const challenge = response.headers.get("www-authenticate") ?? "";
  assert.match(challenge, /resource_metadata=/);
  assert.match(challenge, /scope="vault:read"/);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("safe redirects stay on this origin", () => {
  assert.equal(safeRedirectPath("/oauth/authorize?client_id=x"), "/oauth/authorize?client_id=x");
  assert.equal(safeRedirectPath("//evil.example"), "/inbox");
  assert.equal(safeRedirectPath("https://evil.example"), "/inbox");
  assert.equal(safeRedirectPath("/login?redirect=/x"), "/inbox");
  assert.equal(safeRedirectPath(undefined), "/inbox");
});

test("authorize view and consent produce an iss/state redirect", async () => {
  const client = await registerClient();
  const params = {
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: redirectUri,
    state: "state-123",
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "vault:read offline_access",
    resource: mcpResource(),
  };

  const view = await getAuthorizeViewForParams(ctx, params);
  assert.equal(view.kind, "view");
  if (view.kind !== "view") return;
  assert.equal(view.view.clientName, "OAuth test");
  assert.deepEqual(view.view.scopes, ["vault:read", "offline_access"]);
  assert.equal(view.view.workspaceReady, true);

  const approved = await approveAuthorizeRequest(ctx, params, "allow");
  const url = new URL(approved.redirectUrl);
  assert.equal(url.searchParams.get("iss"), "http://localhost:3000");
  assert.equal(url.searchParams.get("state"), "state-123");
  assert.ok(url.searchParams.get("code"));

  const denied = await approveAuthorizeRequest(ctx, params, "deny");
  const deniedUrl = new URL(denied.redirectUrl);
  assert.equal(deniedUrl.searchParams.get("error"), "access_denied");
  assert.equal(deniedUrl.searchParams.get("iss"), "http://localhost:3000");
});

test("authorize rejects an unregistered redirect without redirecting", async () => {
  const client = await registerClient();
  const view = await getAuthorizeViewForParams(ctx, {
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: "https://evil.example/callback",
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "vault:read",
  });
  assert.equal(view.kind, "error");
});

test("token endpoint exchanges a code over form encoding", async () => {
  const client = await registerClient();
  const { code } = await createCode(client.clientId);

  const response = await oauthApp.request("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client.clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      resource: mcpResource(),
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const tokens = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    token_type: string;
    scope: string;
  };
  assert.equal(tokens.token_type, "Bearer");
  assert.equal(tokens.scope, "vault:read offline_access");
  assert.ok(tokens.refresh_token);
  assert.equal((await mcpRequest(tokens.access_token)).status, 200);
});

test("no offline_access means no refresh token", async () => {
  const client = await registerClient();
  const session = await resolveAgentSession(ctx);
  const { code } = await createAuthorizationCode({
    clientId: client.clientId,
    redirectUri,
    codeChallenge: challenge,
    scopes: ["vault:read"],
    resource: mcpResource(),
    userId: "demo_user",
    selection: session.selection,
    sealedCookies: session.sealedCookies,
  });
  const tokens = await exchangeAuthorizationCode({
    clientId: client.clientId,
    code,
    codeVerifier: verifier,
    redirectUri,
    resource: mcpResource(),
  });
  assert.equal(tokens.refresh_token, undefined);
  assert.equal(tokens.scope, "vault:read");
});

test("OAuth JSON endpoints answer CORS preflight", async () => {
  const response = await oauthApp.request("/oauth/register", { method: "OPTIONS" });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /content-type/);
});

test("MCP rejects an OAuth token issued for another audience", async () => {
  const client = await registerClient();
  const session = await resolveAgentSession(ctx);
  const now = Date.now();
  const store = await getOAuthStore();
  assert.ok(store);
  await store.putGrant(
    {
      v: 1,
      id: "gr_wrong_audience",
      clientId: client.clientId,
      clientName: "Wrong audience",
      userId: "demo_user",
      scopes: ["vault:read"],
      audience: "https://other.example/mcp",
      selection: session.selection,
      cookies: session.sealedCookies,
      createdAt: now,
      expiresAt: now + 60_000,
    },
    300,
  );
  const access = await createAgentTokenRecord({
    userId: "demo_user",
    name: "Wrong audience",
    scopes: ["vault:read"],
    selection: session.selection,
    sealedCookies: session.sealedCookies,
    expiresAt: now + 60_000,
    oauth: {
      clientId: client.clientId,
      grantId: "gr_wrong_audience",
      audience: "https://other.example/mcp",
    },
  });

  const response = await mcpRequest(access.token);
  assert.equal(response.status, 401);
  const body = (await response.json()) as { error: { code: number } };
  assert.equal(body.error.code, -32001);
  assert.equal(response.headers.get("www-authenticate")?.includes("resource_metadata"), true);
});
