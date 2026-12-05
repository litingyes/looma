import { OpenAPIHono } from "@hono/zod-openapi";
import type { AgentScope, Viewer } from "@/lib/types";
import { authenticateAgent, persistAgentCookies } from "../agent/service";
import { checkAgentRateLimit } from "../agent/rate-limit";
import { ApiError } from "../errors";
import { apiErrorBody } from "../http";
import { getViewer } from "../session";
import { createLoomaMcpServer } from "../mcp/server";
import { mcpResource, resourceMetadataUrl } from "../oauth/metadata";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { honoRequestContext } from "./context";
import { buildOpenApiDocument } from "./openapi";
import { registerApiRoutes } from "./register";
import type { ApiEnv } from "./types";

function agentViewer(identity: NonNullable<ApiEnv["Variables"]["agent"]>): Viewer {
  return {
    id: `agent:${identity.record.id}`,
    name: identity.record.name,
    email: "",
    demo: false,
  };
}

function mcpChallenge(error?: string) {
  const parts = ['Bearer realm="looma"'];
  if (error) parts.push(`error="${error}"`);
  parts.push(`resource_metadata="${resourceMetadataUrl()}"`);
  parts.push('scope="vault:read"');
  return parts.join(", ");
}

function mcpScopeChallenge() {
  return `Bearer error="insufficient_scope", scope="vault:read", resource_metadata="${resourceMetadataUrl()}"`;
}

function applyMcpCors(headers: Headers) {
  headers.set("access-control-allow-origin", "*");
  headers.set("access-control-allow-methods", "POST, OPTIONS");
  headers.set(
    "access-control-allow-headers",
    "authorization, content-type, mcp-protocol-version, mcp-session-id",
  );
  headers.set("access-control-expose-headers", "WWW-Authenticate, Mcp-Session-Id");
  headers.set("access-control-max-age", "600");
}

function requiredAgentScope(method: string, path: string): AgentScope | null {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    if (path === "/api/v1/export" || /^\/api\/v1\/items\/[^/]+\/export$/.test(path)) {
      return "export:create";
    }
    return "vault:read";
  }
  if (method === "POST" && (path === "/api/v1/items" || path === "/api/v1/uploads")) {
    return "capture:create";
  }
  if (
    (method === "PATCH" || method === "PUT") &&
    /^\/api\/v1\/items\/[^/]+(\/content)?$/.test(path)
  ) {
    return "vault:write";
  }
  if (method === "POST" && /^\/api\/v1\/items\/[^/]+\/revisions\/[^/]+\/restore$/.test(path)) {
    return "vault:write";
  }
  return null;
}

function satisfiesScope(scopes: AgentScope[], required: AgentScope) {
  if (scopes.includes(required)) return true;
  return required === "capture:create" && scopes.includes("vault:write");
}

export const apiApp = new OpenAPIHono<ApiEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(
        {
          error: {
            code: "validation_error",
            message: "Invalid request.",
            details: result.error.issues,
          },
        },
        400,
      );
    }
  },
});

apiApp.use("/api/v1/*", async (c, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    await next();
    return;
  }

  const origin = c.req.header("origin");
  const requestOrigin = new URL(c.req.url).origin;
  const allowed = new Set([requestOrigin, process.env.APP_ORIGIN].filter(Boolean));
  if (origin && !allowed.has(origin)) {
    return c.json(
      { error: { code: "origin_not_allowed", message: "Origin is not allowed." } },
      403,
    );
  }

  await next();
});

apiApp.use("/api/v1/*", async (c, next) => {
  if (c.req.path === "/api/v1/health") {
    await next();
    return;
  }

  const authorization = c.req.header("authorization");
  if (authorization) {
    const agent = await authenticateAgent(authorization);
    if (!agent) {
      return c.json(
        { error: { code: "invalid_token", message: "Agent token is invalid or expired." } },
        401,
        { "www-authenticate": 'Bearer realm="looma"' },
      );
    }

    if (agent.record.oauth) {
      return c.json(
        {
          error: {
            code: "invalid_token",
            message: "OAuth tokens are scoped to /mcp.",
          },
        },
        401,
        { "www-authenticate": 'Bearer error="invalid_token"' },
      );
    }

    const scope = requiredAgentScope(c.req.method, c.req.path);
    if (!scope) {
      return c.json(
        {
          error: {
            code: "agent_write_not_supported",
            message:
              "This route is cookie-only, or needs vault:write for direct edits. Use MCP to propose a reviewable change.",
          },
        },
        403,
        { "www-authenticate": 'Bearer error="insufficient_scope"' },
      );
    }

    if (!satisfiesScope(agent.record.scopes, scope)) {
      return c.json(
        {
          error: {
            code: "insufficient_scope",
            message: `Agent token needs the ${scope} scope.`,
            details: {
              required: scope,
              hint:
                scope === "vault:write"
                  ? "Create a token with vault:write, or use MCP update_content/update_item to propose a reviewable change."
                  : undefined,
            },
          },
        },
        403,
        {
          "www-authenticate": `Bearer error="insufficient_scope", scope="${scope}"`,
        },
      );
    }

    c.set("agent", agent);
    c.set("viewer", agentViewer(agent));
    try {
      await next();
    } finally {
      await persistAgentCookies(agent);
    }
    return;
  }

  const viewer = await getViewer(honoRequestContext(c));
  if (!viewer) {
    return c.json({ error: { code: "unauthorized", message: "Sign in first." } }, 401);
  }

  c.set("viewer", viewer);
  await next();
});

apiApp.options("/mcp", (_c) => {
  const headers = new Headers();
  applyMcpCors(headers);
  return new Response(null, { status: 204, headers });
});

apiApp.post("/mcp", async (c) => {
  const authorization = c.req.header("authorization");
  const identity = await authenticateAgent(authorization);
  if (!identity) {
    const headers = new Headers({
      "www-authenticate": mcpChallenge(authorization ? "invalid_token" : undefined),
    });
    applyMcpCors(headers);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Unauthorized" },
      }),
      {
        status: 401,
        headers: { ...Object.fromEntries(headers), "content-type": "application/json" },
      },
    );
  }

  if (identity.record.oauth && identity.record.oauth.audience !== mcpResource()) {
    const headers = new Headers({ "www-authenticate": mcpChallenge("invalid_token") });
    applyMcpCors(headers);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Token audience does not match this server." },
      }),
      {
        status: 401,
        headers: { ...Object.fromEntries(headers), "content-type": "application/json" },
      },
    );
  }

  if (!identity.record.scopes.includes("vault:read")) {
    const headers = new Headers({ "www-authenticate": mcpScopeChallenge() });
    applyMcpCors(headers);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Missing vault:read scope" },
      }),
      {
        status: 403,
        headers: { ...Object.fromEntries(headers), "content-type": "application/json" },
      },
    );
  }

  try {
    await checkAgentRateLimit(identity.ownerId, "mcp:read", 120, 60);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 429) {
      console.error("MCP rate limit check failed", error);
    } else {
      const headers = new Headers({ "retry-after": "60" });
      applyMcpCors(headers);
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32000, message: error.message },
        }),
        {
          status: 429,
          headers: { ...Object.fromEntries(headers), "content-type": "application/json" },
        },
      );
    }
  }

  const server = createLoomaMcpServer(identity);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);

  const startedAt = Date.now();
  try {
    const response = await transport.handleRequest(c.req.raw);
    const headers = new Headers(response.headers);
    applyMcpCors(headers);
    console.log(
      JSON.stringify({
        event: "mcp.request",
        tokenId: identity.record.id,
        ownerId: identity.ownerId,
        oauthClientId: identity.record.oauth?.clientId,
        vaultId: identity.record.selection.vaultId,
        status: response.status,
        durationMs: Date.now() - startedAt,
      }),
    );
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    console.error("MCP request failed", error);
    const headers = new Headers();
    applyMcpCors(headers);
    headers.set("content-type", "application/json");
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32603, message: "Internal MCP error" },
      }),
      { status: 500, headers },
    );
  } finally {
    await persistAgentCookies(identity);
  }
});

apiApp.get("/mcp", (_c) => {
  const headers = new Headers({ allow: "POST, OPTIONS" });
  applyMcpCors(headers);
  headers.set("content-type", "application/json");
  return new Response(
    JSON.stringify({ error: { code: "method_not_allowed", message: "Use POST /mcp." } }),
    { status: 405, headers },
  );
});

registerApiRoutes(apiApp);

apiApp.get("/api/openapi.json", (c) => c.json(buildOpenApiDocument()));

apiApp.notFound(() =>
  Response.json({ error: { code: "not_found", message: "Route not found." } }, { status: 404 }),
);

apiApp.onError((error, _c) => {
  const { status, body } = apiErrorBody(error);
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
});
