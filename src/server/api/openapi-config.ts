export const openApiDocumentConfig = {
  openapi: "3.1.0",
  info: {
    title: "Looma API",
    version: "1.0.0",
    description:
      "Looma uses the Better Auth session cookie and the selected Cloudflare account cookie. Demo mode returns an in-memory workspace.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
      },
    },
  },
  security: [{ cookieAuth: [] }],
};
