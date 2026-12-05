import { MCP_SCOPE_OFFLINE, MCP_SCOPE_PROPOSE, MCP_SCOPE_READ, MCP_SCOPE_WRITE } from "./types";

export function oauthOrigin() {
  const raw = process.env.APP_ORIGIN ?? "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function mcpResource() {
  return `${oauthOrigin()}/mcp`;
}

export function resourceMetadataUrl() {
  return `${oauthOrigin()}/.well-known/oauth-protected-resource`;
}

export function protectedResourceMetadata() {
  const origin = oauthOrigin();
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: [MCP_SCOPE_READ, MCP_SCOPE_PROPOSE, MCP_SCOPE_WRITE],
    bearer_methods_supported: ["header"],
    resource_documentation: `${origin}/docs/mcp`,
  };
}

export function authorizationServerMetadata() {
  const origin = oauthOrigin();
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    scopes_supported: [MCP_SCOPE_READ, MCP_SCOPE_PROPOSE, MCP_SCOPE_WRITE, MCP_SCOPE_OFFLINE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    response_modes_supported: ["query"],
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${origin}/docs/mcp`,
  };
}
