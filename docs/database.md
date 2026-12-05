---
title: Database
description: Drizzle schema, the D1 adapter, and migration rules.
section: concepts
order: 30
---

# Database

Looma keeps no central content store. Items, Revisions, and Blobs live in the
user's own D1 / R2; the Worker reaches the Cloudflare REST API with an OAuth
access token.

## Drizzle

`src/server/db/schema.ts` is the source of runtime types and covers:

`vaults`, `sources`, `items`, `revisions`, `blobs`, `relations`, `collections`,
`collection_items`, `tags`, `item_tags`, `activities`, `processing_jobs`,
`search_documents`.

`src/server/db/d1-adapter.ts` adapts the existing `CloudflareDataPlane` to the
D1 interface that `drizzle-orm/d1` expects. Queries and batches still go through
Cloudflare D1 REST (via the official `cloudflare` SDK) and writes still go
through D1 batches, so the original atomicity is preserved; Drizzle transactions
are not used over the REST transport.

`search_fts` is an FTS5 virtual table that the Drizzle schema does not express,
so search keeps using raw SQL; 1–2 character CJK queries fall back to LIKE.

Agent tokens never enter D1: token metadata, the secret hash, and the encrypted
browser session snapshot live in `LOOMA_KV` (KV namespace `looma-kv`), so no
control-plane tables are added to the user's content store. When KV is not
configured, agent access returns `503` and Settings shows the command to create
it.

## Migrations

`migrations/0001_data.sql` is the deployed D1 baseline, including FTS5, triggers,
and CHECK constraints. `drizzle/` is only used for schema diffs and review.

1. Change the schema.
2. `pnpm db:generate --name <change>`.
3. Review the SQL generated in `drizzle/` and hand-add FTS5 / triggers / CHECK.
4. Copy the final SQL to the next `migrations/000N_*.sql`.
5. `pnpm db:migrate:local` or `pnpm db:migrate:remote`.

Do not run `drizzle-kit migrate` directly against a user's D1.
