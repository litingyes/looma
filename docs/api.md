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

Agent 使用 Settings 创建的 Bearer token：

```http
Authorization: Bearer looma_agent_...
```

- Bearer 存在时只认 Bearer，不 fallback 到 cookie。
- 无效/过期/撤销返回 `401`；scope 不足返回 `403`。
- 只读 token 只有 `vault:read`；需要采集时创建时勾选 `capture:create`。
- token 管理只在 Settings UI，不开放 REST。

更多 Agent / MCP 说明见 [MCP 与 Agent access](/docs/mcp)。

## Scopes

| Method / Path | Cookie | `vault:read` | `capture:create` |
|---|---|---|---|
| `GET/HEAD /api/v1/**` | yes | yes | yes |
| `POST /api/v1/items` | yes | no | yes |
| `POST /api/v1/uploads` | yes | no | yes |
| `PATCH/PUT /api/v1/items/**`、restore | yes | no | no |

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | 公开健康检查 |
| GET | `/api/v1/items` | 列出 active items |
| GET | `/api/v1/items/{itemId}` | Item detail + revisions + relations |
| GET | `/api/v1/items/{itemId}/relations` | accepted incoming/outgoing relations |
| GET | `/api/v1/search?q=` | 标题、正文、标签搜索 |
| GET | `/api/v1/context?q=&maxTokens=` | Context Package（带 citations） |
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

`401` 带 `WWW-Authenticate: Bearer realm="looma"`；scope 不足的 `403` 带
`Bearer error="insufficient_scope", scope="..."`。

## Client generation

`src/server/api/routes.ts` 和 `schemas.ts` 是契约源。

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # 生成物漂移检查
```

前端 mutation 使用生成的 React Query hooks，例如 `useCaptureNote`、
`useUpdateItemContent` 和 `useUploadFile`。SSR loader 继续调用 server functions，
两者共享 `src/server/services/*` 的业务逻辑。
