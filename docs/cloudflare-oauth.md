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

Required scopes:

- `user-details.read` (Better Auth needs it for `/user`)
- `account.read`
- `d1.read`
- `d1.write`
- `workers-r2.read`
- `workers-r2.write`
- `offline_access`

Do not put the client secret in the repository. Use `.env.local` locally and `wrangler secret put` in production. If the secret was pasted into a chat or issue, rotate it in the Cloudflare dashboard.
