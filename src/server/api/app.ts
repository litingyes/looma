import { OpenAPIHono } from "@hono/zod-openapi";
import type { AgentScope, Viewer } from "@/lib/types";
import { authenticateAgent, persistAgentCookies } from "../agent/service";
import { apiErrorBody } from "../http";
import { getViewer } from "../session";
import { createLoomaMcpServer } from "../mcp/server";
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
  return null;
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

    const scope = requiredAgentScope(c.req.method, c.req.path);
    if (!scope) {
      return c.json(
        {
          error: {
            code: "agent_write_not_supported",
            message: "Agent tokens are read-only for this route.",
          },
        },
        403,
        { "www-authenticate": 'Bearer error="insufficient_scope"' },
      );
    }

    if (!agent.record.scopes.includes(scope)) {
      return c.json(
        {
          error: {
            code: "insufficient_scope",
            message: `Agent token is missing the ${scope} scope.`,
            details: { required: scope },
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

apiApp.post("/mcp", async (c) => {
  const identity = await authenticateAgent(c.req.header("authorization"));
  if (!identity) {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Unauthorized" },
      },
      401,
      { "www-authenticate": 'Bearer realm="looma"' },
    );
  }

  if (!identity.record.scopes.includes("vault:read")) {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Missing vault:read scope" },
      },
      403,
      {
        "www-authenticate": 'Bearer error="insufficient_scope", scope="vault:read"',
      },
    );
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
    console.log(
      JSON.stringify({
        event: "mcp.request",
        tokenId: identity.record.id,
        vaultId: identity.record.selection.vaultId,
        status: response.status,
        durationMs: Date.now() - startedAt,
      }),
    );
    return response;
  } catch (error) {
    console.error("MCP request failed", error);
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32603, message: "Internal MCP error" },
      },
      500,
    );
  } finally {
    await persistAgentCookies(identity);
  }
});

apiApp.get("/mcp", (c) =>
  c.json({ error: { code: "method_not_allowed", message: "Use POST /mcp." } }, 405, {
    allow: "POST",
  }),
);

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
