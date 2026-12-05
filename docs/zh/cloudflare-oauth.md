---
title: Cloudflare OAuth
description: 创建 OAuth client、配置 scopes 和本地/线上回调。
section: setup
order: 10
---

# Cloudflare OAuth 客户端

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

Client name 保持 `Looma`（面向用户的显示名）；其他 Cloudflare 资源统一 `looma-*`，
完整清单见 [Cloudflare resources](/zh/docs/cloudflare-resources)。

## 需要的 scopes

scope ID 以 **Cloudflare 的 OAuth scopes API** 为准，而不是以 Better Auth 文档为准。
Cloudflare 的 `GET /oauth/scopes` 示例返回的是点号 ID，例如：

```json
{
  "id": "account.read",
  "name": "Account Read",
  "category": "account_and_billing"
}
```

Cloudflare 文档的示例用 `account.read`；但 Dashboard 里这个 client 实际可选的账户
scope 是 **`account-settings.read`**（当前配置已验证可用）。以 OAuth client 实际允许的
ID 为准，不要照抄示例。参考：
[Cloudflare List OAuth Scopes](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_scopes/methods/list/)
和 [Cloudflare 权限参考](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)。

在 OAuth client 的 **Scopes** 里把下面这些全部选上；它们必须是这个 client 允许请求的
scope，尤其是 `user-details.read`：

- `user-details.read` — **必须作为 required scope 选上**。Better Auth 用它读
  `https://api.cloudflare.com/client/v4/user`（姓名/邮箱）；缺失时 authorize 会直接
  返回 `invalid_scope`，回调根本不会发生。
- `account-settings.read`
- `d1.read`
- `d1.write`
- `workers-r2.read`
- `workers-r2.write`
- `offline_access` — 同时需要 Refresh Token grant。

> 注意：`src/server/auth.ts` 的 `CLOUDFLARE_OAUTH_SCOPES` 显式列出以上全部 7 个 scope，
> 并设置 `disableDefaultScope: true`，不依赖 Better Auth 的隐式默认。OAuth client 的
> allowlist 必须覆盖这 7 个；只改代码不配 client 仍然会得到 `invalid_scope`。
>
> OAuth client 的 scope ID 是**点号**格式（`account-settings.read`、`d1.read`、`user-details.read`）。
> Wrangler 登录用的 `account:read`、`user:read` 是 CLI 的冒号格式，不要填进 OAuth client；
> Cloudflare OAuth client API 明确不接受冒号分隔的 scope。

setup 页使用 `d1.write` 和 `workers-r2.write`，在用户勾选页面内授权确认后创建
`looma-db` 和 `looma-blobs`。没有该确认时，它不会创建或删除任何资源。当
`D1_DATABASE_ID` pin 了已有数据库时，它只校验、不另建；schema、R2 bucket 和
vault 仍会检查，并可能在确认后初始化。KV 没有申请 scope：`looma-kv` 仍然是
部署时 binding。

## 故障排查

### 从 Cloudflare 返回后出现 `state_mismatch`

线上登录后停在 `/api/auth/error?error=state_mismatch`，说明回调请求里没有
`better-auth.oauth_state` cookie，或 cookie 里的 state 与 URL 的 `state` 不一致。
这个 cookie 是 **host-only** 的：它写在发起登录的域名上，回调也必须回到同一个
域名。最常见的根因是 `wrangler.jsonc` 的 `APP_ORIGIN` 仍是
`http://localhost:3000`，于是 authorize URL 的 `redirect_uri` 变成
`http://localhost:3000/api/auth/callback/cloudflare`，回调离开了
`https://looma.fervo.dev`，自然带不上该域名的 state cookie。

检查线上的 authorize URL（无需完成授权）：

```bash
curl -sS -X POST https://looma.fervo.dev/api/auth/sign-in/social \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://looma.fervo.dev' \
  --data '{"provider":"cloudflare","callbackURL":"/setup/cloudflare"}'
```

返回的 `url` 里 `redirect_uri` 必须是
`https://looma.fervo.dev/api/auth/callback/cloudflare`；同时响应应带
`Set-Cookie: better-auth.oauth_state=...; Path=/; HttpOnly; SameSite=Lax`。
如果看到 `redirect_uri=http%3A%2F%2Flocalhost...`，把 `wrangler.jsonc` 的
`vars.APP_ORIGIN` 改成公网 `https` origin 后重新 `pnpm deploy`。`pnpm deploy`
会先跑 `pnpm check:deploy`，拒绝 localhost/non-https 的 origin。

OAuth client 的 Redirect 列表也要包含同一个公网回调
（`https://looma.fervo.dev/api/auth/callback/cloudflare`）；改了域名或
`APP_ORIGIN` 后两边必须同步，否则会在 Cloudflare 授权页得到
`invalid redirect_uri`，而不是 `state_mismatch`。

本地验证时，可以用 `wrangler dev` 打开 `/login`：带 state cookie 的回调应返回
`invalid_code`（说明 state 已通过、只是 code 是假的）；不带 cookie 才会返回
`state_mismatch`。

### `invalid_scope` / “not allowed to request scope 'user-details.read'”

Cloudflare 登录页出现：

```text
The requested scope is invalid, unknown, or malformed.
The OAuth 2.0 Client is not allowed to request scope 'user-details.read'.
```

说明 OAuth client 创建/编辑时没有勾选 **User Details Read**。回到
Manage Account → OAuth clients → 选中这个 client → 编辑 Scopes → 勾选
`user-details.read` → 保存，然后重新从 `/login` 发起授权。

不需要启动 dev server，直接跑：

```bash
pnpm oauth:check
```

它会逐个请求 Cloudflare authorize 端点，打印每个 scope 是否被 client 允许：

```text
MISSING  user-details.read
MISSING  account-settings.read
ok       d1.read
ok       d1.write
ok       workers-r2.read
ok       workers-r2.write
ok       offline_access
```

缺哪个就在 Dashboard 的 OAuth client Scopes 里补哪个。这个检查不需要登录，也不会交换 token。

不要把 `user-details.read` 从代码里去掉：Cloudflare 的 OIDC userinfo 只返回 `sub`，
Better Auth 必须用 `/user` 才能建立用户资料；去掉后登录依然无法完成。

Better Auth 官方文档只用于解释“为什么 provider 要 `user-details.read`”（它要读 `/user`），
scope ID 本身以 Cloudflare 的 scopes API 为准。

参考：

- [Cloudflare List OAuth Scopes](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_scopes/methods/list/)
- [Cloudflare OAuth Client API](https://developers.cloudflare.com/api/resources/iam/subresources/oauth_clients/methods/update/)
- [Better Auth × Cloudflare](https://better-auth.com/docs/authentication/cloudflare)

## 密钥

Do not put the client secret in the repository. Use `.env.local` locally and `wrangler secret put` in production. If the secret was pasted into a chat or issue, rotate it in the Cloudflare dashboard.
