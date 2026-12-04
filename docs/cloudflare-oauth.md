---
title: Cloudflare OAuth
description: 创建 OAuth client、配置 scopes 和本地/线上回调。
section: Setup
order: 10
---

# Cloudflare OAuth client

Dashboard → Manage Account → OAuth clients → Create client.

| Field | Value |
|---|---|
| Client name | Looma |
| Response type | Code |
| Grant type | Authorization Code + Refresh Token |
| Token authentication | Client Secret (Basic) |
| Redirect (local) | http://localhost:3000/api/auth/callback/cloudflare |
| Redirect (prod) | https://<domain>/api/auth/callback/cloudflare |
| Visibility | Private |

Client name 保持 `Looma`（面向用户的显示名）；其他 Cloudflare 资源统一 `looma-*`，
完整清单见 [Cloudflare resources](/docs/cloudflare-resources)。

## Required scopes

scope ID 以 **Cloudflare 的 OAuth scopes API** 为准，而不是以 Better Auth 文档为准。
Cloudflare 的 `GET /oauth/scopes` 示例返回的是点号 ID，例如：

```json
{ "id": "account.read", "name": "Account Read", "category": "account_and_billing" }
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

## Troubleshooting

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

## Secrets

Do not put the client secret in the repository. Use `.env.local` locally and `wrangler secret put` in production. If the secret was pasted into a chat or issue, rotate it in the Cloudflare dashboard.
