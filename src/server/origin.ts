import { getRequest } from "@tanstack/react-start/server";
import { ApiError } from "./errors";

export function assertSameOrigin() {
  const request = getRequest();
  const origin = request.headers.get("origin");
  if (!origin) return;

  const allowed = new Set([new URL(request.url).origin, process.env.APP_ORIGIN].filter(Boolean));
  if (!allowed.has(origin)) {
    throw new ApiError(403, "origin_not_allowed", "Origin is not allowed.");
  }
}
