# Looma

Personal Data Hub v0.1 — Better Auth stateless + Cloudflare OAuth + D1/R2.

## Run locally

```bash
pnpm install
cp .env.example .env.local
# fill CLOUDFLARE_OAUTH_CLIENT_SECRET, BETTER_AUTH_SECRET, APP_COOKIE_SECRET
pnpm dev
```

`DEMO_MODE=1` in `.env.local` lets you browse the UI without OAuth. Set it to `0` after the OAuth client secrets are configured.

## Toolchain

`pnpm dev` / `pnpm build` use Vite 8.4. `vp check` / `vp lint` / `vp fmt` use Vite+ 1.8.

Vite+ 1.8's core currently fails to install TanStack Start's dev middleware (`cannot install vite dev server middleware ...`) and returns 404 under `vp dev`. See [docs/phase-0-vite-plus.md](docs/phase-0-vite-plus.md). Vite 8.4 is the working runtime until the upstream fix.

## Live data plane

For live D1/R2, create the resources and apply the schema:

```bash
wrangler d1 create looma-db
wrangler d1 migrations apply looma-db --remote
wrangler r2 bucket create looma-blobs
```

Then add to `.env.local`:

```bash
CLOUDFLARE_ACCOUNT_ID=<account id>
D1_DATABASE_ID=<database id>
R2_BUCKET_NAME=looma-blobs
```

Restart `pnpm dev`. After OAuth login, `/setup/cloudflare` lists your accounts; selecting one writes the encrypted `looma_cf` cookie. Content then goes through the D1/R2 REST data plane. With `DEMO_MODE=1`, the app uses in-memory demo data and never calls D1.

## Cloudflare OAuth client

- Callback: `http://localhost:3000/api/auth/callback/cloudflare` and `https://<your-domain>/api/auth/callback/cloudflare`
- Token auth: Client Secret (Basic)
- Grant: Authorization Code + Refresh Token
- Scopes: `user-details.read`, `account.read`, `d1.read`, `d1.write`, `workers-r2.read`, `workers-r2.write`, `offline_access`

## Deploy

```bash
wrangler d1 create looma-db
wrangler r2 bucket create looma-blobs
wrangler d1 migrations apply looma-db --remote
wrangler secret put CLOUDFLARE_OAUTH_CLIENT_SECRET
wrangler secret put BETTER_AUTH_SECRET
wrangler deploy
```

Set the real `database_id`, `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, and `R2_BUCKET_NAME` in `wrangler.jsonc` before deploying.

## Current slice

- Better Auth stateless Cloudflare login wiring
- Demo workspace with Inbox / Library / Search / Item Detail / Settings
- Supabase-free, auth-DB-free stateless auth
- D1 data schema and FTS5 migration (`migrations/0001_data.sql`)
- Live D1/R2 OAuth data plane for list / detail / search / capture / stats
- R2 file upload + authenticated download, image preview
- Append-only Revision editor + restore
- Title / tags / collection metadata editing
- In-memory demo adapter when `DEMO_MODE=1`
- Account selection + encrypted `looma_cf` cookie + first vault bootstrap
