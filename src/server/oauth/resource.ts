import { OAuthError } from "./errors";
import { mcpResource, oauthOrigin } from "./metadata";

/**
 * Normalize an RFC 8707 resource indicator to this MCP server's canonical URI.
 * Clients sometimes send the origin without the /mcp path; both identify this
 * single resource, so collapse them to `${origin}/mcp`.
 */
export function normalizeResource(value?: string | null): string {
  const canonical = mcpResource();
  if (!value) return canonical;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OAuthError(400, "invalid_target", "The resource parameter is not a valid URI.");
  }

  const origin = oauthOrigin();
  const path = url.pathname.replace(/\/+$/, "");
  if (url.origin !== origin || (path !== "/mcp" && path !== "")) {
    throw new OAuthError(
      400,
      "invalid_target",
      "The resource parameter does not identify this server.",
    );
  }
  return canonical;
}
