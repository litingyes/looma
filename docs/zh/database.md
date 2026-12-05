---
title: 数据库
description: Drizzle schema、D1 适配器与迁移规则。
section: concepts
order: 30
---

# 数据库

Looma 不持有中央内容库。Item、Revision 和 Blob 都保存在用户自己的 D1 / R2 中；
Worker 通过 OAuth access token 访问 Cloudflare REST API。

## Drizzle

`src/server/db/schema.ts` 是运行时类型的来源，覆盖：

`vaults`、`sources`、`items`、`revisions`、`blobs`、`relations`、`collections`、
`collection_items`、`tags`、`item_tags`、`activities`、`proposals`、
`processing_jobs`、`search_documents`。

`src/server/db/d1-adapter.ts` 把现有的 `CloudflareDataPlane` 适配成
`drizzle-orm/d1` 期望的 D1 接口。查询和 batch 仍然经由 Cloudflare D1 REST
（通过官方 `cloudflare` SDK），写入也仍然走 D1 batch，因此保留了原有的原子性；
在 REST 传输上不使用 Drizzle 事务。

`search_fts` 是 FTS5 虚拟表，Drizzle schema 无法表达它，所以搜索继续使用原始
SQL；1–2 个字符的 CJK 查询回退到 LIKE。

Agent token 永远不会进入 D1：token 元数据、secret hash 和加密的浏览器会话快照
都存放在 `LOOMA_KV`（KV namespace `looma-kv`）中，因此不会在用户的内容存储里
新增控制面表。未配置 KV 时，Agent 访问返回 `503`，Settings 会显示用于创建它的
命令。

## 迁移

`migrations/0001_data.sql` 是已部署的 D1 基线，包含 FTS5、triggers 和 CHECK 约束。
`migrations/0002_proposals.sql` 增加 Agent 提案队列及其索引。`drizzle/` 只用于
schema diff 和评审。

1. 修改 schema。
2. `pnpm db:generate --name <change>`。
3. 评审 `drizzle/` 中生成的 SQL，并手工补上 FTS5 / triggers / CHECK。
4. 把最终 SQL 复制为下一个 `migrations/000N_*.sql`。
5. `pnpm db:migrate:local` 或 `pnpm db:migrate:remote`。

setup 门禁会按顺序应用每一个已注册的 migration；这两个文件都是幂等的
（`IF NOT EXISTS`），因此已存在的工作区可以再次应用它们。
`tests/setup-schema.test.ts` 和 `tests/schema-parity.test.ts` 会汇总所有
`migrations/*.sql` 文件，并在 Drizzle schema 与已部署 SQL 之间出现漂移时报错。

不要直接对用户的 D1 运行 `drizzle-kit migrate`。

## 提案

`proposals` 是一张控制表，用于存放可供评审的 Agent 写入，保存在用户自己的 D1
里、与内容放在一起：

- `owner_id` 对手动 Agent token 是 `token:<id>`，对 OAuth 是 `grant:<grantId>`，
  因此提案在 access token 每小时轮换后仍然存在。
- `tool` 取值为 `capture_note`、`update_content`、`update_item` 或
  `restore_revision`；`payload_json` 是规范化后的请求。
- `base_revision_id` 是 Agent 发起改动时所基于的 item revision。审批时会把它与
  当前 revision 比较，若不一致则标记为 `conflict`，而不是覆盖较新的编辑。
- `status` 按 `proposed → applied | rejected | conflict | expired` 流转；已应用的
  提案会保存 `result_item_id` 和 `result_revision_id`。
- 审批使用与 UI 相同的 revision batch，以人类作为 revision author，并在
  `metadata_json` 中记录 `proposedBy`。

Token 元数据、secret hash 和 OAuth grant 仍然存放在 `LOOMA_KV` 中，不在这张表里。
