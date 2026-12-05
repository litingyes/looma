---
title: API
description: The /api/v1 contract, authentication, notes/files, collections, export, and Orval client generation.
section: develop
order: 20
---

# API

Looma's public HTTP contract is defined by Hono, with the OpenAPI 3.1 document
at `/api/openapi.json`.

## Authentication

The browser uses the Better Auth session cookie; the Cloudflare account
selection is stored in the encrypted `looma_cf` cookie. Cloudflare access
tokens are never sent to the browser.

Agents use a Bearer token created in Settings:

```http
Authorization: Bearer <looma_agent_token>
```

- When a Bearer token is present, only the Bearer token is accepted; there is
  no fallback to the cookie.
- Invalid, expired, or revoked tokens return `401`; insufficient scope returns
  `403`.
- **Write access** selects `vault:propose` (reviewable edits), `vault:write`
  (direct edits), or neither. **Allow capture** adds `capture:create` and
  **Allow export** adds `export:create`. Every token still carries `vault:read`.
- Token management lives only in the Settings UI and is not exposed over REST.

## Scopes

| Request | Cookie | `vault:read` | `capture:create` | `vault:propose` | `vault:write` | `export:create` |
|---|---|---|---|---|---|---|
| `GET /api/v1/health` | public | public | public | public | public | public |
| `GET /api/v1/items`, `/items/{itemId}`, `/items/{itemId}/blob`, `/items/{itemId}/relations` | yes | yes | yes | yes | yes | yes |
| `GET /api/v1/search`, `/context`, `/inbox`, `/stats`, `/collections` | yes | yes | yes | yes | yes | yes |
| `GET /api/v1/proposals`, `/proposals/{proposalId}` | yes | own | own | own | own | own |
| `POST /api/v1/items`, `/api/v1/uploads` | yes | no | yes | no | yes | no |
| `PATCH/PUT /api/v1/items/**`; revision restore | yes | no | no | no | yes | no |
| `POST /api/v1/proposals/{proposalId}/approve`, `/reject` | yes | no | no | no | no | no |
| `POST/PATCH/DELETE /api/v1/collections/**` | yes | no | no | no | no | no |
| `GET /api/v1/export`, `GET /api/v1/items/{itemId}/export` | yes | no | no | no | no | yes |

A `401` carries `WWW-Authenticate: Bearer realm="looma"`; a `403` for
insufficient scope carries `Bearer error="insufficient_scope", scope="..."`.

MCP OAuth endpoints live at `/oauth/*` and `/.well-known/*`. They are **not** part
of the `/api/v1` contract and do not appear in `openapi.json`; see
[MCP and agent access](/docs/mcp). OAuth access tokens are audience-bound to
`/mcp` and cannot be used on `/api/v1`.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Public health check |
| GET | `/api/v1/items` | List active items; optional `collectionId` |
| GET | `/api/v1/items/{itemId}` | Item detail + revisions + relations |
| GET | `/api/v1/items/{itemId}/relations` | Accepted incoming/outgoing relations |
| GET | `/api/v1/search?q=` | Search titles, body text, and tags |
| GET | `/api/v1/context?q=&maxTokens=` | Context Package (with citations) |
| GET | `/api/v1/inbox` | Processing jobs + recent items |
| GET | `/api/v1/stats` | Vault counts |
| GET | `/api/v1/collections` | Collections with active item counts |
| POST | `/api/v1/collections` | Create a collection |
| PATCH | `/api/v1/collections/{collectionId}` | Rename or describe a collection |
| DELETE | `/api/v1/collections/{collectionId}` | Delete a collection; items stay |
| GET | `/api/v1/proposals?status=&limit=` | Agent proposals; Agents see only their own |
| GET | `/api/v1/proposals/{proposalId}` | Proposal detail with a before/after preview |
| POST | `/api/v1/proposals/{proposalId}/approve` | Apply a proposal (cookie only) |
| POST | `/api/v1/proposals/{proposalId}/reject` | Reject a proposal (cookie only) |
| POST | `/api/v1/items` | Create a markdown note |
| PATCH | `/api/v1/items/{itemId}` | Update title / tags / collection |
| PUT | `/api/v1/items/{itemId}/content` | Append a revision |
| POST | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | Restore a revision |
| POST | `/api/v1/uploads` | Upload a file to R2 and create an item |
| GET | `/api/v1/items/{itemId}/blob` | Download the current binary revision |
| GET | `/api/v1/items/{itemId}/export` | Export one text item as Markdown |
| GET | `/api/v1/export` | Export the vault as a ZIP archive |

## Collections

A collection is a view over items. One item belongs to at most one collection
in this version; deleting a collection removes memberships but never deletes
items. `GET /api/v1/collections` returns `itemCount` for active items (scoped to
library/archive for Agent tokens), and `GET /api/v1/items?collectionId=<id>`
filters the list.

`PATCH /api/v1/items/{itemId}` still accepts the collection **name**; the server
resolves it and creates the collection when needed. Collection create, update,
and delete are cookie-only; Agents can read collections with `vault:read`.

## Writes and proposals

Direct writes use `vault:write`: `PATCH /items/{itemId}`,
`PUT /items/{itemId}/content`, and revision restore. `capture:create` and
`vault:write` both allow `POST /items` and `/uploads`.

`vault:propose` is an MCP-first scope. A propose token can call the MCP write
tools to create a proposal, but the REST write routes return `403`. Proposals are
reviewed in the Inbox or through the four `/api/v1/proposals` routes above;
approving a proposal appends a revision as the signed-in user and records the
Agent token in the revision metadata. Proposals expire after 7 days, and a stale
base revision returns `409 proposal_conflict`.

`vault:write` includes capture. `vault:propose` does not mutate items directly.
Deletion, archiving and collection mutations stay cookie-only.

## Export

- `GET /api/v1/items/{itemId}/export` returns Markdown with YAML-compatible
  front matter. Binary items return `409 item_not_text`; download the original
  with the blob endpoint instead.
- `GET /api/v1/export` returns a ZIP containing `manifest.json`, `README.md`,
  `items.jsonl`, `sources.jsonl`, `revisions.jsonl`, `collections.jsonl`,
  `blobs.jsonl`, `blobs/<blobId>`, and `checksums.sha256`.
- Exports include `library` and `archive`, exclude `workspace` and deleted
  items, and are capped at 25MB. Larger vaults return `413 export_too_large`;
  export individual items instead.
- Missing R2 objects are skipped and listed in `manifest.json.missingBlobs`.
- Both export endpoints require `export:create` for Bearer tokens.

## Errors

All errors share one shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Invalid request."
  }
}
```

## Client generation

`src/server/api/routes.ts` and `schemas.ts` are the source of the contract.

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # fail on drifted generated output
```

Front-end mutations use the generated React Query hooks, such as
`useCaptureNote`, `useUpdateItemContent`, and `useUploadFile`.
SSR loaders keep calling server functions; both share the business logic in
`src/server/services/*`. File downloads use `src/lib/download.ts` directly
because they need `Content-Disposition` and 413 handling rather than the JSON
envelope.
