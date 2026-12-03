import { OpenAPIHono } from "@hono/zod-openapi";
import { openApiDocumentConfig } from "./openapi-config";
import { apiRouteDefinitions } from "./routes";

export function buildOpenApiDocument() {
  const app = new OpenAPIHono();

  for (const route of apiRouteDefinitions) {
    app.openapi(
      route as never,
      (() => new Response("{}", { headers: { "content-type": "application/json" } })) as never,
    );
  }

  const document = app.getOpenAPIDocument(openApiDocumentConfig);
  return {
    ...document,
    components: {
      ...document.components,
      securitySchemes: openApiDocumentConfig.components.securitySchemes,
    },
  };
}
