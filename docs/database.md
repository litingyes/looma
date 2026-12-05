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
`collection_items`, `tags`, `item_tags`, `activities`, `proposals`,
`processing_jobs`, `search_documents`.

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
and CHECK constraints. `migrations/0002_proposals.sql` adds the agent proposal
queue and its indexes. `drizzle/` is only used for schema diffs and review.

1. Change the schema.
2. `pnpm db:generate --name <change>`.
3. Review the SQL generated in `drizzle/` and hand-add FTS5 / triggers / CHECK.
4. Copy the final SQL to the next `migrations/000N_*.sql`.
5. `pnpm db:migrate:local` or `pnpm db:migrate:remote`.

The setup gate applies every registered migration in order; both files are
idempotent (`IF NOT EXISTS`), so an existing workspace can apply them again.
`tests/setup-schema.test.ts` and `tests/schema-parity.test.ts` aggregate all
`migrations/*.sql` files and fail on drift between the Drizzle schema and the
deployed SQL.

Do not run `drizzle-kit migrate` directly against a user's D1.

## Proposals

`proposals` is a control table for reviewable Agent writes, stored in the user's
own D1 next to the content:

- `owner_id` is `token:<id>` for a manual Agent token or `grant:<grantId>` for
  OAuth, so proposals survive hourly access-token rotation.
- `tool` is `capture_note`, `update_content`, `update_item` or
  `restore_revision`; `payload_json` is the normalized request.
- `base_revision_id` is the item revision the Agent based the change on.
  Approval compares it with the current revision and marks `conflict` instead of
  overwriting a newer edit.
- `status` moves `proposed → applied | rejected | conflict | expired`; applied
  proposals store `result_item_id` and `result_revision_id`.
- Approving uses the same revision batch as the UI, with the human as the
  revision author and `proposedBy` in `metadata_json`.

Token metadata, secret hashes and OAuth grants still live in `LOOMA_KV`, not in
this table.
