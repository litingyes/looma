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
2. 把 client 凭证和 `BETTER_AUTH_SECRET` 写进 `.env.local`，重启 `pnpm dev`。
3. 打开 `/login`，完成 Cloudflare 授权。
4. 进入页面前，setup 页会检查账号资源：D1 数据库 `looma-db`、它的 schema、
   R2 存储桶 `looma-blobs` 和默认 `vault_default`。缺失项会以进度卡片上的
   待处理步骤出现。
5. 勾选授权后，Looma 才会创建并初始化这些资源。它只使用上面固定的名称，
   不会删除任何资源，并在每一步后重新检查，直到工作区就绪。
6. 如果你希望自己管理资源，可以用 `wrangler` 创建并 pin `D1_DATABASE_ID` /
   `R2_BUCKET_NAME`；setup 页只做校验，不创建。

Agent token 需要的 KV namespace `looma-kv` 是部署时 binding，会作为可选检查展示，
不会通过 OAuth 创建。资源命名和创建命令见
[Cloudflare 资源](/zh/docs/cloudflare-resources)。

## 采集、整理、导出

- **采集**：打开 Capture，选择 Note 或 File。网页仍可作为导入/demo 数据存在，
  但 Looma 不提供服务端网页采集。
- **整理**：从侧栏 `+` 或 Library 的集合 chips 新建集合。本版本一个条目属于
  一个集合；删除集合不会删除条目。如果删除了 Inbox 集合，下次笔记/文件采集
  会自动重建。
- **导出**：在文本条目上使用 **Export item**，或在 Settings 中使用
  **Request vault export**。整库 ZIP 包含 manifest、JSONL 数据、原始文件与
  校验和，上限 25MB。

## 下一步

- [Architecture](/zh/docs/architecture)
- [API](/zh/docs/api)
- [Database](/zh/docs/database)
