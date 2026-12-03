import type { Viewer } from "@/lib/types";
import { getSessionUser, type SessionUser } from "./auth";
import type { RequestContext } from "./context";
import { ApiError } from "./errors";

function toViewer(session: SessionUser): Viewer {
  return {
    id: session.user.id,
    name: session.user.name ?? "Looma user",
    email: session.user.email ?? "",
    demo: session.demo,
  };
}

export async function getViewer(ctx: RequestContext): Promise<Viewer | null> {
  const session = await getSessionUser(ctx.headers);
  return session ? toViewer(session) : null;
}

export async function requireViewer(ctx: RequestContext): Promise<Viewer> {
  if (ctx.actor) {
    return {
      id: ctx.actor.id,
      name: ctx.actor.name,
      email: "",
      demo: false,
    };
  }

  const viewer = await getViewer(ctx);
  if (!viewer) throw new ApiError(401, "unauthorized", "Sign in first.");
  return viewer;
}
