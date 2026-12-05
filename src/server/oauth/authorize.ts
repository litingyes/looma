import type { RequestContext } from "../context";
import { requireViewer } from "../session";
import { readSelection } from "../cloudflare";
import { getWorkspace, getWorkspaceStatus } from "../workspace";
import { resolveAgentSession } from "../agent/record";
import { clientDisplayName, getOAuthClient, hasRedirectUri, parseScopeString } from "./clients";
import { createAuthorizationCode } from "./codes";
import { OAuthError } from "./errors";
import { oauthOrigin } from "./metadata";
import { isValidCodeChallenge } from "./pkce";
import { normalizeResource } from "./resource";
import {
  type MCPScope,
  type OAuthAuthorizeError,
  type OAuthAuthorizeParams,
  type OAuthAuthorizeRequest,
  type OAuthAuthorizeView,
} from "./types";

type RawAuthorizeInput = Record<string, unknown>;

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function parseAuthorizeParams(input: RawAuthorizeInput): OAuthAuthorizeParams {
  return {
    responseType: stringValue(input.response_type),
    clientId: stringValue(input.client_id),
    redirectUri: stringValue(input.redirect_uri),
    state: stringValue(input.state),
    codeChallenge: stringValue(input.code_challenge),
    codeChallengeMethod: stringValue(input.code_challenge_method),
    scope: stringValue(input.scope) || "vault:read",
    resource: stringValue(input.resource),
  };
}

function errorFrom(
  error: string,
  description: string,
  request?: OAuthAuthorizeRequest,
): OAuthAuthorizeError {
  return {
    error,
    description,
    ...(request
      ? {
          redirectUrl: authorizeRedirectUrl(request, {
            error,
            errorDescription: description,
          }),
        }
      : {}),
  };
}

export type AuthorizeLoadResult =
  | { ok: true; request: OAuthAuthorizeRequest }
  | { ok: false; error: OAuthAuthorizeError };

export async function loadAuthorizeRequest(raw: RawAuthorizeInput): Promise<AuthorizeLoadResult> {
  const params = parseAuthorizeParams(raw);

  if (!params.clientId) {
    return { ok: false, error: errorFrom("invalid_request", "client_id is required.") };
  }

  const client = await getOAuthClient(params.clientId);
  if (!client) {
    return { ok: false, error: errorFrom("invalid_client", "Unknown client.") };
  }

  if (!params.redirectUri || !hasRedirectUri(client, params.redirectUri)) {
    return {
      ok: false,
      error: errorFrom("invalid_request", "redirect_uri is not registered for this client."),
    };
  }

  const baseRequest: OAuthAuthorizeRequest = {
    params,
    client,
    scopes: [],
    resource: "",
    redirectUri: params.redirectUri,
  };

  if (params.responseType !== "code") {
    return {
      ok: false,
      error: errorFrom(
        "unsupported_response_type",
        "Only response_type=code is supported.",
        baseRequest,
      ),
    };
  }

  if (params.state.length > 1024) {
    return {
      ok: false,
      error: errorFrom("invalid_request", "state is too long.", baseRequest),
    };
  }

  if (params.codeChallengeMethod !== "S256" || !isValidCodeChallenge(params.codeChallenge)) {
    return {
      ok: false,
      error: errorFrom("invalid_request", "A valid S256 code_challenge is required.", baseRequest),
    };
  }

  let scopes: MCPScope[];
  try {
    scopes = parseScopeString(params.scope);
  } catch (error) {
    const description =
      error instanceof OAuthError ? error.description : "The requested scope is invalid.";
    return { ok: false, error: errorFrom("invalid_scope", description, baseRequest) };
  }

  let resource: string;
  try {
    resource = normalizeResource(params.resource);
  } catch (error) {
    const description =
      error instanceof OAuthError ? error.description : "The resource is invalid.";
    return { ok: false, error: errorFrom("invalid_target", description, baseRequest) };
  }

  return {
    ok: true,
    request: {
      params,
      client,
      scopes,
      resource,
      redirectUri: params.redirectUri,
    },
  };
}

export function authorizeRedirectUrl(
  request: OAuthAuthorizeRequest,
  options: {
    code?: string;
    error?: string;
    errorDescription?: string;
  },
) {
  const url = new URL(request.redirectUri);
  url.searchParams.set("iss", oauthOrigin());

  if (request.params.state) url.searchParams.set("state", request.params.state);
  if (options.code) url.searchParams.set("code", options.code);
  if (options.error) url.searchParams.set("error", options.error);
  if (options.errorDescription) {
    url.searchParams.set("error_description", options.errorDescription);
  }
  return url.toString();
}

export type AuthorizeViewResult =
  | { kind: "view"; view: OAuthAuthorizeView }
  | { kind: "redirect"; redirectUrl: string }
  | { kind: "error"; error: OAuthAuthorizeError };

export async function getAuthorizeViewForParams(
  ctx: RequestContext,
  raw: RawAuthorizeInput,
): Promise<AuthorizeViewResult> {
  const viewer = await requireViewer(ctx);

  const loaded = await loadAuthorizeRequest(raw);
  if (!loaded.ok) {
    if (loaded.error.redirectUrl) {
      return { kind: "redirect", redirectUrl: loaded.error.redirectUrl };
    }
    return { kind: "error", error: loaded.error };
  }

  const selection = await readSelection(ctx);
  const status = await getWorkspaceStatus(ctx);
  const redirectHost = (() => {
    try {
      return new URL(loaded.request.redirectUri).host;
    } catch {
      return loaded.request.redirectUri;
    }
  })();

  const view: OAuthAuthorizeView = {
    clientId: loaded.request.client.clientId,
    clientName: clientDisplayName(loaded.request.client),
    redirectUri: loaded.request.redirectUri,
    redirectHost,
    scopes: loaded.request.scopes,
    accountName: selection?.accountName,
    accountId: selection?.cloudflareAccountId,
    vaultId: selection?.vaultId,
    demo: viewer.demo,
    workspaceReady: status.demo || status.connected,
  };

  return { kind: "view", view };
}

export type OAuthDecision = "allow" | "deny";

export async function approveAuthorizeRequest(
  ctx: RequestContext,
  raw: RawAuthorizeInput,
  decision: OAuthDecision,
): Promise<{ redirectUrl: string }> {
  const viewer = await requireViewer(ctx);
  if (decision !== "allow" && decision !== "deny") {
    throw new OAuthError(400, "invalid_request", "decision must be allow or deny.");
  }

  const loaded = await loadAuthorizeRequest(raw);
  if (!loaded.ok) {
    if (loaded.error.redirectUrl) {
      return { redirectUrl: loaded.error.redirectUrl };
    }
    throw new OAuthError(400, loaded.error.error, loaded.error.description);
  }

  const request = loaded.request;
  if (decision === "deny") {
    return {
      redirectUrl: authorizeRedirectUrl(request, {
        error: "access_denied",
        errorDescription: "The resource owner denied the request.",
      }),
    };
  }

  try {
    await getWorkspace(ctx);
    const session = await resolveAgentSession(ctx);
    const { code } = await createAuthorizationCode({
      clientId: request.client.clientId,
      redirectUri: request.redirectUri,
      codeChallenge: request.params.codeChallenge,
      scopes: request.scopes,
      resource: request.resource,
      userId: viewer.id,
      selection: session.selection,
      sealedCookies: session.sealedCookies,
    });
    return {
      redirectUrl: authorizeRedirectUrl(request, { code }),
    };
  } catch (error) {
    const description =
      error instanceof Error ? error.message : "The authorization request could not be completed.";
    return {
      redirectUrl: authorizeRedirectUrl(request, {
        error: "server_error",
        errorDescription: description,
      }),
    };
  }
}
