import type { Context } from "hono";
import type { RequestContext } from "../context";

export function honoRequestContext(c: Context): RequestContext {
  return {
    headers: c.req.raw.headers,
    appendSetCookie(cookie) {
      c.header("set-cookie", cookie, { append: true });
    },
  };
}
