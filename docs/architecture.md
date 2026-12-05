---
title: Architecture
description: Looma's data boundaries, request flow, and deployment shape.
section: concepts
order: 20
---

# Looma architecture

```text
Browser
├── /docs/*                SSG (prerendered, English)
├── /zh/docs/*             SSG (prerendered, Chinese)
├── SSR loaders            TanStack server functions
└── Browser interaction    Orval client + React Query
                              │
                              ▼
src/server.ts (custom server entry)
├── /api/v1/*              Hono + @hono/zod-openapi
├── /api/openapi.json      OpenAPI 3.1
└── Other paths            TanStack Start SSR
                              │
                              ▼
Shared service layer
├── demo store (DEMO_MODE=1)
└── live data plane
    ├── Drizzle ORM + official Cloudflare SDK (D1 REST)
    └── R2 object API
```

## Boundaries

- There is no auth database. Better Auth runs in stateless mode; session and
  account material live in encrypted cookies.
- There is no central content store. Items, Revisions, and Blobs live in the
  user's own D1 / R2.
- The Worker is a stateless UI/API host and does not persist Cloudflare access
  tokens.
- The data plane is swappable: `DEMO_MODE=1` uses an in-memory workspace;
  production reaches Cloudflare REST over OAuth by default. D1 queries and the
  accounts list go through the official `cloudflare` SDK; R2 objects go through
  `fetch`, because R2 requires the `/` in keys to be sent as-is.
- Cloudflare access tokens are never sent to the browser.

## Runtime topology

`src/server.ts` is a custom server entry:

- `/api/v1/*` and `/api/openapi.json` go to Hono.
- Every other request goes to TanStack Start's `createStartHandler`, which
  handles SSR and server functions.
- `/api/auth/*` is still a TanStack server route, handed to Better Auth.

SSR loaders call the server functions in `src/server/functions.ts`; browser
mutations call the Orval client in `src/lib/api/generated`. Both go through
`src/server/services/*`, so authentication, workspace resolution, and domain
logic live in one place.

## Request context

`RequestContext` abstracts the two request entry points:

```ts
interface RequestContext {
  headers: Headers;
  appendSetCookie(cookie: string): void;
}
```

- TanStack server functions use `serverRequestContext()`, with set-cookie going
  through `appendResponseHeader`.
- Hono uses `honoRequestContext(c)`, with set-cookie going through
  `c.header(..., { append: true })`.
- Cloudflare OAuth token refresh can write back the Better Auth cookie on both
  entry points.

## Workspace readiness

Sign-in lands on `/setup/cloudflare`, which is a gate rather than a plain form:

- `getWorkspaceSetup` (GET) performs read-only checks against the selected
  account: OAuth token, account, D1 `looma-db`, the baseline schema, R2
  `looma-blobs`, and the `vault_default` row. The result renders as a progress
  card with `ready`, `action_required`, `blocked` and `pending` steps.
- `provisionWorkspaceStep` (POST) performs exactly one fixed write per call:
  create the D1 database, apply the bundled migrations (`0001` + `0002`), create
  the R2 bucket, or initialize the vault. It requires `consent: true` from the
  authorization panel, rejects pinned-database creation, and is idempotent, so
  a retry adopts an existing resource instead of duplicating it.
- `finalizeWorkspace` (POST) re-checks and records `readyAt` when everything is
  ready. The encrypted `looma_cf` cookie now carries `databaseId`,
  `bucketName` and `readyAt` in addition to the account and vault.
- The app gate checks `readyAt` plus a resolved database id (from the cookie or
  `D1_DATABASE_ID`) on every navigation. It does not call Cloudflare, so the
  gate stays cheap; a stale workspace errors into the setup page.
- The schema step sends the bundled migrations (`0001_data.sql`,
  `0002_proposals.sql`) through D1. Every statement is `IF NOT EXISTS`, so
  re-running is safe, and an existing workspace can pick up `proposals` without
  a manual migration.
- `LOOMA_KV` is deployment-level; the setup card reports it as optional and
  never tries to create it.

## Data

- D1 tables: `vaults`, `sources`, `items`, `revisions`, `blobs`, `relations`,
  `collections`, `collection_items`, `tags`, `item_tags`, `activities`,
  `proposals`, `processing_jobs`, `search_documents`, `search_fts`. Collections
  and export reuse the baseline tables; `proposals` is the only table added for
  agent writes (migration `0002_proposals.sql`).
- Revisions are append-only, enforced by SQLite triggers.
- A revision commit uses a conditional INSERT plus a CAS batch, so a conflict
  never leaves an orphan revision.
- FTS5 uses the trigram tokenizer; 1–2 character CJK queries fall back to LIKE.
- `search_fts` is a virtual table and is not expressed in the Drizzle schema;
  it keeps being queried with raw SQL.

## Collections

`collections` and `collection_items` already existed in the baseline. This
version gives them CRUD and counts. One item belongs to at most one collection;
writes replace the membership, reads use `LIMIT 1`. The Library treats a
collection as a filter (`/library?collection=<id>`), so the same table, kind
filter, and search stay in one page. Deleting a collection removes memberships
but not items.

`ensureCollection` resolves the default Inbox by name rather than a hard-coded
`col_inbox` id, so renaming or deleting Inbox cannot redirect later note/file
captures into the wrong collection; a later note/file capture recreates Inbox if needed.

## Export

`GET /api/v1/export` reads items, sources, revisions, collections, and blob
metadata with raw SQL, fetches R2 objects, and assembles a store-only ZIP in
memory. The archive contains a manifest, JSONL files, `blobs/<blobId>`, and a
`checksums.sha256` covering every other file. The limit is 25MB; larger vaults
receive `413 export_too_large`. Missing R2 objects are skipped and listed in the
manifest instead of failing the whole export.

Item export returns Markdown with front matter for text items; binary items keep
using the blob download. Both export routes require `export:create` for Bearer
tokens. A live vault export writes one `vault.export` activity.

## MCP writes and proposals

MCP is a thin adapter over `src/server/services/*`, so an Agent write follows the
same revision, search and activity rules as the UI:

```text
MCP tool (capture_note / update_content / update_item / restore_revision)
  ├─ resolve policy from scopes
  │    vault:write  → direct
  │    vault:propose → proposal
  │    capture:create → direct capture only
  ├─ direct: items service → conditional revision batch → D1 + activity
  └─ review: proposals row → Inbox → approve (human)
       ├─ re-check base_revision_id against the item's current revision
       ├─ apply through the items service with expectedRevisionId
       ├─ mark applied, record result ids, write proposal.approve
       └─ reject/conflict/expired are terminal states
```

- A proposal stores the normalized payload plus the base revision. The Agent
  owns it by `owner_id`: the manual token id, or the OAuth **grant** id, so a
  hourly access-token rotation does not orphan it.
- Approval is cookie-only. The revision author is the human approver; its
  `metadata_json` records `proposedBy` and `proposalId`. Direct writes use
  `agent:<tokenId>` as the author.
- Direct revision writes are conditional: the revision insert and the item
  update are guarded by `current_revision_id`, and the search/activity writes
  only run if the new revision exists. The batch is atomic; a mismatch returns
  `409 revision_conflict` instead of leaving a partial commit.
- Proposals expire after seven days. Stale or missing targets become `conflict`;
  an applied proposal is idempotent on retry.
- `clientRequestId` uses a 24-hour idempotency record; rate limits are
  best-effort KV fixed windows (120 MCP requests/minute, 30 writes/hour).

## Data access

- `src/server/db/schema.ts` is the source of Drizzle types.
- `src/server/db/d1-adapter.ts` adapts `CloudflareDataPlane` to the D1 interface
  that `drizzle-orm/d1` expects.
- `src/server/cloudflare.ts` uses the official `cloudflare` SDK's tree-shakable
  client to run D1 `query`/`batch` and read accounts; D1 requests keep
  `maxRetries: 0` so retries cannot cause duplicate writes.
- R2 object I/O still uses `fetch`: the R2 API requires the `/` in an object key
  to be sent literally, and the SDK's path encoder would turn it into `%2F`.
- Read paths prefer Drizzle; complex atomic writes keep using `plane.batch` to
  preserve D1 batch semantics. Collections use one batch for membership
  replacement and one for deletion; export uses raw SQL because it is a snapshot
  read across five tables.
- `db.transaction()` is not used over the REST transport.

## Client contract

`src/server/api/routes.ts` and `schemas.ts` are the source of the OpenAPI
contract:

1. `pnpm api:spec` generates `openapi.json`.
2. `pnpm api:generate` generates `src/lib/api/generated`.
3. Browser mutations call `/api/v1` through the custom `apiFetch` mutator and
   return the `{ data, status, headers }` envelope Orval expects.

Generated output is never hand-edited; regenerate after a contract change and
run `pnpm api:check`.

## Docs

`docs/*.md` is English and `docs/zh/*.md` is Simplified Chinese. `src/lib/docs.ts`
collects both sets at build time with Vite's `import.meta.glob`, and TanStack
Start's `prerender` covers `/docs` and `/zh/docs`, writing to
`dist/client/docs/**` and `dist/client/zh/docs/**`. `pnpm build` checks that
every Markdown file in both sets has a matching static HTML page.

## Agent access

```text
Settings (browser session)
  └─ createAgentToken
       ├─ read the current Cloudflare account / vault
       ├─ getCloudflareAccessToken (refresh when needed)
       ├─ filter and seal better-auth.session_* / account_data cookies
       └─ LOOMA_KV.put(`agent:<id>`, record, 30d)

Agent (Bearer) or MCP OAuth client
  ├─ POST /mcp or GET /api/v1/*
  ├─ LOOMA_KV.get → verify secret hash / expiry / revoked
  ├─ OAuth: load the grant, enforce audience `/mcp`
  ├─ unseal the cookie jar + inject looma_cf(selection)
  ├─ reuse getViewer / getWorkspace / getDataPlane
  ├─ scope + zone policy (library / archive)
  └─ merge the refreshed Set-Cookie back into KV and the grant

MCP OAuth
  ├─ GET /.well-known/oauth-protected-resource
  ├─ GET /.well-known/oauth-authorization-server
  ├─ POST /oauth/register (DCR; public client, no secret)
  ├─ GET /oauth/authorize (browser session + consent)
  ├─ POST /oauth/token (PKCE S256; access + rotated refresh)
  ├─ POST /oauth/revoke
  └─ POST /mcp with the issued Bearer token
```

- `LOOMA_KV` (namespace `looma-kv`) stores token metadata, secret hashes, an
  encrypted browser session snapshot, and the OAuth client/code/grant/refresh
  records; it does not store user content.
- An Agent token is an opaque string `looma_agent_<id>_<secret>`; the server stores
  only the hash, and the plaintext is shown once.
- An OAuth access token reuses the same opaque Agent record and adds an `oauth`
  binding (`clientId`, `grantId`, `audience`); it is accepted only by `/mcp`.
- A token or grant is bound to the Cloudflare account and Vault it was created
  with; neither can switch them through parameters.
- REST Bearer tokens expose `vault:read` plus optional `capture:create`,
  `vault:propose`, `vault:write` and `export:create`. `vault:propose` is
  MCP-first and only creates reviewable proposals; `vault:write` enables direct
  MCP and REST edits and implies capture. OAuth scopes are the same read/propose/
  write set plus the AS-level `offline_access`.
- OAuth uses DCR only; CIMD is a follow-up. Authorization codes are 5 minutes and
  single-use; access tokens are 1 hour; refresh tokens are 30 days and rotate.
- Local `pnpm dev` has no Cloudflare Vite Plugin, so it uses in-memory stores;
  production uses the `LOOMA_KV` binding from `cloudflare:workers`.
- Revocation writes a `revokedAt` tombstone to the token or grant; KV is
  eventually consistent, so cross-colo propagation takes up to about 60 seconds.

## Auth

- Better Auth `socialProviders.cloudflare`.
- `offline_access` scope plus refresh-token grant for long-lived access.
- Stateless sessions and account cookies are valid for 30 days; Agent tokens
  reuse the same session.
- The account selection lives in the encrypted `looma_cf` cookie, which contains
  no OAuth token.
- Cloudflare tokens never leave the server.
