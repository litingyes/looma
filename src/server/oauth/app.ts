import { Hono } from "hono";
import { createOAuthClient } from "./clients";
import { OAuthError, oauthErrorBody, isOAuthError } from "./errors";
import { authorizationServerMetadata, protectedResourceMetadata } from "./metadata";
import { checkRateLimit, clientAddress } from "./rate-limit";
import { exchangeAuthorizationCode, refreshOAuthToken, revokeOAuthToken } from "./tokens";
import type { CreateOAuthClientInput } from "./clients";

function applyCors(c: { header(name: string, value: string): void }) {
  c.header("access-control-allow-origin", "*");
  c.header("access-control-allow-methods", "GET, POST, OPTIONS");
  c.header("access-control-allow-headers", "authorization, content-type");
  c.header("access-control-max-age", "600");
}

function formString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function requireFormField(body: Record<string, unknown>, name: string) {
  const value = formString(body[name]);
  if (!value) {
    throw new OAuthError(400, "invalid_request", `${name} is required.`);
  }
  return value;
}

export const oauthApp = new Hono();

oauthApp.use("*", async (c, next) => {
  await next();
  applyCors(c);
});

oauthApp.options("*", (c) => {
  applyCors(c);
  return c.body(null, 204);
});

oauthApp.get("/.well-known/oauth-protected-resource", (c) => {
  c.header("cache-control", "public, max-age=300");
  return c.json(protectedResourceMetadata());
});

oauthApp.get("/.well-known/oauth-protected-resource/mcp", (c) => {
  c.header("cache-control", "public, max-age=300");
  return c.json(protectedResourceMetadata());
});

oauthApp.get("/.well-known/oauth-authorization-server", (c) => {
  c.header("cache-control", "public, max-age=300");
  return c.json(authorizationServerMetadata());
});

oauthApp.post("/oauth/register", async (c) => {
  await checkRateLimit("register", clientAddress(c), 10, 60);

  let raw: Record<string, unknown>;
  try {
    raw = (await c.req.json()) as Record<string, unknown>;
  } catch {
    throw new OAuthError(400, "invalid_client_metadata", "A JSON body is required.");
  }
  if (!raw || typeof raw !== "object") {
    throw new OAuthError(400, "invalid_client_metadata", "A JSON body is required.");
  }

  const input: CreateOAuthClientInput = {
    clientName: raw.client_name,
    redirectUris: raw.redirect_uris,
    grantTypes: raw.grant_types,
    responseTypes: raw.response_types,
    tokenEndpointAuthMethod: raw.token_endpoint_auth_method,
    scope: raw.scope,
  };
  const client = await createOAuthClient(input);
  c.header("cache-control", "no-store");
  return c.json(
    {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.createdAt / 1000),
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      grant_types: client.grantTypes,
      response_types: client.responseTypes,
      token_endpoint_auth_method: client.tokenEndpointAuthMethod,
      scope: client.scope,
    },
    201,
  );
});

oauthApp.post("/oauth/token", async (c) => {
  await checkRateLimit("token", clientAddress(c), 60, 60);

  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.includes("application/x-www-form-urlencoded")) {
    throw new OAuthError(
      400,
      "invalid_request",
      "Use application/x-www-form-urlencoded for the token endpoint.",
    );
  }

  const body = await c.req.parseBody();
  const grantType = requireFormField(body, "grant_type");

  if (grantType === "authorization_code") {
    const response = await exchangeAuthorizationCode({
      clientId: requireFormField(body, "client_id"),
      code: requireFormField(body, "code"),
      codeVerifier: requireFormField(body, "code_verifier"),
      redirectUri: formString(body.redirect_uri) || undefined,
      resource: formString(body.resource) || undefined,
    });
    c.header("cache-control", "no-store");
    c.header("pragma", "no-cache");
    return c.json(response);
  }

  if (grantType === "refresh_token") {
    const response = await refreshOAuthToken({
      clientId: requireFormField(body, "client_id"),
      refreshToken: requireFormField(body, "refresh_token"),
      resource: formString(body.resource) || undefined,
    });
    c.header("cache-control", "no-store");
    c.header("pragma", "no-cache");
    return c.json(response);
  }

  throw new OAuthError(400, "unsupported_grant_type", `Unsupported grant_type: ${grantType}`);
});

oauthApp.post("/oauth/revoke", async (c) => {
  await checkRateLimit("revoke", clientAddress(c), 60, 60);

  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.includes("application/x-www-form-urlencoded")) {
    throw new OAuthError(
      400,
      "invalid_request",
      "Use application/x-www-form-urlencoded for the revocation endpoint.",
    );
  }

  const body = await c.req.parseBody();
  await revokeOAuthToken({
    token: requireFormField(body, "token"),
    clientId: formString(body.client_id) || undefined,
  });

  c.header("cache-control", "no-store");
  return c.body(null, 200);
});

oauthApp.notFound(() =>
  Response.json({ error: "not_found", error_description: "Route not found." }, { status: 404 }),
);

oauthApp.onError((error, c) => {
  applyCors(c);
  c.header("cache-control", "no-store");

  if (isOAuthError(error)) {
    for (const [name, value] of Object.entries(error.headers)) c.header(name, value);
    return c.json(oauthErrorBody(error), error.status as 400);
  }

  console.error("OAuth request failed", error);
  return c.json(
    { error: "server_error", error_description: "The authorization server failed." },
    500,
  );
});
