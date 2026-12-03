import type { Context } from "hono";
import type { RequestContext } from "../context";
import type { ApiEnv } from "./types";

export function honoRequestContext(c: Context): RequestContext {
  return {
    headers: c.req.raw.headers,
    appendSetCookie(cookie) {
      c.header("set-cookie", cookie, { append: true });
    },
  };
}

export function apiRequestContext(c: Context<ApiEnv>): RequestContext {
  return c.get("agent")?.context ?? honoRequestContext(c);
}
