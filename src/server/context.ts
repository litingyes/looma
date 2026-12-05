import { appendResponseHeader, getRequest } from "@tanstack/react-start/server";
import type { AgentScope } from "@/lib/types";

export interface RequestActor {
  id: string;
  name: string;
  type: "user" | "agent";
  scopes: AgentScope[];
  tokenId?: string;
  ownerId?: string;
}

export interface RequestContext {
  headers: Headers;
  appendSetCookie(cookie: string): void;
  actor?: RequestActor;
}

export function serverRequestContext(): RequestContext {
  const request = getRequest();
  return {
    headers: request.headers,
    appendSetCookie(cookie) {
      appendResponseHeader("set-cookie", cookie);
    },
  };
}

export function readCookie(headers: Headers, name: string): string | undefined {
  const raw = headers.get("cookie");
  if (!raw) return undefined;

  for (const part of raw.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;

    const key = part.slice(0, separator).trim();
    if (key !== name) continue;

    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return undefined;
}
