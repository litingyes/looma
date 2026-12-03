---
title: API
description: /api/v1 契约、认证方式和 Orval 客户端生成。
section: Develop
order: 20
---

# API

Looma 的公开 HTTP 契约由 Hono 定义，OpenAPI 3.1 文档在 `/api/openapi.json`。

## Authentication

浏览器使用 Better Auth session cookie；Cloudflare account 选择保存在加密的
`looma_cf` cookie 中。Cloudflare access token 永远不下发到浏览器。

API v1 目前只接受 cookie 认证。Agent token / MCP 是后续里程碑。

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | 公开健康检查 |
| GET | `/api/v1/items` | 列出 active items |
| GET | `/api/v1/items/{itemId}` | Item detail + revisions + relations |
| GET | `/api/v1/search?q=` | 标题、正文、标签搜索 |
| GET | `/api/v1/inbox` | processing jobs + recent |
| GET | `/api/v1/stats` | vault 计数 |
| POST | `/api/v1/items` | 创建 markdown note |
| PATCH | `/api/v1/items/{itemId}` | 更新 title / tags / collection |
| PUT | `/api/v1/items/{itemId}/content` | 追加 revision |
| POST | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | 恢复 revision |
| POST | `/api/v1/uploads` | 上传文件到 R2 并创建 item |
| GET | `/api/v1/items/{itemId}/blob` | 下载当前二进制 revision |

错误统一为：

```json
{
  "error": {
    "code": "validation_error",
    "message": "Invalid request."
  }
}
```

## Client generation

`src/server/api/routes.ts` 和 `schemas.ts` 是契约源。

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
```

前端 mutation 使用生成的 React Query hooks，例如 `useCaptureNote`、
`useUpdateItemContent` 和 `useUploadFile`。SSR loader 继续调用 server functions，
两者共享 `src/server/services/*` 的业务逻辑。
