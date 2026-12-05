---
title: 架构
description: Looma 的数据边界、请求流和部署形态。
section: concepts
order: 20
---

# Looma 架构

```text
Browser
├── /docs/*                SSG (prerendered, English)
├── /zh/docs/*             SSG (prerendered, Chinese)
├── SSR loaders            TanStack server functions
└── Browser interaction    Orval client + React Query
                              │
                              ▼
src/server.ts (custom server entry)
├── /api/v1/*              Hono + @hono/zod-openapi
├── /api/openapi.json      OpenAPI 3.1
└── Other paths            TanStack Start SSR
                              │
                              ▼
Shared service layer
├── demo store (DEMO_MODE=1)
└── live data plane
    ├── Drizzle ORM + official Cloudflare SDK (D1 REST)
    └── R2 object API
```

## 边界

- 没有 auth 数据库。Better Auth 以 stateless 模式运行；session 和 account 材料都存在
  加密 cookie 中。
- 没有中心化的内容存储。Item、Revision 和 Blob 存在用户自己的 D1 / R2 里。
- Worker 是无状态的 UI/API 宿主，不持久化 Cloudflare access token。
- 数据面可替换：`DEMO_MODE=1` 使用内存中的 workspace；生产环境默认通过 OAuth 访问
  Cloudflare REST。D1 查询和 accounts 列表走官方 `cloudflare` SDK；R2 对象走 `fetch`，
  因为 R2 要求 key 中的 `/` 原样发送。
- Cloudflare access token 永远不会发送到浏览器。

## 运行时拓扑

`src/server.ts` 是自定义的 server 入口：

- `/api/v1/*` 和 `/api/openapi.json` 交给 Hono。
- 其他所有请求交给 TanStack Start 的 `createStartHandler`，由它处理 SSR 和
  server functions。
- `/api/auth/*` 仍然是 TanStack server route，交给 Better Auth。

SSR loader 调用 `src/server/functions.ts` 里的 server functions；浏览器端的 mutation
调用 `src/lib/api/generated` 里的 Orval 客户端。两者都经过 `src/server/services/*`，
所以认证、workspace 解析和领域逻辑只有一份。

## 请求上下文

`RequestContext` 抽象了两种请求入口：

```ts
interface RequestContext {
  headers: Headers;
  appendSetCookie(cookie: string): void;
}
```

- TanStack server functions 使用 `serverRequestContext()`，set-cookie 通过
  `appendResponseHeader` 写出。
- Hono 使用 `honoRequestContext(c)`，set-cookie 通过 `c.header(..., { append: true })`
  写出。
- Cloudflare OAuth token 刷新在两个入口都能写回 Better Auth cookie。

## 工作区就绪检查

登录后会落到 `/setup/cloudflare`，它是一个门禁，而不是普通表单：

- `getWorkspaceSetup`（GET）针对所选账号执行只读检查：OAuth token、账号、D1
  `looma-db`、基线 schema、R2 `looma-blobs` 以及 `vault_default` 行。结果渲染成进度
  卡片，步骤状态为 `ready`、`action_required`、`blocked` 或 `pending`。
- `provisionWorkspaceStep`（POST）每次调用只执行一个固定的写入：创建 D1 数据库、应用
  打包进来的迁移（`0001` + `0002`）、创建 R2 bucket，或初始化 vault。它要求授权面板
  给出 `consent: true`，拒绝创建被 pin 的数据库，并且是幂等的，因此重试会接手已有资源，
  而不是重复创建。
- `finalizeWorkspace`（POST）重新检查，在全部就绪时记录 `readyAt`。加密的 `looma_cf`
  cookie 此时除账号和 vault 外，还携带 `databaseId`、`bucketName` 和 `readyAt`。
- app 门禁在每次导航时检查 `readyAt` 以及已解析的 database id（来自 cookie 或
  `D1_DATABASE_ID`）。它不调用 Cloudflare，所以门禁开销很低；workspace 状态过期时会
  报错进入 setup 页。
- schema 步骤把打包进来的迁移（`0001_data.sql`、`0002_proposals.sql`）通过 D1 发送。
  每条语句都是 `IF NOT EXISTS`，所以重复执行是安全的，已有的 workspace 也无需手工迁移
  就能接上 `proposals`。
- `LOOMA_KV` 属于部署级；setup 卡片把它报告为可选，并且从不尝试创建它。

## 数据

- D1 表：`vaults`、`sources`、`items`、`revisions`、`blobs`、`relations`、
  `collections`、`collection_items`、`tags`、`item_tags`、`activities`、`proposals`、
  `processing_jobs`、`search_documents`、`search_fts`。集合和导出复用基线表；
  `proposals` 是唯一为 Agent 写入新增的表（迁移 `0002_proposals.sql`）。
- Revisions 是 append-only，由 SQLite triggers 强制。
- 一次 revision commit 使用条件 INSERT 加 CAS batch，因此冲突不会留下孤儿 revision。
- FTS5 使用 trigram tokenizer；1–2 个字符的 CJK 查询回退到 LIKE。
- `search_fts` 是虚拟表，不在 Drizzle schema 中表达；继续用原始 SQL 查询。

## 集合

`collections` 和 `collection_items` 在基线中已经存在。本版本为它们补上了 CRUD 和计数。
一个条目最多属于一个集合；写入会替换成员关系，读取使用 `LIMIT 1`。Library 把集合当作
过滤条件（`/library?collection=<id>`），因此同一张表、kind 过滤和搜索都留在同一个页面里。
删除集合会移除成员关系，但不会删除条目。

`ensureCollection` 按名称解析默认 Inbox，而不是硬编码 `col_inbox` id，所以重命名或删除
Inbox 都不会让后续的笔记/文件采集落进错误的集合；之后的笔记/文件采集会按需重建 Inbox。

## 导出

`GET /api/v1/export` 用原始 SQL 读取 items、sources、revisions、collections 和 blob
元数据，从 R2 取回对象，再在内存中组装 store-only ZIP。归档里包含 manifest、JSONL
文件、`blobs/<blobId>`，以及覆盖其他所有文件的 `checksums.sha256`。上限是 25MB；更大的
vault 会收到 `413 export_too_large`。缺失的 R2 对象会被跳过并记录在 manifest 中，而不是
让整个导出失败。

条目导出对文本条目返回带 front matter 的 Markdown；二进制条目继续走 blob 下载。两个导出
路由对 Bearer token 都要求 `export:create`。live vault 的导出会写一条 `vault.export`
活动。

## MCP 写入与提案

MCP 是 `src/server/services/*` 之上的一层薄适配器，所以 Agent 写入遵循与 UI 相同的
revision、search 和 activity 规则：

```text
MCP tool (capture_note / update_content / update_item / restore_revision)
  ├─ 根据 scopes 解析策略
  │    vault:write  → 直接写入
  │    vault:propose → 提案
  │    capture:create → 仅直接采集
  ├─ 直接写入：items service → 条件 revision batch → D1 + activity
  └─ 审核：proposals 行 → Inbox → 批准（人工）
       ├─ 用 item 当前 revision 重新校验 base_revision_id
       ├─ 带 expectedRevisionId 经 items service 应用
       ├─ 标记 applied，记录 result ids，写入 proposal.approve
       └─ reject/conflict/expired 是终态
```

- 一个 proposal 保存规范化后的 payload 以及 base revision。Agent 通过 `owner_id` 拥有
  它：手动 token 的 id，或 OAuth **grant** 的 id，因此每小时轮换一次 access token 也不会
  让它失去归属。
- 批准只能通过 cookie 会话进行。revision 作者就是批准人；其 `metadata_json` 记录
  `proposedBy` 和 `proposalId`。直接写入使用 `agent:<tokenId>` 作为作者。
- 直接写入 revision 是条件性的：revision 插入和 item 更新都由 `current_revision_id`
  守护，search/activity 写入只在新 revision 存在时才执行。整个 batch 是原子的；不匹配
  时返回 `409 revision_conflict`，而不是留下部分提交。
- proposal 在七天后过期。目标已过期或缺失会变成 `conflict`；已应用的 proposal 在重试时
  是幂等的。
- `clientRequestId` 使用 24 小时的幂等记录；限流是 best-effort 的 KV 固定窗口（每分钟
  120 次 MCP 请求，每小时 30 次写入）。

## 数据访问

- `src/server/db/schema.ts` 是 Drizzle 类型的来源。
- `src/server/db/d1-adapter.ts` 把 `CloudflareDataPlane` 适配成 `drizzle-orm/d1` 期望的
  D1 接口。
- `src/server/cloudflare.ts` 使用官方 `cloudflare` SDK 的 tree-shakable client 执行 D1
  的 `query`/`batch` 并读取 accounts；D1 请求保持 `maxRetries: 0`，避免重试造成重复
  写入。
- R2 对象 I/O 仍然使用 `fetch`：R2 API 要求对象 key 中的 `/` 按字面发送，而 SDK 的 path
  encoder 会把它编码成 `%2F`。
- 读路径优先使用 Drizzle；复杂的原子写入继续使用 `plane.batch`，以保留 D1 batch 语义。
  集合的成员关系替换使用一个 batch，删除使用一个 batch；导出使用原始 SQL，因为它是跨五张
  表的快照读取。
- REST transport 上不使用 `db.transaction()`。

## 客户端契约

`src/server/api/routes.ts` 和 `schemas.ts` 是 OpenAPI 契约的来源：

1. `pnpm api:spec` 生成 `openapi.json`。
2. `pnpm api:generate` 生成 `src/lib/api/generated`。
3. 浏览器 mutation 通过自定义的 `apiFetch` mutator 调用 `/api/v1`，并返回 Orval 期望的
   `{ data, status, headers }` envelope。

生成物永远不手改；契约变更后重新生成并运行 `pnpm api:check`。

## 文档

`docs/*.md` 是英文，`docs/zh/*.md` 是简体中文。`src/lib/docs.ts` 在构建时用 Vite 的
`import.meta.glob` 收集两套文档，TanStack Start 的 `prerender` 覆盖 `/docs` 和
`/zh/docs`，分别写入 `dist/client/docs/**` 和 `dist/client/zh/docs/**`。`pnpm build` 会
检查两套文档里的每个 Markdown 文件都有对应的静态 HTML 页面。

## Agent 访问

```text
Settings（浏览器会话）
  └─ createAgentToken
       ├─ 读取当前 Cloudflare account / vault
       ├─ getCloudflareAccessToken（必要时刷新）
       ├─ 过滤并封装 better-auth.session_* / account_data cookie
       └─ LOOMA_KV.put(`agent:<id>`, record, 30d)

Agent（Bearer）或 MCP OAuth 客户端
  ├─ POST /mcp 或 GET /api/v1/*
  ├─ LOOMA_KV.get → 校验 secret hash / 有效期 / 是否已撤销
  ├─ OAuth：加载 grant，强制 audience 为 `/mcp`
  ├─ 解封 cookie jar + 注入 looma_cf(selection)
  ├─ 复用 getViewer / getWorkspace / getDataPlane
  ├─ scope + zone 策略（library / archive）
  └─ 把刷新后的 Set-Cookie 合并回 KV 和 grant

MCP OAuth
  ├─ GET /.well-known/oauth-protected-resource
  ├─ GET /.well-known/oauth-authorization-server
  ├─ POST /oauth/register（DCR；public client，无 secret）
  ├─ GET /oauth/authorize（浏览器会话 + 授权同意）
  ├─ POST /oauth/token（PKCE S256；access + 轮换 refresh）
  ├─ POST /oauth/revoke
  └─ POST /mcp（携带签发的 Bearer token）
```

- `LOOMA_KV`（namespace `looma-kv`）保存 token 元数据、secret 哈希、加密的浏览器会话
  快照，以及 OAuth 的 client/code/grant/refresh 记录；它不存储用户内容。
- Agent token 是不透明字符串 `looma_agent_<id>_<secret>`；服务端只保存哈希，明文只显示
  一次。
- OAuth access token 复用同一份不透明 Agent 记录，并附加 `oauth` 绑定（`clientId`、
  `grantId`、`audience`）；它只被 `/mcp` 接受。
- token 或 grant 会绑定创建时的 Cloudflare 账号和 Vault；两者都不能通过参数切换。
- REST Bearer token 暴露 `vault:read`，以及可选的 `capture:create`、`vault:propose`、
  `vault:write` 和 `export:create`。`vault:propose` 以 MCP 为主，只创建可审核的提案；
  `vault:write` 允许直接通过 MCP 和 REST 编辑，并隐含 capture 权限。OAuth scope 是同一组
  read/propose/write，再加 AS 级别的 `offline_access`。
- OAuth 只支持 DCR；CIMD 是后续工作。授权码有效期 5 分钟且只能使用一次；access token
  1 小时；refresh token 30 天并且会轮换。
- 本地 `pnpm dev` 没有 Cloudflare Vite Plugin，因此使用内存存储；生产环境使用来自
  `cloudflare:workers` 的 `LOOMA_KV` 绑定。
- 撤销会向 token 或 grant 写入 `revokedAt` 墓碑；KV 最终一致，因此跨 colo 传播最多需要
  约 60 秒。

## 认证

- Better Auth `socialProviders.cloudflare`。
- `offline_access` scope 加 refresh-token grant，用于长期访问。
- stateless session 和 account cookie 有效期 30 天；Agent token 复用同一个 session。
- 账号选择保存在加密的 `looma_cf` cookie 中，其中不包含 OAuth token。
- Cloudflare token 永远不会离开服务端。
