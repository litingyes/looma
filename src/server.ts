import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { apiApp } from "@/server/api/app";
import { oauthApp } from "@/server/oauth/app";

const startHandler = createStartHandler(defaultStreamHandler);

function isApiPath(pathname: string) {
  return (
    pathname === "/api/openapi.json" ||
    pathname === "/api/v1" ||
    pathname.startsWith("/api/v1/") ||
    pathname === "/mcp"
  );
}

function isOAuthApiPath(pathname: string) {
  return (
    pathname === "/.well-known/oauth-protected-resource" ||
    pathname.startsWith("/.well-known/oauth-protected-resource/") ||
    pathname === "/.well-known/oauth-authorization-server" ||
    pathname === "/oauth/register" ||
    pathname === "/oauth/token" ||
    pathname === "/oauth/revoke"
  );
}

export default createServerEntry({
  fetch(request, opts) {
    const url = new URL(request.url);
    if (isOAuthApiPath(url.pathname)) {
      return oauthApp.fetch(request);
    }
    if (isApiPath(url.pathname)) {
      return apiApp.fetch(request);
    }
    return startHandler(request, opts);
  },
});
