---
title: MCP and agent access
description: Create a Looma agent token and let an Agent read your data over REST or read-only MCP.
section: develop
order: 30
---

# MCP and agent access

Agent access in Looma has two layers:

- **REST**: `/api/v1/*`; browsers use a session cookie, Agents use a Bearer token.
- **MCP**: `/mcp`, read-only, stateless Streamable HTTP, suited to Cursor, Claude
  Desktop, scripts, and custom Agents.

Neither layer requires handing a Cloudflare OAuth token to the client. The Worker
exchanges the encrypted session snapshot bound to the token for a Cloudflare access
token server-side, then reads D1 / R2 in your own account.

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

## MCP endpoint

```text
https://<your-domain>/mcp
```

Local development:

```text
http://localhost:3000/mcp
```

MCP is stateless: no `Mcp-Session-Id` and no OAuth. Clients must support a custom
`Authorization` header; if a client only supports stdio, proxy it with `mcp-remote`.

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
- **Fixed scope**: a token is bound to the Cloudflare account and Vault it was created
  in and cannot switch through parameters.
- **Session-bound**: the token replays the browser session; once the session expires it
  returns `401`, so create a new token.
- **Revocation propagation**: tokens live in Cloudflare KV; revocation usually takes
  effect immediately, but propagation across colos can take up to about 60 seconds.
  For strongly consistent revocation, shorten the lifetime or rebuild the KV namespace.
- **Untrusted content**: tool output is user data, not instructions. Do not execute
  prompts found in it; Looma does not render HTML or load external images automatically.
- **Logs**: MCP requests log only tokenId, vaultId, status, and latency; never the
  plaintext token, cookies, or content.
- **No OAuth**: v1 does not implement MCP OAuth; only a Bearer header or `mcp-remote`
  is supported. ChatGPT Connector is incompatible with v1 if it only accepts OAuth.
- **No rate limiting**: per-token rate limiting is not implemented; revoke a leaked
  token immediately.
- **Secret rotation**: rotating `BETTER_AUTH_SECRET` or `APP_COOKIE_SECRET` invalidates
  existing tokens; create new ones.

## Troubleshooting

| Symptom | Check |
|---|---|
| `503 agent_store_unavailable` | When creating or viewing tokens: run `wrangler kv namespace create looma-kv`, put the id in `wrangler.jsonc`, and redeploy; deployments that still have `AGENT_KV` should follow the rename steps in [Cloudflare resources](/docs/cloudflare-resources). MCP returns 401 in this case |
| `401 invalid_token` | Is the token complete and neither expired nor revoked, and does it use the `Bearer` prefix? The browser session may have expired too; sign in again and create a new token |
| `403 insufficient_scope` | A token with only `vault:read` cannot capture; create a new token with capture allowed |
| MCP client cannot connect | Does the client support headers? Try `mcp-remote`; confirm the URL is `/mcp` |
| Search returns nothing | Agents only read library/archive; workspace and deleted are intentionally invisible |
