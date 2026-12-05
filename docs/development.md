---
title: Development
description: Toolchain, directory layout, generated code, and pre-commit checks.
section: development
order: 10
---

# Development

## Toolchain

- `pnpm dev` / `pnpm build`: Vite 8.
- `vp check` / `vp lint` / `vp fmt`: Vite+ 1.8.
- `pnpm test`: Node test runner + `tsx`.
- Keep pnpm configuration in `pnpm-workspace.yaml`; do not add `.npmrc`.

## Layout

```text
src/
├── components/           UI and product components
├── lib/
│   ├── api/              Orval mutator + generated client
│   └── query-client.ts   React Query client
├── routes/               TanStack Router file routes
├── server/
│   ├── api/              Hono /api/v1 and OpenAPI
│   ├── db/               Drizzle schema, D1 adapter, collection/tag helpers
│   ├── export/           store-only ZIP writer and vault archive builder
│   ├── oauth/            MCP OAuth 2.1 authorization server
│   ├── services/         shared business logic
│   └── functions.ts      server functions for SSR loaders
└── server.ts             custom server entry
```

## Conventions

- SSR loaders go through server functions; browser mutations go through the
  Orval-generated client.
- `src/server/api/routes.ts` and `schemas.ts` are the source of the API contract;
  do not hand-edit generated output.
- Prefer Drizzle for new read paths; keep using `plane.batch` for complex atomic
  writes.
- User content, revisions, and blobs live only in the user's own D1/R2.
- Collections and export reuse the baseline tables; do not add a migration for
  them without a reviewed `migrations/000N_*.sql` change.
- `ensureCollection` is the only path that creates the default Inbox collection;
  never hard-code `col_inbox`.
- MCP OAuth stores clients/codes/grants/refresh records in `LOOMA_KV`; do not add
  an auth D1 table. OAuth access tokens are Agent records with an `oauth` binding
  and are accepted only by `/mcp`.
- Cloudflare resources follow `looma-<role>`, the Worker is `looma`, and bindings
  follow `LOOMA_*`. Update [Cloudflare resources](/docs/cloudflare-resources)
  before adding a resource.

## Localization

- English is the default locale. Simplified Chinese is remembered in the
  `looma-locale` cookie, which app pages read during SSR.
- Message dictionaries live in `src/lib/i18n/messages/` as `en.ts` and `zh-CN.ts`;
  both dictionaries must expose the same keys.
- `docs/*.md` holds the English docs and `docs/zh/*.md` holds the Simplified Chinese
  docs; internal links use the matching `/docs` or `/zh/docs` prefix.
- `tests/i18n.test.ts` and `tests/docs-locales.test.ts` guard locale parity, and the
  docs check in `pnpm build` verifies the prerendered pages for both languages.
- Update both dictionaries when you change copy, and ship both languages when you
  add or edit a doc.

## Generated code

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # fail on drifted generated output
```

## Before commit

```bash
pnpm check
pnpm test
pnpm api:check
pnpm build
```
