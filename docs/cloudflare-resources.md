---
title: Cloudflare resources
description: Consistent naming, bindings and create commands for the Worker, D1, R2 and KV.
section: setup
order: 15
---

# Cloudflare resources

Looma creates only the following kinds of resources in the Cloudflare account.
Names follow this page consistently; earlier the dashboard showed `AGENT_KV`
mixed in with `looma-*`, and that split is gone.

## Naming

| Resource | Cloudflare name | Worker binding | Config field | How to create |
| --- | --- | --- | --- | --- |
| Worker | `looma` | — | `name` | `pnpm deploy` |
| D1 | `looma-db` | `LOOMA_DB` | `database_id` | `wrangler d1 create looma-db` |
| R2 | `looma-blobs` | `LOOMA_BLOBS` | `bucket_name` | `wrangler r2 bucket create looma-blobs` |
| KV | `looma-kv` | `LOOMA_KV` | `id` | `wrangler kv namespace create looma-kv` |
| OAuth client | `Looma` | — | `CLOUDFLARE_OAUTH_CLIENT_ID` | Cloudflare Dashboard |

Rules:

- The Worker uses the product slug `looma`; auxiliary resources use
  `looma-<role>`, all lowercase kebab-case.
- Bindings use `LOOMA_*` upper snake case. A binding is not a resource name, but
  it must still map to the resource name in a readable way.
- There is only one deployment environment, so there is no `-prod` / `-dev`
  suffix; when environments are split later, use `looma-<env>` /
  `looma-<env>-<role>`.
- The OAuth client keeps the display name `Looma` (it appears on the user
  consent page); this is the only intentional Title Case exception.
- Resource identity is the ID / name: D1 `database_id`, KV `id`, R2
  `bucket_name`. Renaming or changing a binding does not change the ID.
- If several KV namespaces are needed later, use `looma-<purpose>-kv`; there is
  currently one general-purpose KV, hence `looma-kv`.

### Why the KV namespace is named `looma-kv`

This KV stores Agent token metadata for `agent:<id>`, secret hashes, encrypted
browser session snapshots, and the MCP OAuth records (`oauth:client:<id>`,
`oauth:code:<hash>`, `oauth:grant:<id>`, `oauth:refresh:<hash>` and rate-limit
counters). `agent` and `oauth` are purposes, not resource types; the key prefixes
already express them. `looma-kv` is symmetric with `looma-db` / `looma-blobs`, and
putting other keys in this KV later needs no rename.

MCP OAuth requires this binding. Without it, OAuth endpoints return
`503 temporarily_unavailable`; the Agent token path is unaffected.

`KvAgentTokenStore`, the `agent:` key prefix and the `looma_agent_` token prefix
in the code stay unchanged; they express purpose, not Cloudflare resource names.

## Automatic setup from the sign-in page

After Cloudflare sign-in, `/setup/cloudflare` is a readiness gate. It checks,
in order:

1. the OAuth token and account access;
2. the D1 database `looma-db` (or the one pinned by `D1_DATABASE_ID`);
3. the Looma schema from the bundled migrations (`0001` + `0002`);
4. the R2 bucket `looma-blobs` (or `R2_BUCKET_NAME`);
5. the default `vault_default` row.

Each check is read-only. A missing resource becomes an action item on the
progress card. Looma creates or initializes resources only after the user checks
the in-app authorization box; it then calls the Cloudflare API with the fixed
names above, never deletes anything, and re-checks after every step. The
workspace opens only when all blocking steps are ready.

`D1_DATABASE_ID` is a pin: when it is set, Looma verifies that database and
never creates another one. If the pinned database is missing, setup reports a
configuration error. `R2_BUCKET_NAME` selects the bucket name, and
`CLOUDFLARE_ACCOUNT_ID` must match the selected account.

Resolved IDs are stored in the encrypted `looma_cf` cookie; environment values
still win. The KV namespace is not created this way (the OAuth client does not
request KV scopes); it stays a deploy-time binding and the setup page shows it
as an optional check.

## Create

```bash
pnpm exec wrangler d1 create looma-db
pnpm exec wrangler r2 bucket create looma-blobs
pnpm exec wrangler kv namespace create looma-kv
```

Write the returned D1 `database_id` and KV `id` into `wrangler.jsonc`, and
`CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` and `R2_BUCKET_NAME` into
`.env.local`. The R2 bucket name is always `looma-blobs`.

Then apply the D1 migrations:

```bash
pnpm db:migrate:remote
```

## Deployed environments: rename the KV to `looma-kv`

KVs created from earlier versions of this documentation are titled `AGENT_KV`.
The rename changes only the title, not the namespace ID, so agent tokens in the
KV stay valid:

```bash
pnpm exec wrangler kv namespace list
pnpm exec wrangler kv namespace rename \
  --namespace-id <kv_namespaces[0].id from wrangler.jsonc> \
  --new-name looma-kv
```

Then change the `wrangler.jsonc` binding from `AGENT_KV` to `LOOMA_KV` and
deploy once more. The rename and the deploy can happen in either order; the
dashboard and the Worker config only agree once both are done.

If `wrangler kv namespace rename` is unavailable because authentication fails,
you can select the namespace on the Workers KV page in the dashboard and edit
the title there, with the same result.

## Do not change IDs directly

If the D1 / R2 names in the dashboard do not match the table above, do not just
change the name or ID in `wrangler.jsonc`:

- An R2 bucket cannot be renamed in place; create a new bucket and copy the
  objects over.
- D1 has no rename command; create a new database and export/import the data or
  replay the migrations.
- Changing `database_id` / KV `id` before migrating the data points the Worker
  at the wrong resource.

In that situation, stop and handle the migration separately.

## Verify

```bash
pnpm exec wrangler d1 list
pnpm exec wrangler r2 bucket list
pnpm exec wrangler kv namespace list
```

Confirm that the `database_id` / KV `id` in `wrangler.jsonc` match the resources
in the account, then:

```bash
pnpm deploy
```

After deploying, open Settings → Agent access and create and list tokens; if
tokens already existed before the rename, call `/mcp` or `/api/v1` once with an
old token to confirm the namespace ID did not change and the token still works.
