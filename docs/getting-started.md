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
2. Put the client credentials and `BETTER_AUTH_SECRET` in `.env.local`, then
   restart `pnpm dev`.
3. Open `/login` and complete the Cloudflare authorization.
4. The setup page checks your account before entering. It looks for the D1
   database `looma-db`, its schema, the R2 bucket `looma-blobs` and the
   `vault_default` row. Missing resources appear as action items on a progress
   card.
5. Check the authorization box to let Looma create and initialize those
   resources. It only uses the fixed names above, never deletes anything, and
   re-checks every step until the workspace is ready.
6. If you prefer to manage resources yourself, create them with `wrangler` and
   pin `D1_DATABASE_ID` / `R2_BUCKET_NAME`; the setup page then verifies instead
   of creating.

The KV namespace `looma-kv` is a deploy-time binding for agent tokens; it is
reported as an optional check and is never created through OAuth. Resource
naming and create commands are in
[Cloudflare resources](/docs/cloudflare-resources).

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
