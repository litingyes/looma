import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { apiApp } from "@/server/api/app";

const startHandler = createStartHandler(defaultStreamHandler);

function isApiPath(pathname: string) {
  return (
    pathname === "/api/openapi.json" ||
    pathname === "/api/v1" ||
    pathname.startsWith("/api/v1/") ||
    pathname === "/mcp"
  );
}

export default createServerEntry({
  fetch(request, opts) {
    const url = new URL(request.url);
    if (isApiPath(url.pathname)) {
      return apiApp.fetch(request);
    }
    return startHandler(request, opts);
  },
});
