---
title: Architecture
description: Looma 的数据边界、请求流和部署形态。
section: Concepts
order: 20
---

# Looma architecture (v0.1)

```text
Browser
├── Better Auth session_data (JWE)
├── Better Auth account_data (encrypted OAuth tokens)
└── looma_cf (AES-GCM account + vault selection)
        │
        ▼
Stateless TanStack Start Worker
├── /api/auth/*        Better Auth (no database)
├── Server Functions   UI
└── OAuth DataPlane
        │ getAccessToken({ useAccountCookie: true })
        ▼
Cloudflare API
├── D1 query / batch
└── R2 object get / put / delete
```

## Boundaries

- No auth database. Better Auth runs in stateless mode; session and account material live in encrypted cookies.
- No central content store. Items, revisions, and blobs live in the user's own D1 / R2.
- The Worker is a stateless proxy and UI host. It never persists Cloudflare access tokens.
- The data plane is swappable: `DATA_PLANE=binding` is allowed only in development; production defaults to OAuth.

## Data

- Data D1 tables: `vaults`, `items`, `revisions`, `blobs`, `sources`, `relations`, `collections`, `collection_items`, `tags`, `item_tags`, `activities`, `processing_jobs`, `search_documents`, `search_fts`.
- Revisions are append-only, enforced by SQLite triggers.
- Revision commits use conditional INSERT + CAS inside a D1 batch, so a conflict cannot leave an orphan revision.
- FTS5 uses the trigram tokenizer; 1–2 character CJK queries fall back to LIKE.

## Auth

- Better Auth `socialProviders.cloudflare`.
- `offline_access` scope + refresh-token grant for long-lived access.
- Account selection is stored in the `looma_cf` cookie; it never contains the OAuth token.
- MCP / REST use Looma-issued agent tokens in a later milestone; Cloudflare tokens never leave the server.
