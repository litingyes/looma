---
title: Architecture
description: Looma 的数据边界、请求流和部署形态。
section: Concepts
order: 20
---

# Looma architecture

```text
Browser
├── /docs/*                SSG（构建时预渲染）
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
    ├── Drizzle ORM + D1 REST adapter
    └── R2 object API
```

## Boundaries

- 没有 auth database。Better Auth 运行在 stateless 模式；session 和 account
  material 存在加密 cookie 中。
- 没有中央内容库。Item、Revision 和 Blob 存在用户自己的 D1 / R2。
- Worker 是 stateless UI/API host，不持久化 Cloudflare access token。
- Data plane 可替换：`DEMO_MODE=1` 使用内存 workspace；生产默认通过 OAuth
  访问 Cloudflare REST。
- Cloudflare access token 永远不下发到浏览器。

## Runtime topology

`src/server.ts` 是自定义 server entry：

- `/api/v1/*` 和 `/api/openapi.json` 交给 Hono。
- 其他请求交给 TanStack Start 的 `createStartHandler`，由 Start 处理 SSR 和
  server functions。
- `/api/auth/*` 仍是 TanStack server route，交给 Better Auth。

SSR loader 调用 `src/server/functions.ts` 的 server functions；浏览器 mutation
调用 `src/lib/api/generated` 里的 Orval 客户端。两者都进入
`src/server/services/*`，所以认证、workspace 解析和领域逻辑只有一份。

## Request context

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

## Data

- D1 表：`vaults`、`sources`、`items`、`revisions`、`blobs`、`relations`、
  `collections`、`collection_items`、`tags`、`item_tags`、`activities`、
  `processing_jobs`、`search_documents`、`search_fts`。
- Revisions 是 append-only，由 SQLite triggers 强制。
- Revision commit 使用条件 INSERT + CAS batch，冲突不会留下 orphan revision。
- FTS5 使用 trigram tokenizer；1–2 个字符的 CJK 查询回退到 LIKE。
- `search_fts` 是虚拟表，不进入 Drizzle schema；继续由原始 SQL 查询。

## Data access

- `src/server/db/schema.ts` 是 Drizzle 类型来源。
- `src/server/db/d1-adapter.ts` 把 `CloudflareDataPlane` 适配成
  `drizzle-orm/d1` 需要的 D1 接口。
- 读路径优先 Drizzle；复杂原子写入继续 `plane.batch`，保持 D1 batch 语义。
- REST transport 上不使用 `db.transaction()`。

## Client contract

`src/server/api/routes.ts` 和 `schemas.ts` 是 OpenAPI 的源：

1. `pnpm api:spec` 生成 `openapi.json`。
2. `pnpm api:generate` 生成 `src/lib/api/generated`。
3. 浏览器 mutation 通过自定义 `apiFetch` mutator 调用 `/api/v1`，并返回 Orval
   期望的 `{ data, status, headers }` envelope。

生成物不手改；契约变更后重新生成并运行 `pnpm api:check`。

## Docs

`docs/*.md` 同时是仓库文档和站点内容。`src/lib/docs.ts` 用 Vite 的
`import.meta.glob` 在构建时收集 Markdown，TanStack Start 的 `prerender` 只放行
`/docs` 和 `/docs/*`，构建产物写到 `dist/client/docs/**`。`pnpm build` 会检查
每个 Markdown 都有对应的静态 HTML。

## Auth

- Better Auth `socialProviders.cloudflare`。
- `offline_access` scope + refresh-token grant 用于长期访问。
- Account selection 存在加密的 `looma_cf` cookie 中，不包含 OAuth token。
- MCP / REST agent token 是后续里程碑；Cloudflare token 不离开服务端。
