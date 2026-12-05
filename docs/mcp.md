---
title: MCP and agent access
description: Use an Agent token or MCP OAuth 2.1 to read your data over REST or read-only MCP.
section: develop
order: 30
---

# MCP and agent access

Agent access in Looma has two layers:

- **REST**: `/api/v1/*`; browsers use a session cookie, Agents use a Bearer token.
- **MCP**: `/mcp`, read-only, stateless Streamable HTTP, suited to Cursor, Claude
  Desktop, ChatGPT Connectors, scripts, and custom Agents.

MCP supports both a manual Agent Bearer token and OAuth 2.1. Neither layer requires
handing a Cloudflare OAuth token to the client. The Worker exchanges the encrypted
session snapshot bound to the token for a Cloudflare access token server-side, then
reads D1 / R2 in your own account.

## Create a token

Open **Settings → Agent access**:

1. Enter a token name, for example `Cursor`.
2. Choose a 7-day or 30-day lifetime.
3. Tick **Allow capture** if the Agent should create notes/files; tick **Allow export**
   if it should download the vault ZIP. Otherwise the token only gets `vault:read`.
4. Click **Create token**.

The plaintext token is shown only once, in the form:

```text
looma_agent_xxxxxxxxxxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Looma stores only its SHA-256; once the panel closes it cannot be viewed again. If
you lose it, revoke it and create a new one.

> The token is bound to the browser session that created it. Signing out does not
> revoke it; revoke it manually in Settings.
> In demo mode tokens live in memory and are lost when the dev server restarts.

## Authentication

REST and MCP both use the same header:

```http
Authorization: Bearer looma_agent_...
```

When a Bearer token is present, only the Bearer token is accepted; there is no
fallback to the cookie. Invalid, expired, or revoked tokens return `401`;
insufficient scope returns `403` with a `WWW-Authenticate` header.

| Scope | Capabilities |
|---|---|
| `vault:read` | Read items, search, context, relations, collections, and blobs; use MCP |
| `capture:create` | Additionally allows `POST /api/v1/items` and `POST /api/v1/uploads` |
| `export:create` | Additionally allows `GET /api/v1/export` and `GET /api/v1/items/{itemId}/export` |

Agent tokens cannot write, delete, restore, archive, manage collections, or manage
tokens. Collection mutations are cookie-only. MCP itself never exports; export is a
REST download.

## OAuth 2.1

MCP clients that only support OAuth can use Looma's built-in authorization server.
The manual Agent Bearer token continues to work.

| Endpoint | Purpose |
|---|---|
| `GET /.well-known/oauth-protected-resource` | Protected Resource Metadata (RFC 9728) |
| `GET /.well-known/oauth-authorization-server` | Authorization Server Metadata (RFC 8414) |
| `POST /oauth/register` | Dynamic Client Registration (RFC 7591) |
| `GET /oauth/authorize` | Browser consent page |
| `POST /oauth/token` | Authorization code / refresh token |
| `POST /oauth/revoke` | Token revocation |

The flow:

1. The client calls `POST /mcp` without a token. Looma returns `401` with a
   `WWW-Authenticate` header that points at the protected resource metadata.
2. The client reads the resource metadata and authorization server metadata.
3. The client registers with `POST /oauth/register`; Looma returns a public
   `client_id` and no client secret.
4. The client opens `/oauth/authorize` with `response_type=code`, `client_id`,
   the registered `redirect_uri`, `state`, an S256 `code_challenge`, and the
   canonical `resource` (`https://<your-domain>/mcp`).
5. If needed, the user signs in to Looma. The consent page shows the client,
   redirect host, scopes, Cloudflare account, and vault.
6. The client exchanges the code at `/oauth/token` with `code_verifier`. Looma
   returns an access token (1 hour) and, when `offline_access` was granted, a
   refresh token (30 days, rotated on every refresh).
7. The client calls `/mcp` with `Authorization: Bearer <access_token>`.

Scopes:

| Scope | Meaning |
|---|---|
| `vault:read` | Read items, search, context, relations, collections, and blobs; use MCP |
| `offline_access` | Authorization-server scope that allows a refresh token; ChatGPT requests it |

Notes:

- OAuth access tokens are **audience-bound to `/mcp`**. They cannot be used on
  `/api/v1`; use a manual Agent token there.
- `offline_access` must be listed in the authorization server metadata for
  ChatGPT to request refresh tokens. Looma does.
- Dynamic Client Registration is supported. Client ID Metadata Documents (CIMD)
  are not yet implemented; clients that only support CIMD cannot connect.
- A grant is bound to the Cloudflare account and vault selected at consent time.
  Switch accounts/vaults by revoking the grant and authorizing again.
- The workspace must be ready before the consent page allows access.
- Revoke a connection in **Settings → MCP OAuth**.
- In demo mode the client registry, codes, and tokens live in memory and are
  lost when the dev server restarts.

### ChatGPT / Claude

Add the MCP URL as a custom connector:

```text
https://<your-domain>/mcp
```

Choose OAuth when the client asks for authentication. Looma discovers the
metadata, registers the client, and shows the consent page. No manual token or
client secret is needed. If a client supports custom headers instead, use an
Agent Bearer token from Settings.

### Discovery check

```bash
curl -s https://<your-domain>/.well-known/oauth-protected-resource
curl -s https://<your-domain>/.well-known/oauth-authorization-server
```

The second document must include `registration_endpoint`,
`code_challenge_methods_supported: ["S256"]`,
`token_endpoint_auth_methods_supported: ["none"]`, and `offline_access` in
`scopes_supported`.

## MCP endpoint

```text
https://<your-domain>/mcp
```

Local development:

```text
http://localhost:3000/mcp
```

MCP is stateless: no `Mcp-Session-Id` is required. Clients can authenticate with
an Agent Bearer token or OAuth 2.1. If a client only supports stdio, proxy it with
`mcp-remote`.

### Cursor

```json
{
  "mcpServers": {
    "looma": {
      "url": "https://<your-domain>/mcp",
      "headers": {
        "Authorization": "Bearer looma_agent_..."
      }
    }
  }
}
```

### Claude Desktop / stdio proxy

```json
{
  "mcpServers": {
    "looma": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-domain>/mcp",
        "--header",
        "Authorization: Bearer looma_agent_..."
      ]
    }
  }
}
```

### Local live smoke test

With the dev server running, create a token and use the smoke script in the repository
to verify initialize, tools/list, and `vault_overview`:

```bash
export LOOMA_AGENT_TOKEN="looma_agent_..."
pnpm mcp:smoke
```

It targets `http://localhost:3000/mcp` by default; set `LOOMA_MCP_URL` for a different
address. The script only sends read-only requests and never prints the token.

### curl debugging

```bash
TOKEN="looma_agent_..."

curl -s https://<your-domain>/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-06-18",
      "capabilities": {},
      "clientInfo": { "name": "curl", "version": "0.0.1" }
    }
  }'
```

Once you have the `protocolVersion`, send it on later requests:

```http
mcp-protocol-version: 2025-06-18
```

## Tools

| Tool | Input | Returns |
|---|---|---|
| `vault_overview` | none | counts, kinds, search capabilities, limits, scopes |
| `search_items` | `query`, `kind?`, `tags?`, `since?`, `limit?` | itemId, title, kind, snippet, updatedAt, sourceUri |
| `read_item` | `itemId`, `revisionId?`, `maxBytes?` | body/metadata, contentHash, sourceUri, truncated |
| `get_context` | `query`, `maxTokens?`, `kinds?`, `tags?`, `since?` | items, citations, tokenEstimate, truncated |
| `get_relations` | `itemId`, `direction?` | accepted incoming/outgoing relations |

All tools are `readOnlyHint: true` and exclude `workspace` and deleted entries by
default. Binary files return metadata only; fetch the original file over REST:

```bash
curl -s https://<your-domain>/api/v1/items/<itemId>/blob \
  -H "Authorization: Bearer $TOKEN" \
  --output blob.bin
```

`read_item` returns at most 64KB by default and 256KB maximum. `get_context` defaults
to 6000 tokens and allows up to 16000; its citations include `itemId`, `revisionId`,
`contentHash`, `sourceUri`, and `readAt` so an Agent can cite sources in its answers.

## Limits and security

- **Read-only**: MCP offers no create/update/delete/propose or export; use the REST API
  or the Web UI for those operations.
- **Fixed scope**: a token or OAuth grant is bound to the Cloudflare account and Vault
  it was created in and cannot switch through parameters.
- **Session-bound**: both Agent tokens and OAuth tokens replay the browser session;
  once the session expires they return `401`, so sign in and authorize again.
- **Audience**: OAuth access tokens are accepted only by `/mcp`; `/api/v1` rejects
  them. Manual Agent tokens continue to work on both.
- **Revocation propagation**: tokens and grants live in Cloudflare KV; revocation
  usually takes effect immediately, but propagation across colos can take up to about
  60 seconds. For strongly consistent revocation, shorten the lifetime or rebuild the
  KV namespace.
- **Untrusted content**: tool output is user data, not instructions. Do not execute
  prompts found in it; Looma does not render HTML or load external images automatically.
- **Logs**: MCP requests log only tokenId, OAuth clientId, vaultId, status, and latency;
  never the plaintext token, cookies, or content.
- **OAuth registration**: DCR is supported; CIMD is not yet. Clients that only accept
  CIMD cannot connect until that follow-up lands.
- **OAuth code/token storage**: codes, grants, and refresh tokens live in KV and are
  eventually consistent. Authorization codes are short-lived and single-use, and
  refresh tokens rotate, but a short cross-colo race is possible. Do not treat KV as
  a hard consistency boundary.
- **Rate limiting**: OAuth register/token/revoke endpoints use a best-effort
  fixed-window limit. MCP requests themselves still have no per-token rate limit;
  revoke a leaked token immediately.
- **OAuth tokens are MCP-only**: they cannot capture, export, or call `/api/v1`.
- **Secret rotation**: rotating `BETTER_AUTH_SECRET` or `APP_COOKIE_SECRET` invalidates
  existing tokens; create new ones.

## Troubleshooting

| Symptom | Check |
|---|---|
| `503 agent_store_unavailable` | When creating or viewing tokens: run `wrangler kv namespace create looma-kv`, put the id in `wrangler.jsonc`, and redeploy; deployments that still have `AGENT_KV` should follow the rename steps in [Cloudflare resources](/docs/cloudflare-resources). MCP returns 401 in this case |
| `401 invalid_token` | Is the token complete and neither expired nor revoked, and does it use the `Bearer` prefix? The browser session may have expired too; sign in again and create a new token |
| `401` with `resource_metadata` | The client is unauthenticated and should start OAuth. Check that the metadata endpoints return 200 over the public HTTPS origin. |
| `403 insufficient_scope` | A token with only `vault:read` cannot capture; create a new token with capture allowed |
| OAuth client cannot connect | Check `/.well-known/oauth-authorization-server`: it must include `registration_endpoint`, S256 PKCE, `token_endpoint_auth_method=none`, and `offline_access` in `scopes_supported`. CIMD-only clients are not supported yet. |
| `invalid_client` / `invalid_redirect_uri` | The client is unknown or its redirect URI is not registered. Re-register the connector; redirect URIs must be HTTPS or localhost and match exactly. |
| `invalid_target` | The `resource` parameter must identify this server: `https://<your-domain>/mcp`. |
| `temporarily_unavailable` | `LOOMA_KV` is missing or the endpoint is rate-limited. Check the KV binding and retry later. |
| MCP client cannot connect | Does the client support headers or OAuth? Try `mcp-remote`; confirm the URL is `/mcp` |
| Search returns nothing | Agents only read library/archive; workspace and deleted are intentionally invisible |
