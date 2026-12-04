---
title: Database
description: Drizzle schema、D1 适配器和迁移规则。
section: Concepts
order: 30
---

# Database

Looma 不持有中央内容库。Item、Revision 和 Blob 保存在用户自己的 D1 / R2；
Worker 通过 OAuth access token 访问 Cloudflare REST API。

## Drizzle

`src/server/db/schema.ts` 是运行时类型来源，覆盖：

`vaults`、`sources`、`items`、`revisions`、`blobs`、`relations`、`collections`、
`collection_items`、`tags`、`item_tags`、`activities`、`processing_jobs`、
`search_documents`。

`src/server/db/d1-adapter.ts` 把现有 `CloudflareDataPlane` 适配成
`drizzle-orm/d1` 需要的 D1 接口。查询和 batch 仍走 Cloudflare D1 REST
（通过官方 `cloudflare` SDK），写入仍走 D1 batch，因此保持原有原子性；
REST transport 上不使用 Drizzle transaction。

`search_fts` 是 FTS5 虚拟表，Drizzle schema 不表达它，搜索继续使用原始 SQL；
1–2 个字符的 CJK 查询回退到 LIKE。

Agent token 不进入 D1：token 元数据、secret hash 和加密的浏览器会话快照存在
`LOOMA_KV`（KV namespace `looma-kv`），避免在用户内容库里增加控制面表。KV 未配置时 Agent access 返回
`503`，Settings 会显示创建命令。

## Migrations

`migrations/0001_data.sql` 是已部署的 D1 基线，包含 FTS5、triggers 和 CHECK。
`drizzle/` 只用于 schema diff 和评审。

1. 修改 schema。
2. `pnpm db:generate --name <change>`。
3. 评审 `drizzle/` 生成的 SQL，手工补齐 FTS5 / triggers / CHECK。
4. 把最终 SQL 复制为下一个 `migrations/000N_*.sql`。
5. `pnpm db:migrate:local` 或 `pnpm db:migrate:remote`。

不要直接对用户 D1 执行 `drizzle-kit migrate`。
