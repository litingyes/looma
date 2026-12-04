---
title: Development
description: 工具链、目录约定、生成脚本和提交前检查。
section: Development
order: 10
---

# Development

## Toolchain

- `pnpm dev` / `pnpm build`：Vite 8。
- `vp check` / `vp lint` / `vp fmt`：Vite+ 1.8。
- `pnpm test`：Node test runner + `tsx`。
- pnpm 配置只放在 `pnpm-workspace.yaml`，不要新增 `.npmrc`。

## Layout

```text
src/
├── components/           UI 与业务组件
├── lib/
│   ├── api/              Orval mutator + generated client
│   └── query-client.ts   React Query client
├── routes/               TanStack Router 文件路由
├── server/
│   ├── api/              Hono /api/v1 与 OpenAPI
│   ├── db/               Drizzle schema + D1 adapter
│   ├── services/         共享业务逻辑
│   └── functions.ts      SSR loader 的 server functions
└── server.ts             自定义 server entry
```

## Conventions

- SSR loader 走 server functions；浏览器 mutation 走 Orval 生成的客户端。
- API 契约以 `src/server/api/routes.ts` 和 `schemas.ts` 为源，生成物不要手改。
- 新读代码优先使用 Drizzle；复杂原子写入继续使用 `plane.batch`。
- 用户内容、revision 和 blob 只存在用户自己的 D1/R2。
- Cloudflare 资源统一 `looma-<role>`，Worker 为 `looma`；binding 统一 `LOOMA_*`。新增资源前先更新 [Cloudflare resources](/docs/cloudflare-resources)。

## Generated code

```bash
pnpm api:spec      # 生成 openapi.json
pnpm api:generate  # 生成 src/lib/api/generated
pnpm api:check     # 检查生成物是否干净
```

## Before commit

```bash
pnpm check
pnpm test
pnpm api:check
pnpm build
```
