---
title: Getting started
description: Run Looma locally, enable demo mode and complete a first capture.
section: start
order: 1
---

# Getting started

## Requirements

- Node.js 22.12+
- pnpm 11+
- A Cloudflare account (live mode needs D1 + R2)

## Install

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

`pnpm dev` listens on `http://localhost:3000` by default.

## Demo mode

Set the following in `.env.local`:

```bash
DEMO_MODE=1
```

Demo mode uses an in-memory workspace and never calls Cloudflare. Inbox, Library,
Search, Item Detail, Capture and Settings all work fully. File uploads still
need live D1/R2.

## Live mode

1. Create an OAuth client in Cloudflare; see [Cloudflare OAuth](/docs/cloudflare-oauth).
2. Create D1 and R2:

```bash
pnpm wrangler d1 create looma-db
pnpm wrangler r2 bucket create looma-blobs
pnpm db:migrate:remote
```

The KV namespace that agent tokens need is `looma-kv`; see
[Cloudflare resources](/docs/cloudflare-resources) for resource naming, bindings
and create commands.

3. Write `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `R2_BUCKET_NAME` and the
   OAuth secret into `.env.local`.
4. Restart `pnpm dev`, open `/login` and complete the Cloudflare authorization.

## Capture, organize, export

- **Capture**: open Capture and pick Note or File. Web pages can still appear as
  imported or demo data, but Looma has no server-side web capture.
- **Organize**: create collections from the sidebar `+` or the Library chips.
  One item belongs to one collection in this version; deleting a collection
  keeps its items. The Inbox collection is recreated on the next note/file
  capture if you delete it.
- **Export**: use **Export item** on a text item, or **Request vault export** in
  Settings. The vault ZIP contains a manifest, JSONL data, original blobs, and
  checksums; the limit is 25MB.

## Where to go next

- [Architecture](/docs/architecture)
- [API](/docs/api)
- [Database](/docs/database)
