# Looma

Personal Data Hub v0.1 — Better Auth stateless + Cloudflare OAuth + D1/R2.

Looma is a personal data hub that deploys into your own Cloudflare account. Items,
revisions, search documents and files stay in your D1 / R2; the Worker is a stateless
UI and API host that acts with your OAuth token.

## Stack

- TanStack Start 1.170 + React 19 + Vite 8
- Tailwind CSS 4 + Base UI / shadcn `base-nova` (preset `b0`)
- Better Auth stateless Cloudflare OAuth
- Hono + `@hono/zod-openapi` for `/api/v1`
- Orval + TanStack Query generated client
- Drizzle ORM + the official Cloudflare TypeScript SDK over the D1 REST API
- Static docs site: English at `/docs`, Simplified Chinese at `/zh/docs`

## Run locally

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

`DEMO_MODE=1` in `.env.local` lets you browse and mutate an in-memory workspace
without OAuth. File upload still needs live D1/R2.

## Localization

English is the default locale. The header language switch stores `looma-locale`;
app pages read that cookie during SSR, while the docs site uses `/docs` (English)
and `/zh/docs` (Simplified Chinese) so both versions are static and indexable.
UI messages live in `src/lib/i18n/messages/`; `pnpm test` checks dictionary parity
and docs locale coverage.

## Toolchain

`pnpm dev` / `pnpm build` use Vite 8. `vp check` / `vp lint` / `vp fmt` use Vite+ 1.8.
pnpm settings live in `pnpm-workspace.yaml`; there is no project `.npmrc`.

| Command                  | Purpose                                          |
| ------------------------ | ------------------------------------------------ |
| `pnpm dev`               | Vite dev server                                  |
| `pnpm build`             | Build the Worker and prerender both docs locales |
| `pnpm test`              | Node test runner (`tsx`)                         |
| `pnpm api:spec`          | Generate `openapi.json`                          |
| `pnpm api:generate`      | Generate the Orval client                        |
| `pnpm api:check`         | Fail if generated API files drift                |
| `pnpm oauth:check`       | Preflight the local Cloudflare scopes            |
| `pnpm db:generate`       | Generate a Drizzle schema diff                   |
| `pnpm db:migrate:local`  | Apply D1 migrations locally                      |
| `pnpm db:migrate:remote` | Apply D1 migrations remotely                     |

## Architecture

```text
Browser
├── /docs/*                SSG (prerendered at build, English)
├── /zh/docs/*             SSG (prerendered at build, Chinese)
├── SSR loaders            TanStack server functions
└── browser mutations      Orval client + React Query
                              │
                              ▼
src/server.ts (custom server entry)
├── /api/v1/*              Hono + OpenAPI
├── /api/openapi.json      OpenAPI 3.1
├── /oauth/*               MCP OAuth 2.1 (metadata, DCR, token, revoke)
├── /.well-known/*         OAuth discovery
├── /mcp                   MCP read + write (Bearer or OAuth)
└── everything else        TanStack Start SSR
                              │
                              ▼
shared services
├── demo store             DEMO_MODE=1
├── agent tokens           LOOMA_KV (encrypted session snapshot)
└── live data plane
    ├── Drizzle / official Cloudflare SDK (D1 REST)
    └── R2 object API
```

SSR loaders and the Hono API share `src/server/services/*`; there is one business
logic path. Browser mutations use the generated client. D1 writes keep using D1
batch for atomicity; Drizzle transactions are not used over the REST transport.
D1 queries and account listing go through the official `cloudflare` TypeScript
SDK. R2 object I/O stays on the REST fetch path because R2 requires literal
slashes in object keys, while the SDK percent-encodes them as `%2F`.

See [docs/architecture.md](/docs/architecture) and the [docs site](/docs) for details.

## Live data plane

Set the OAuth client credentials in `.env.local`, restart `pnpm dev`, and sign
in with Cloudflare. The first visit to `/setup/cloudflare` is a readiness gate:

1. Looma checks the selected account for the D1 database `looma-db`, its
   schema, the R2 bucket `looma-blobs`, and the `vault_default` row.
2. Missing resources appear on a progress card. Nothing is written to the
   account until you check the authorization box and confirm.
3. After authorization Looma creates the fixed resources, applies the baseline
   schema from the bundled migrations (`0001` + `0002`), and initializes the default vault.
4. The workspace opens only when every blocking step is ready.

Resolved IDs live in the encrypted `looma_cf` cookie; the OAuth token never
reaches the browser. `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` and
`R2_BUCKET_NAME` remain optional pins: when `D1_DATABASE_ID` is set, the setup
page verifies that database and never creates another one.

Prefer to create the resources yourself? The equivalent manual path is:

```bash
pnpm exec wrangler d1 create looma-db
pnpm exec wrangler r2 bucket create looma-blobs
pnpm db:migrate:remote
```

Then pin the IDs in `.env.local`. The KV namespace `looma-kv` is a deploy-time
binding and is not created through OAuth; the setup page reports it as an
optional step. See [Cloudflare resources](/docs/cloudflare-resources).

## Database

`migrations/0001_data.sql` is the deployed D1 baseline, including FTS5 and immutable
revision triggers. `migrations/0002_proposals.sql` adds the agent proposal queue.
`src/server/db/schema.ts` is the typed Drizzle schema. `drizzle/` is a schema-diff
workspace; reviewed SQL is copied into the next `migrations/000N` file and applied
with Wrangler. Do not run `drizzle-kit migrate` against a user D1.

Existing workspaces opened before 0002 will see the setup page's schema step ask to
apply it; the action replays 0001 (idempotent) and creates the proposals table.

See [docs/database.md](/docs/database).

## API

The contract source is `src/server/api/routes.ts` plus `schemas.ts`.

```bash
pnpm api:spec
pnpm api:generate
```

`/api/openapi.json` serves the same document at runtime. Browsers use the Better
Auth session cookie; agents use a `looma_agent_...` Bearer token created in
Settings. Agent tokens can be granted `capture:create`, `vault:propose`,
`vault:write` and `export:create` on top of mandatory `vault:read`; collection
mutations stay cookie-only. The MCP endpoint lives at `/mcp`. See `docs/mcp.md`.

## Cloudflare OAuth client

- Callback: `http://localhost:3000/api/auth/callback/cloudflare` and
  `https://<your-domain>/api/auth/callback/cloudflare`
- Token auth: Client Secret (Basic)
- Grant: Authorization Code + Refresh Token
- Scopes: `user-details.read`, `account-settings.read`, `d1.read`, `d1.write`,
  `workers-r2.read`, `workers-r2.write`, `offline_access`

`user-details.read` must be selected as a **required scope on the OAuth client**
(not just listed in code). The Worker requests the full
`CLOUDFLARE_OAUTH_SCOPES` list explicitly; Cloudflare returns `invalid_scope`
before the callback if the client does not allow any requested scope.

## Deploy

```bash
pnpm exec wrangler d1 create looma-db
pnpm exec wrangler r2 bucket create looma-blobs
pnpm exec wrangler kv namespace create looma-kv
pnpm db:migrate:remote
pnpm exec wrangler secret put CLOUDFLARE_OAUTH_CLIENT_SECRET
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm deploy
```

Set the real `database_id`, the KV `id` (binding `LOOMA_KV`), `APP_ORIGIN`,
`CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` and `R2_BUCKET_NAME` in `wrangler.jsonc`
before deploying. In production, `APP_ORIGIN` must be the exact public origin users
open in the browser (`https://looma.fervo.dev` here), not `http://localhost:3000`:
Better Auth derives the OAuth `redirect_uri` from it, and a localhost value sends the
callback away from the domain that owns the `better-auth.oauth_state` cookie, which
surfaces as `CODE: state_mismatch`. `pnpm deploy` runs `pnpm check:deploy` first and
refuses a local or non-https origin.
Existing deployments created before the rename should follow
[Cloudflare resources](/docs/cloudflare-resources) once to rename the KV title.

`wrangler.jsonc` points `main` at the custom server entry `src/server.ts`, which
routes `/api/v1`, `/oauth/*`, `/.well-known/*` and `/mcp` before falling back to
SSR; Vite builds it into the Worker. `pnpm deploy` runs `pnpm build` first, so always deploy through it.

## Current slice

- Stateless Better Auth Cloudflare login; no auth database
- Demo workspace with Inbox / Library / Search / Item Detail / Settings
- D1 schema with FTS5 and immutable revisions
- Live D1/R2 OAuth data plane
- Post-login workspace readiness gate with authorized D1/R2 provisioning
- Typed `/api/v1` contract and Orval generated client
- Real collections: sidebar counts, Library filter, create/rename/delete, item membership
- Item Markdown export and a 25MB vault ZIP with manifest, JSONL data, blobs and checksums
- Bearer agent tokens with `vault:read` / `capture:create` / `vault:propose` / `vault:write` / `export:create`
- MCP read + write: 14 tools, resources, proposals and a review queue
- MCP OAuth 2.1: DCR, PKCE S256, `offline_access` refresh, write scopes, revocation and consent
- Drizzle schema, official Cloudflare SDK and D1 adapter
- Public docs site with build-time static prerendering
- English-first UI and docs, with a Simplified Chinese switch and `/zh/docs`
