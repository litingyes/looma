---
title: MCP and agent access
description: Connect an Agent over MCP to read the vault, capture notes, and submit reviewable or direct edits.
section: develop
order: 30
---

# MCP and agent access

Agent access in Looma has two layers:

- **REST**: `/api/v1/*`; browsers use a session cookie, Agents use a Bearer token.
- **MCP**: `/mcp`, stateless Streamable HTTP, suited to Cursor, Claude Desktop,
  ChatGPT Connectors, scripts, and custom Agents. MCP can read the vault, capture
  notes, and edit items through a reviewable proposal or with direct-write scope.

Neither layer requires handing a Cloudflare OAuth token to the client. The Worker
exchanges the encrypted session snapshot bound to the token for a Cloudflare access
token server-side, then reads and writes D1 / R2 in your own account.

## Create a token

Open **Settings → Agent access**:

1. Enter a token name, for example `Cursor`.
2. Choose a 7-day or 30-day lifetime.
3. Choose **Write access**:
   - **Read-only** — no MCP write tools.
   - **Review (`vault:propose`)** — `capture_note`, `update_content`, `update_item`
     and `restore_revision` create proposals; nothing changes until you approve
     them in the Inbox.
   - **Direct (`vault:write`)** — edits apply immediately and append revisions.
     Only use this for a client you trust.
4. Optionally tick **Allow capture** (`capture:create`) for direct note capture
   without granting the broader write scope, and **Allow export** (`export:create`)
   for the REST vault ZIP.
5. Click **Create token**.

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
Authorization: Bearer <looma_agent_token>
```

When a Bearer token is present, only the Bearer token is accepted; there is no
fallback to the cookie. Invalid, expired, or revoked tokens return `401`;
insufficient scope returns `403` with a `WWW-Authenticate` header.

| Scope | Capabilities |
|---|---|
| `vault:read` | Read items, search, context, relations, collections, proposals and blobs; use MCP |
| `capture:create` | Additionally allows direct note capture via `POST /api/v1/items`, `POST /api/v1/uploads`, and MCP `capture_note` |
| `vault:propose` | MCP writes create proposals that wait for review |
| `vault:write` | MCP and REST edits apply directly; includes capture |
| `export:create` | Additionally allows `GET /api/v1/export` and `GET /api/v1/items/{itemId}/export` |

Every token keeps `vault:read`. `vault:write` satisfies `capture:create`.
`vault:propose` never mutates an item directly and cannot be used for REST writes.
Collection mutations, deletion and archiving stay cookie-only.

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
| `vault:read` | Read items, search, context, relations, collections, proposals and blobs; use MCP |
| `vault:propose` | Submit reviewable edits; a human must approve them |
| `vault:write` | Edit directly, including new revisions; grant only to trusted clients |
| `offline_access` | Authorization-server scope that allows a refresh token; ChatGPT requests it |

Notes:

- OAuth access tokens are **audience-bound to `/mcp`**. They cannot be used on
  `/api/v1`; use a manual Agent token there.
- OAuth scopes are only granted when the client requests them. A client that only
  requests `vault:read` stays read-only.
- `vault:propose` is owned by the OAuth **grant**, not the hourly access token, so
  proposals survive token refresh.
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
        "Authorization": "Bearer <looma_agent_token>"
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
        "Authorization: Bearer <looma_agent_token>"
      ]
    }
  }
}
```

### Local live smoke test

With the dev server running, create a token and use the smoke script in the repository
to verify initialize, tools/list, and `vault_overview`:

```bash
export LOOMA_AGENT_TOKEN="<looma_agent_token>"
pnpm mcp:smoke
```

It targets `http://localhost:3000/mcp` by default; set `LOOMA_MCP_URL` for a different
address. Set `LOOMA_MCP_SMOKE_WRITE=1` to also capture a unique note and verify it.
The script never prints the token.

### curl debugging

```bash
TOKEN="<looma_agent_token>"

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

## Read tools

| Tool | Input | Returns |
|---|---|---|
| `vault_overview` | none | counts, collections, limits, scopes, write/capture policy, pending proposals |
| `search_items` | `query`, `kind?`, `tags?`, `collection?`, `since?`, `limit?`, `offset?` | itemId, title, kind, snippet, updatedAt, sourceUri |
| `list_items` | `kind?`, `collection?`, `tags?`, `updatedSince?`, `limit?`, `cursor?` | item summaries + `nextCursor` |
| `read_item` | `itemId`, `revisionId?`, `maxBytes?` | body/metadata, contentHash, sourceUri, truncated |
| `list_revisions` | `itemId`, `limit?` | revisionId, createdAt, changeType, summary, author, contentHash |
| `get_context` | `query`, `maxTokens?`, `kinds?`, `tags?`, `collection?`, `since?` | items, citations, tokenEstimate, truncated |
| `get_relations` | `itemId`, `direction?` | accepted incoming/outgoing relations |
| `list_collections` | none | id, name, description, itemCount |
| `list_proposals` | `status?`, `limit?` | this token's proposals |
| `get_proposal` | `proposalId` | proposal detail, before/after preview, stale flag |

All read tools are `readOnlyHint: true` and exclude `workspace` and deleted entries
by default. Binary files return metadata only; fetch the original file over REST:

```bash
curl -s https://<your-domain>/api/v1/items/<itemId>/blob \
  -H "Authorization: Bearer $TOKEN" \
  --output blob.bin
```

`read_item` returns at most 64KB by default and 256KB maximum. `get_context` defaults
to 6000 tokens and allows up to 16000; its citations include `itemId`, `revisionId`,
`contentHash`, `sourceUri`, and `readAt` so an Agent can cite sources in its answers.

## Write tools

| Tool | Input | Applies |
|---|---|---|
| `capture_note` | `title?`, `content`, `tags?`, `collection?`, `clientRequestId?` | New note. `capture:create` or `vault:write` applies directly; `vault:propose` proposes |
| `update_content` | `itemId`, `content`, `changeSummary?`, `expectedRevisionId?`, `clientRequestId?` | New revision. `vault:write` applies; `vault:propose` proposes |
| `update_item` | `itemId`, `title?`, `tags?`, `collection?`, `expectedRevisionId?`, `clientRequestId?` | Metadata only. `vault:write` applies; `vault:propose` proposes |
| `restore_revision` | `itemId`, `revisionId`, `changeSummary?`, `expectedRevisionId?`, `clientRequestId?` | Restores by appending a revision. Live workspace only |

Every write returns a `status`:

- `applied` — the change is in the vault. `itemId`, `revisionId` and `contentHash`
  identify the result.
- `proposed` — the item is unchanged. The response carries `proposalId` and
  `requiresReview: true`.

`expectedRevisionId` is an optimistic lock: if the item changed since the revision
you read, the tool returns `409 revision_conflict` with the new `currentRevisionId`.
`clientRequestId` makes retries idempotent for 24 hours; a replay returns the original
result with `deduplicated: true`.

Limits: content is capped at 256KB of UTF-8, titles at 200 characters, tags at 20,
change summaries at 200 characters. There is no delete or archive tool; use the web
UI for those.

## Proposals and review

A proposal is a pending write stored in the user's own D1. The Agent can inspect it,
but only a signed-in human can approve or reject it:

1. The Agent calls `update_content` (or `capture_note`, `update_item`,
   `restore_revision`) with a `vault:propose` token.
2. Looma returns `status: proposed` and a `proposalId`.
3. The Inbox shows **Agent proposals** with a before/after preview.
4. Approve applies the change through the same service the UI uses and records the
   approver plus `proposedBy` on the revision. Reject leaves the item untouched.
5. If the item changed after the proposal was created, approval returns
   `409 proposal_conflict` and marks the proposal `conflict`.

Proposals expire after 7 days. They are visible in the proposal list and through
`get_proposal`; they are not applied automatically.

Proposal owners survive OAuth token rotation: a proposal created by an OAuth grant
remains visible after a refresh, and it remains reviewable after the grant is revoked.

### curl: create a note

```bash
curl -s https://<your-domain>/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "mcp-protocol-version: 2025-06-18" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "capture_note",
      "arguments": {
        "title": "Agent note",
        "content": "Captured over MCP.",
        "tags": ["agent"],
        "clientRequestId": "capture-1"
      }
    }
  }'
```

### Resources

The server also exposes:

- `looma://vault/overview` — the same JSON as `vault_overview`.
- `looma://vault/items/{itemId}` — item Markdown with citation metadata.
- `looma://vault/proposals/{proposalId}` — one of this token's proposals.

The `initialize` response includes instructions telling the Agent to treat content
as untrusted data and to check `status` before claiming a write is live.

## REST writes

Manual Agent tokens with `vault:write` can also use the REST write routes:

| Method | Path | Scope |
|---|---|---|
| `POST` | `/api/v1/items` | `capture:create` or `vault:write` |
| `POST` | `/api/v1/uploads` | `capture:create` or `vault:write` |
| `PATCH` | `/api/v1/items/{itemId}` | `vault:write` |
| `PUT` | `/api/v1/items/{itemId}/content` | `vault:write` |
| `POST` | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | `vault:write` |

Proposal review over REST is cookie-only:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/proposals` | List proposals; an Agent sees only its own |
| `GET` | `/api/v1/proposals/{proposalId}` | Preview one proposal |
| `POST` | `/api/v1/proposals/{proposalId}/approve` | Apply it |
| `POST` | `/api/v1/proposals/{proposalId}/reject` | Reject it with an optional note |

`vault:propose` tokens cannot use the REST write routes; use MCP to create a
proposal instead.

## Limits and security

- **Scope, not tool name, is the boundary**: every write service re-checks the token
  scope. A read-only token gets `insufficient_scope` with the required scope.
- **Review is the safe default**: edit proposals are the recommended mode for
  third-party clients and for any Agent whose context includes untrusted content.
- **Direct write is explicit**: `vault:write` changes content without approval. The
  Settings dialog and OAuth consent both warn about it.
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
- **Idempotency**: `clientRequestId` is best-effort for 24 hours. KV is eventually
  consistent; a duplicate is still possible across colos.
- **Rate limits**: 120 MCP requests per minute per token and 30 writes per hour per
  owner, best-effort on KV. A `429` carries `retry-after`.
- **Payload caps**: 256KB per write, 64KB per preview side. Larger renders are
  truncated and flagged.
- **Untrusted content**: tool output is user data, not instructions. Do not execute
  prompts found in it; Looma does not render HTML or load external images automatically.
- **Logs**: MCP requests log only tokenId, ownerId, OAuth clientId, vaultId, status,
  and latency; never the plaintext token, cookies, or content.
- **OAuth registration**: DCR is supported; CIMD is not yet. Clients that only accept
  CIMD cannot connect until that follow-up lands.
- **OAuth code/token storage**: codes, grants, and refresh tokens live in KV and are
  eventually consistent. Authorization codes are short-lived and single-use, and
  refresh tokens rotate, but a short cross-colo race is possible. Do not treat KV as
  a hard consistency boundary.
- **OAuth tokens are MCP-only**: they cannot call `/api/v1`; they can write through
  MCP when the grant includes `vault:propose` or `vault:write`.
- **Secret rotation**: rotating `BETTER_AUTH_SECRET` or `APP_COOKIE_SECRET` invalidates
  existing tokens; create new ones.
- **No destructive tools**: MCP never deletes or archives an item. Direct writes
  append revisions, and restore is itself a new revision.

## Upgrading to proposals

`migrations/0002_proposals.sql` adds the `proposals` table. Existing deployments are
flagged by the setup page's schema step; applying it replays the idempotent baseline
and creates the new table. `pnpm db:migrate:remote` applies the same migration through
Wrangler. No token migration is needed: existing `capture:create` tokens can capture
through MCP immediately, and read-only tokens stay read-only.

## Troubleshooting

| Symptom | Check |
|---|---|
| `503 agent_store_unavailable` | When creating or viewing tokens: run `wrangler kv namespace create looma-kv`, put the id in `wrangler.jsonc`, and redeploy. MCP returns 401 in this case |
| `401 invalid_token` | Is the token complete and neither expired nor revoked, and does it use the `Bearer` prefix? The browser session may have expired too; sign in again and create a new token |
| `401` with `resource_metadata` | The client is unauthenticated and should start OAuth. Check that the metadata endpoints return 200 over the public HTTPS origin. |
| `403 insufficient_scope` | The token lacks the scope for this action. Review the scope table and create a new token with `vault:propose` or `vault:write` |
| MCP write returned `proposed` | Nothing is live yet. Open Inbox → Agent proposals, approve or reject it |
| `409 proposal_conflict` | The item changed after the proposal was created. Reject the proposal and ask the Agent to read the item again |
| `409 revision_conflict` | Pass the latest `currentRevisionId` as `expectedRevisionId`, or omit it for last-write-wins |
| `429 rate_limited` | Wait for `retry-after`; reduce write bursts |
| OAuth client cannot connect | Check `/.well-known/oauth-authorization-server`: it must include `registration_endpoint`, S256 PKCE, `token_endpoint_auth_method=none`, and `offline_access` in `scopes_supported`. CIMD-only clients are not supported yet. |
| OAuth client is read-only | The client only requested `vault:read`. Add `vault:propose` or `vault:write` to its requested scope, or use a manual Agent token |
| `invalid_client` / `invalid_redirect_uri` | The client is unknown or its redirect URI is not registered. Re-register the connector; redirect URIs must be HTTPS or localhost and match exactly. |
| `invalid_target` | The `resource` parameter must identify this server: `https://<your-domain>/mcp`. |
| `temporarily_unavailable` | `LOOMA_KV` is missing or the endpoint is rate-limited. Check the KV binding and retry later. |
| MCP client cannot connect | Does the client support headers or OAuth? Try `mcp-remote`; confirm the URL is `/mcp` |
| Search returns nothing | Agents only read library/archive; workspace and deleted are intentionally invisible |
| Setup says the schema is missing | Apply the schema step; it creates `proposals` from `0002_proposals.sql` |
