---
title: 开始使用
description: 在本地启动 Looma，开启 demo 模式，跑通第一条 capture。
section: start
order: 1
---

# 开始使用

## 环境要求

- Node.js 22.12+
- pnpm 11+
- 一个 Cloudflare 账号（live 模式需要 D1 + R2）

## 安装

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

`pnpm dev` 默认监听 `http://localhost:3000`。

## Demo 模式

在 `.env.local` 中设置：

```bash
DEMO_MODE=1
```

Demo 模式使用内存 workspace，不会访问 Cloudflare。可以完整体验 Inbox、Library、
Search、Item Detail、Capture 和 Settings。文件上传仍需要 live D1/R2。

## Live 模式

1. 在 Cloudflare 创建 OAuth client，参考 [Cloudflare OAuth](/zh/docs/cloudflare-oauth)。
2. 创建 D1 和 R2：

```bash
pnpm wrangler d1 create looma-db
pnpm wrangler r2 bucket create looma-blobs
pnpm db:migrate:remote
```

Agent token 需要的 KV namespace 是 `looma-kv`；资源命名、binding 和创建命令见
[Cloudflare resources](/zh/docs/cloudflare-resources)。

3. 把 `CLOUDFLARE_ACCOUNT_ID`、`D1_DATABASE_ID`、`R2_BUCKET_NAME` 和 OAuth secret
   写入 `.env.local`。
4. 重启 `pnpm dev`，访问 `/login`，完成 Cloudflare 授权。

## 下一步

- [Architecture](/zh/docs/architecture)
- [API](/zh/docs/api)
- [Database](/zh/docs/database)
