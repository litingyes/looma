---
title: 开发
description: 工具链、目录约定、生成脚本和提交前检查。
section: development
order: 10
---

# 开发

## 工具链

- `pnpm dev` / `pnpm build`：Vite 8。
- `vp check` / `vp lint` / `vp fmt`：Vite+ 1.8。
- `pnpm test`：Node test runner + `tsx`。
- pnpm 配置只放在 `pnpm-workspace.yaml`，不要新增 `.npmrc`。

## 目录结构

```text
src/
├── components/           UI 与业务组件
├── lib/
│   ├── api/              Orval mutator + generated client
│   └── query-client.ts   React Query client
├── routes/               TanStack Router 文件路由
├── server/
│   ├── api/              Hono /api/v1 与 OpenAPI
│   ├── db/               Drizzle schema、D1 adapter、集合/标签工具
│   ├── export/           store-only ZIP writer 与整库归档
│   ├── oauth/            MCP OAuth 2.1 授权服务器
│   ├── services/         共享业务逻辑
│   └── functions.ts      SSR loader 的 server functions
└── server.ts             自定义 server entry
```

## 约定

- SSR loader 走 server functions；浏览器 mutation 走 Orval 生成的客户端。
- API 契约以 `src/server/api/routes.ts` 和 `schemas.ts` 为源，生成物不要手改。
- 新读代码优先使用 Drizzle；复杂原子写入继续使用 `plane.batch`。
- 用户内容、revision 和 blob 只存在用户自己的 D1/R2。
- 集合与导出复用基线表；没有审查 `migrations/000N_*.sql` 前不要新增迁移。
- `ensureCollection` 是创建默认 Inbox 集合的唯一入口；不要硬编码 `col_inbox`。
- MCP OAuth 的 client/code/grant/refresh 记录存在 `LOOMA_KV`；不要新增 auth D1 表。
  OAuth access token 是带 `oauth` 绑定的 Agent record，只被 `/mcp` 接受。
- Cloudflare 资源统一 `looma-<role>`，Worker 为 `looma`；binding 统一 `LOOMA_*`。新增资源前先更新 [Cloudflare resources](/zh/docs/cloudflare-resources)。

## 本地化

- 站点默认 English；简体中文通过 cookie `looma-locale` 记住，app 页面在 SSR 时读取。
- UI 文案在 `src/lib/i18n/messages/en.ts` 和 `zh-CN.ts`；两个字典的键必须保持一致。
- 文档正文：`docs/*.md` 为英文，`docs/zh/*.md` 为简体中文；内链使用对应语言的
  `/docs` 或 `/zh/docs`。
- `pnpm test` 运行 `tests/i18n.test.ts` 和 `tests/docs-locales.test.ts`；`pnpm build`
  校验两套文档的静态产物。
- 修改文案时同时更新两个字典；新增或修改文档时同时提交两种语言版本。

## 生成代码

```bash
pnpm api:spec      # 生成 openapi.json
pnpm api:generate  # 生成 src/lib/api/generated
pnpm api:check     # 检查生成物是否干净
```

## 提交前检查

```bash
pnpm check
pnpm test
pnpm api:check
pnpm build
```
