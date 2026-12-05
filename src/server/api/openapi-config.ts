export const openApiDocumentConfig = {
  openapi: "3.1.0",
  info: {
    title: "Looma API",
    version: "1.0.0",
    description:
      "Looma accepts the Better Auth session cookie for the browser UI and a Bearer agent token for external agents. Agent tokens are read-only by default and may optionally carry capture:create, vault:propose, vault:write or export:create. vault:propose creates reviewable changes; vault:write edits directly. Demo mode returns an in-memory workspace.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
      },
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "looma_agent",
        description: "Looma agent token created in Settings. Send `Authorization: Bearer <token>`.",
      },
    },
  },
  security: [{ cookieAuth: [] }, { bearerAuth: [] }] as Array<{ [name: string]: string[] }>,
};
