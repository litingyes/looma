---
title: API
description: The /api/v1 contract, authentication, and Orval client generation.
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
Authorization: Bearer looma_agent_...
```

- When a Bearer token is present, only the Bearer token is accepted; there is
  no fallback to the cookie.
- Invalid, expired, or revoked tokens return `401`; insufficient scope returns
  `403`.
- A read-only token has only `vault:read`; tick `capture:create` when creating a
  token that needs to capture.
- Token management lives only in the Settings UI and is not exposed over REST.

For more on Agents and MCP, see [MCP and agent access](/docs/mcp).

## Scopes

| Method / Path | Cookie | `vault:read` | `capture:create` |
|---|---|---|---|
| `GET/HEAD /api/v1/**` | yes | yes | yes |
| `POST /api/v1/items` | yes | no | yes |
| `POST /api/v1/uploads` | yes | no | yes |
| `PATCH/PUT /api/v1/items/**`, restore | yes | no | no |

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Public health check |
| GET | `/api/v1/items` | List active items |
| GET | `/api/v1/items/{itemId}` | Item detail + revisions + relations |
| GET | `/api/v1/items/{itemId}/relations` | Accepted incoming/outgoing relations |
| GET | `/api/v1/search?q=` | Search titles, body text, and tags |
| GET | `/api/v1/context?q=&maxTokens=` | Context Package (with citations) |
| GET | `/api/v1/inbox` | Processing jobs + recent |
| GET | `/api/v1/stats` | Vault counts |
| POST | `/api/v1/items` | Create a markdown note |
| PATCH | `/api/v1/items/{itemId}` | Update title / tags / collection |
| PUT | `/api/v1/items/{itemId}/content` | Append a revision |
| POST | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | Restore a revision |
| POST | `/api/v1/uploads` | Upload a file to R2 and create an item |
| GET | `/api/v1/items/{itemId}/blob` | Download the current binary revision |

All errors share one shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Invalid request."
  }
}
```

A `401` carries `WWW-Authenticate: Bearer realm="looma"`; a `403` for
insufficient scope carries `Bearer error="insufficient_scope", scope="..."`.

## Client generation

`src/server/api/routes.ts` and `schemas.ts` are the source of the contract.

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # fail on drifted generated output
```

Front-end mutations use the generated React Query hooks, such as
`useCaptureNote`, `useUpdateItemContent`, and `useUploadFile`. SSR loaders keep
calling server functions; both share the business logic in
`src/server/services/*`.
