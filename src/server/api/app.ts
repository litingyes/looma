import { OpenAPIHono } from "@hono/zod-openapi";
import { apiErrorBody } from "../http";
import { getViewer } from "../session";
import { honoRequestContext } from "./context";
import { openApiDocumentConfig } from "./openapi-config";
import { registerApiRoutes } from "./register";
import type { ApiEnv } from "./types";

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

  const viewer = await getViewer(honoRequestContext(c));
  if (!viewer) {
    return c.json({ error: { code: "unauthorized", message: "Sign in first." } }, 401);
  }

  c.set("viewer", viewer);
  await next();
});

registerApiRoutes(apiApp);

apiApp.doc("/api/openapi.json", openApiDocumentConfig);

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
