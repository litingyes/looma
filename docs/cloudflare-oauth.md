---
title: Cloudflare OAuth
description: Create the OAuth client, configure scopes and set up local and production callbacks.
section: setup
order: 10
---

# Cloudflare OAuth client

Dashboard → Manage Account → OAuth clients → Create client.

| Field                | Value                                              |
| -------------------- | -------------------------------------------------- |
| Client name          | Looma                                              |
| Response type        | Code                                               |
| Grant type           | Authorization Code + Refresh Token                 |
| Token authentication | Client Secret (Basic)                              |
| Redirect (local)     | http://localhost:3000/api/auth/callback/cloudflare |
| Redirect (prod)      | https://<domain>/api/auth/callback/cloudflare      |
| Visibility           | Private                                            |

Keep the client name as `Looma` (the user-facing display name); every other
Cloudflare resource uses the `looma-*` convention. The full list is in
[Cloudflare resources](/docs/cloudflare-resources).

## Required scopes

Scope IDs come from **Cloudflare's OAuth scopes API**, not from the Better Auth
documentation. A sample response from Cloudflare's `GET /oauth/scopes` returns
dot-separated IDs, for example:

```json
{
  "id": "account.read",
  "name": "Account Read",
  "category": "account_and_billing"
}
```

Cloudflare's documentation examples use `account.read`, but the account scope
actually selectable for this client in the dashboard is
**`account-settings.read`** (verified working in the current configuration). Go
by the ID the OAuth client actually allows and do not copy the example. See
[Cloudflare List OAuth Scopes](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_scopes/methods/list/)
and the [Cloudflare permissions reference](https://developers.cloudflare.com/fundamentals/api/reference/permissions/).

In the OAuth client's **Scopes**, select all of the following; each one must be
a scope this client is allowed to request, `user-details.read` in particular:

- `user-details.read` — **must be selected as a required scope**. Better Auth
  uses it to read `https://api.cloudflare.com/client/v4/user` (name/email).
  Without it, authorize returns `invalid_scope` straight away and the callback
  never happens.
- `account-settings.read`
- `d1.read`
- `d1.write`
- `workers-r2.read`
- `workers-r2.write`
- `offline_access` — the Refresh Token grant is also required.

> Note: `CLOUDFLARE_OAUTH_SCOPES` in `src/server/auth.ts` lists all seven scopes
> above explicitly and sets `disableDefaultScope: true`, so it does not rely on
> Better Auth's implicit defaults. The OAuth client's allowlist must cover all
> seven; changing the code without configuring the client still yields
> `invalid_scope`.
>
> OAuth client scope IDs use **dot** notation (`account-settings.read`,
> `d1.read`, `user-details.read`). `account:read` and `user:read` are the colon
> notation used by Wrangler login — do not enter them into the OAuth client;
> the Cloudflare OAuth client API explicitly rejects colon-separated scopes.

The setup page uses `d1.write` and `workers-r2.write` to create `looma-db` and
`looma-blobs` after the user checks the in-app authorization box. It never
creates or deletes resources without that confirmation. When `D1_DATABASE_ID`
pins an existing database, it verifies instead of creating one; the schema, R2
bucket and vault are still checked and may be initialized after confirmation.
KV has no requested scope: `looma-kv` stays a deploy-time binding.

## Troubleshooting

### `state_mismatch` after returning from Cloudflare

Landing on `/api/auth/error?error=state_mismatch` after signing in on a deployed
environment means the callback request either carried no
`better-auth.oauth_state` cookie or carried a state that does not match the
`state` in the URL. This cookie is **host-only**: it is written on the domain
that started the login, and the callback must return to that same domain. The
most common root cause is `APP_ORIGIN` in `wrangler.jsonc` still being
`http://localhost:3000`, which makes the authorize URL's `redirect_uri`
`http://localhost:3000/api/auth/callback/cloudflare`. The callback then leaves
`https://looma.fervo.dev` and naturally cannot carry that domain's state cookie.

Check the deployed authorize URL (no need to complete authorization):

```bash
curl -sS -X POST https://looma.fervo.dev/api/auth/sign-in/social \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://looma.fervo.dev' \
  --data '{"provider":"cloudflare","callbackURL":"/setup/cloudflare"}'
```

The `redirect_uri` in the returned `url` must be
`https://looma.fervo.dev/api/auth/callback/cloudflare`, and the response should
also carry `Set-Cookie: better-auth.oauth_state=...; Path=/; HttpOnly; SameSite=Lax`.
If you see `redirect_uri=http%3A%2F%2Flocalhost...`, change `vars.APP_ORIGIN` in
`wrangler.jsonc` to the public `https` origin and run `pnpm deploy` again.
`pnpm deploy` runs `pnpm check:deploy` first, which rejects localhost and
non-https origins.

The OAuth client's Redirect list must also contain the same public callback
(`https://looma.fervo.dev/api/auth/callback/cloudflare`). After changing the
domain or `APP_ORIGIN`, both sides must be updated together; otherwise the
Cloudflare consent page returns `invalid redirect_uri` rather than
`state_mismatch`.

To verify locally, open `/login` under `wrangler dev`: a callback with the state
cookie should return `invalid_code` (the state passed and only the code is
fake), while only a callback without the cookie returns `state_mismatch`.

### `invalid_scope` / “not allowed to request scope 'user-details.read'”

The Cloudflare login page shows:

```text
The requested scope is invalid, unknown, or malformed.
The OAuth 2.0 Client is not allowed to request scope 'user-details.read'.
```

This means **User Details Read** was not checked when the OAuth client was
created or edited. Go back to Manage Account → OAuth clients → select this
client → edit Scopes → check `user-details.read` → save, then start
authorization again from `/login`.

No dev server is needed; just run:

```bash
pnpm oauth:check
```

It requests the Cloudflare authorize endpoint once per scope and prints whether
the client allows each one:

```text
MISSING  user-details.read
MISSING  account-settings.read
ok       d1.read
ok       d1.write
ok       workers-r2.read
ok       workers-r2.write
ok       offline_access
```

Add whichever ones are missing to the OAuth client's Scopes in the dashboard.
The check needs no login and does not exchange tokens.

Do not remove `user-details.read` from the code: Cloudflare's OIDC userinfo
returns only `sub`, so Better Auth has to call `/user` to build the user profile.
Without it, login still cannot complete.

The official Better Auth documentation only explains why the provider needs
`user-details.read` (it reads `/user`); the scope ID itself comes from
Cloudflare's scopes API.

References:

- [Cloudflare List OAuth Scopes](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_scopes/methods/list/)
- [Cloudflare OAuth Client API](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_clients/methods/update/)
- [Better Auth × Cloudflare](https://better-auth.com/docs/authentication/cloudflare)

## Secrets

Do not put the client secret in the repository. Use `.env.local` locally and `wrangler secret put` in production. If the secret was pasted into a chat or issue, rotate it in the Cloudflare dashboard.
