import { createFileRoute } from "@tanstack/react-router";
import { createAuth, isAuthConfigured } from "@/server/auth";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAuthConfigured()) {
          return new Response(
            JSON.stringify({
              error: "auth_not_configured",
              message: "Set BETTER_AUTH_SECRET and CLOUDFLARE_OAUTH_CLIENT_SECRET in .env.local.",
            }),
            { status: 503, headers: { "content-type": "application/json" } },
          );
        }
        return createAuth().handler(request);
      },
      POST: async ({ request }) => {
        if (!isAuthConfigured()) {
          return new Response(
            JSON.stringify({
              error: "auth_not_configured",
              message: "Set BETTER_AUTH_SECRET and CLOUDFLARE_OAUTH_CLIENT_SECRET in .env.local.",
            }),
            { status: 503, headers: { "content-type": "application/json" } },
          );
        }
        return createAuth().handler(request);
      },
    },
  },
});
