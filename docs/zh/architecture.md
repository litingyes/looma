---
title: 架构
description: Looma 的数据边界、请求流和部署形态。
section: concepts
order: 20
---

# Looma 架构

```text
Browser
├── /docs/*                SSG（构建时预渲染，英文）
├── /zh/docs/*             SSG（构建时预渲染，中文）
├── SSR loaders            TanStack server functions
└── 浏览器交互              Orval client + React Query
                              │
                              ▼
src/server.ts（自定义 server entry）
├── /api/v1/*              Hono + @hono/zod-openapi
├── /api/openapi.json      OpenAPI 3.1
└── 其他路径                TanStack Start SSR
                              │
                              ▼
共享 service 层
├── demo store（DEMO_MODE=1）
└── live data plane
    ├── Drizzle ORM + official Cloudflare SDK (D1 REST)
    └── R2 object API
```

## 边界

- 没有 auth database。Better Auth 运行在 stateless 模式；session 和 account
  material 存在加密 cookie 中。
- 没有中央内容库。Item、Revision 和 Blob 存在用户自己的 D1 / R2。
- Worker 是 stateless UI/API host，不持久化 Cloudflare access token。
- Data plane 可替换：`DEMO_MODE=1` 使用内存 workspace；生产默认通过 OAuth
  访问 Cloudflare REST。D1 查询与 accounts 列表走官方 `cloudflare` SDK；
  R2 对象走 fetch，因为 R2 要求 key 中的 `/` 原样发送。
- Cloudflare access token 永远不下发到浏览器。

## 运行时拓扑

`src/server.ts` 是自定义 server entry：

- `/api/v1/*` 和 `/api/openapi.json` 交给 Hono。
- 其他请求交给 TanStack Start 的 `createStartHandler`，由 Start 处理 SSR 和
  server functions。
- `/api/auth/*` 仍是 TanStack server route，交给 Better Auth。

SSR loader 调用 `src/server/functions.ts` 的 server functions；浏览器 mutation
调用 `src/lib/api/generated` 里的 Orval 客户端。两者都进入
`src/server/services/*`，所以认证、workspace 解析和领域逻辑只有一份。

## 请求上下文

`RequestContext` 抽象了两种请求入口：

```ts
interface RequestContext {
  headers: Headers;
  appendSetCookie(cookie: string): void;
}
```

- TanStack server function 用 `serverRequestContext()`，set-cookie 走
  `appendResponseHeader`。
- Hono 用 `honoRequestContext(c)`，set-cookie 走 `c.header(..., { append: true })`。
- Cloudflare OAuth token refresh 在两种入口都能写回 Better Auth cookie。

## 工作区就绪检查

登录后会落到 `/setup/cloudflare`，它是一个门禁而不是普通表单：

- `getWorkspaceSetup`（GET）对所选账号做只读检查：OAuth token、账号、D1
  `looma-db`、基线 schema、R2 `looma-blobs` 和 `vault_default` 行。结果渲染成
  进度卡片，步骤状态为 `ready`、`action_required`、`blocked` 或 `pending`。
- `provisionWorkspaceStep`（POST）每次只执行一个固定写入：创建 D1、应用
  `migrations/0001_data.sql`、创建 R2 bucket，或初始化 vault。它要求授权面板
  提交 `consent: true`，拒绝在 `D1_DATABASE_ID` pin 的情况下创建数据库，并且
  幂等：重试会采用已有资源而不是重复创建。
- `finalizeWorkspace`（POST）重新检查，全部就绪时写入 `readyAt`。加密的
  `looma_cf` cookie 现在除了账号和 vault，还携带 `databaseId`、`bucketName`
  和 `readyAt`。
- app 门禁在每次导航时只检查 `readyAt` 与已解析的 database id（cookie 或
  `D1_DATABASE_ID`），不调用 Cloudflare，因此开销很低；资源失效时由页面错误
  引导回 setup。
- schema 步骤把打包进 Worker 的 `migrations/0001_data.sql`（`?raw`）通过一次
  D1 query 发送。D1 会把分号分隔的多条语句按 batch 执行，且基线全部是
  `IF NOT EXISTS`，所以可以安全重放。
- `LOOMA_KV` 是部署级绑定；setup 卡片把它标为可选，绝不会尝试创建。

## 数据

- D1 表：`vaults`、`sources`、`items`、`revisions`、`blobs`、`relations`、
  `collections`、`collection_items`、`tags`、`item_tags`、`activities`、
  `processing_jobs`、`search_documents`、`search_fts`。集合与导出复用这些基线表，
  没有为它们新增表。
- Revisions 是 append-only，由 SQLite triggers 强制。
- Revision commit 使用条件 INSERT + CAS batch，冲突不会留下 orphan revision。
- FTS5 使用 trigram tokenizer；1–2 个字符的 CJK 查询回退到 LIKE。
- `search_fts` 是虚拟表，不进入 Drizzle schema；继续由原始 SQL 查询。

## 集合

`collections` 与 `collection_items` 在基线中已经存在；本版本补上 CRUD 与计数。
一个条目最多属于一个集合：写入时替换成员关系，读取用 `LIMIT 1`。Library 把
集合当作过滤条件（`/library?collection=<id>`），因此表格、kind 筛选与搜索仍然
只有一份。删除集合只移除成员关系，不删除条目。

`ensureCollection` 按名称解析默认 Inbox，而不是硬编码 `col_inbox` id，因此
重命名或删除 Inbox 不会让后续笔记/文件采集写进错误集合；下一次采集会按需重建 Inbox。

## 导出

`GET /api/v1/export` 用原始 SQL 读取条目、来源、修订、集合与 blob 元数据，
从 R2 读取对象，在内存中组装 store-only ZIP。归档包含 manifest、JSONL 文件、
`blobs/<blobId>`，以及覆盖其他所有文件的 `checksums.sha256`。上限 25MB；
超出返回 `413 export_too_large`。缺失的 R2 对象会被跳过并记录在 manifest 中，
不会让整个导出失败。

单品导出返回带 front matter 的 Markdown；二进制条目继续使用 blob 下载。两个
导出端点对 Bearer token 都要求 `export:create`。live 模式导出会写一条
`vault.export` 活动。

## 数据访问

- `src/server/db/schema.ts` 是 Drizzle 类型来源。
- `src/server/db/d1-adapter.ts` 把 `CloudflareDataPlane` 适配成
  `drizzle-orm/d1` 需要的 D1 接口。
- `src/server/cloudflare.ts` 用官方 `cloudflare` SDK 的 tree-shakable client
  执行 D1 `query`/`batch`，并读取 accounts；D1 请求保持 `maxRetries: 0`，
  避免重试造成重复写入。
- R2 对象 I/O 仍用 `fetch`：R2 API 要求 object key 中的 `/` 字面传输，SDK 的
  path encoder 会把它编码成 `%2F`。
- 读路径优先 Drizzle；复杂原子写入继续 `plane.batch`，保持 D1 batch 语义。
- REST transport 上不使用 `db.transaction()`。

## 客户端契约

`src/server/api/routes.ts` 和 `schemas.ts` 是 OpenAPI 的源：

1. `pnpm api:spec` 生成 `openapi.json`。
2. `pnpm api:generate` 生成 `src/lib/api/generated`。
3. 浏览器 mutation 通过自定义 `apiFetch` mutator 调用 `/api/v1`，并返回 Orval
   期望的 `{ data, status, headers }` envelope。

生成物不手改；契约变更后重新生成并运行 `pnpm api:check`。

## 文档

`docs/*.md` 是英文文档，`docs/zh/*.md` 是简体中文文档；两者同时是仓库文档和站点内容。
`src/lib/docs.ts` 用 Vite 的 `import.meta.glob` 在构建时分别收集两套 Markdown。
TanStack Start 的 `prerender` 放行 `/docs` 与 `/docs/*`（英文）以及 `/zh/docs` 与
`/zh/docs/*`（中文），构建产物分别写到 `dist/client/docs/**` 和
`dist/client/zh/docs/**`。`pnpm build` 会检查每种语言的每个 Markdown 都有对应的静态 HTML。
文档站的语言由 URL 决定；app 页面的语言由 `looma-locale` cookie 在 SSR 时决定。

## Agent 访问

```text
Settings（浏览器会话）
  └─ createAgentToken
       ├─ 读取当前 Cloudflare account / vault
       ├─ getCloudflareAccessToken（必要时刷新）
       ├─ 过滤并 seal better-auth.session_* / account_data cookie
       └─ LOOMA_KV.put(`agent:<id>`, record, 30d)

Agent（Bearer）或 MCP OAuth 客户端
  ├─ POST /mcp 或 GET /api/v1/*
  ├─ LOOMA_KV.get → 校验 secret hash / expiry / revoked
  ├─ OAuth：加载 grant，校验 audience 为 `/mcp`
  ├─ 解封 cookie jar + 注入 looma_cf(selection)
  ├─ 复用 getViewer / getWorkspace / getDataPlane
  ├─ scope + zone 策略（library / archive）
  └─ 把刷新后的 Set-Cookie 合并回 KV 和 grant

MCP OAuth
  ├─ GET /.well-known/oauth-protected-resource
  ├─ GET /.well-known/oauth-authorization-server
  ├─ POST /oauth/register（DCR；public client，无 secret）
  ├─ GET /oauth/authorize（浏览器会话 + 授权页）
  ├─ POST /oauth/token（PKCE S256；access + 轮换 refresh）
  ├─ POST /oauth/revoke
  └─ POST /mcp（用签发的 Bearer token）
```

- `LOOMA_KV`（namespace `looma-kv`）存 token 元数据、secret hash、加密的浏览器会话快照，
  以及 OAuth client/code/grant/refresh 记录；不存用户内容。
- Agent token 是 opaque 字符串 `looma_agent_<id>_<secret>`，服务端只存 hash；明文只显示一次。
- OAuth access token 复用同一种 opaque Agent record，并附加 `oauth` 绑定
  （`clientId`、`grantId`、`audience`）；只被 `/mcp` 接受。
- token 或 grant 绑定创建时的 Cloudflare account 和 Vault；不能通过参数切换。
- REST 的 Bearer 开放 `vault:read` 与可选的 `capture:create`、`export:create`；
  MCP 永远只读。OAuth scope 是 `vault:read` 加 AS 级的 `offline_access`。
- OAuth 只支持 DCR；CIMD 是后续项。授权码 5 分钟、一次性；access token 1 小时；
  refresh token 30 天并轮换。
- 本地 `pnpm dev` 没有 Cloudflare Vite Plugin，使用内存 store；生产走
  `cloudflare:workers` 的 `LOOMA_KV` binding。
- 撤销写 `revokedAt` 墓碑到 token 或 grant；KV 最终一致，跨 colo 传播最多约 60 秒。

## 认证

- Better Auth `socialProviders.cloudflare`。
- `offline_access` scope + refresh-token grant 用于长期访问。
- stateless session 与 account cookie 有效期 30 天；Agent token 复用同一会话。
- Account selection 存在加密的 `looma_cf` cookie 中，不包含 OAuth token。
- Cloudflare token 不离开服务端。
