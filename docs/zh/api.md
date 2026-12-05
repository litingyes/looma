---
title: API
description: /api/v1 契约、认证、笔记/文件、集合、导出与 Orval 客户端生成。
section: develop
order: 20
---

# API

Looma 的公开 HTTP 契约由 Hono 定义，OpenAPI 3.1 文档位于
`/api/openapi.json`。

## 认证

浏览器使用 Better Auth 会话 cookie；Cloudflare 账号选择保存在加密的
`looma_cf` cookie 中。Cloudflare access token 永远不会发送到浏览器。

Agent 使用 Settings 中创建的 Bearer token：

```http
Authorization: Bearer <looma_agent_token>
```

- 请求携带 Bearer token 时只接受 Bearer token，不会回退到 cookie。
- 无效、过期或已撤销的 token 返回 `401`；权限不足返回 `403`。
- 勾选 **Allow capture** 获得 `capture:create`；勾选 **Allow export** 获得
  `export:create`。每个 token 仍然包含 `vault:read`。
- token 管理只在 Settings UI 中提供，不通过 REST 暴露。

## 权限范围

| 请求 | Cookie | `vault:read` | `capture:create` | `export:create` |
|---|---|---|---|---|
| `GET /api/v1/health` | 公开 | 公开 | 公开 | 公开 |
| `GET /api/v1/items`、`/items/{itemId}`、`/items/{itemId}/blob`、`/items/{itemId}/relations` | 是 | 是 | 是 | 是 |
| `GET /api/v1/search`、`/context`、`/inbox`、`/stats`、`/collections` | 是 | 是 | 是 | 是 |
| `POST /api/v1/items`、`/api/v1/uploads` | 是 | 否 | 是 | 否 |
| `PATCH/PUT /api/v1/items/**`；修订恢复 | 是 | 否 | 否 | 否 |
| `POST/PATCH/DELETE /api/v1/collections/**` | 是 | 否 | 否 | 否 |
| `GET /api/v1/export`、`GET /api/v1/items/{itemId}/export` | 是 | 否 | 否 | 是 |

`401` 会带 `WWW-Authenticate: Bearer realm="looma"`；权限不足的 `403` 会带
`Bearer error="insufficient_scope", scope="..."`。

MCP OAuth endpoint 在 `/oauth/*` 和 `/.well-known/*`，**不属于** `/api/v1` 契约，
不会出现在 `openapi.json`；详见 [MCP 与 Agent 访问](/zh/docs/mcp)。OAuth access token
绑定 `/mcp`，不能用于 `/api/v1`。

## 端点

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/health` | 公开健康检查 |
| GET | `/api/v1/items` | 列出活跃条目；可选 `collectionId` |
| GET | `/api/v1/items/{itemId}` | 条目详情 + 修订 + 关系 |
| GET | `/api/v1/items/{itemId}/relations` | 已接受的关系 |
| GET | `/api/v1/search?q=` | 搜索标题、正文与标签 |
| GET | `/api/v1/context?q=&maxTokens=` | 带引用的上下文包 |
| GET | `/api/v1/inbox` | 处理任务 + 最近条目 |
| GET | `/api/v1/stats` | 数据空间计数 |
| GET | `/api/v1/collections` | 集合及活跃条目计数 |
| POST | `/api/v1/collections` | 新建集合 |
| PATCH | `/api/v1/collections/{collectionId}` | 重命名或修改描述 |
| DELETE | `/api/v1/collections/{collectionId}` | 删除集合；条目保留 |
| POST | `/api/v1/items` | 新建 Markdown 笔记 |
| PATCH | `/api/v1/items/{itemId}` | 修改标题 / 标签 / 集合 |
| PUT | `/api/v1/items/{itemId}/content` | 追加修订 |
| POST | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | 恢复修订 |
| POST | `/api/v1/uploads` | 上传文件到 R2 并创建条目 |
| GET | `/api/v1/items/{itemId}/blob` | 下载当前二进制修订 |
| GET | `/api/v1/items/{itemId}/export` | 将文本条目导出为 Markdown |
| GET | `/api/v1/export` | 将数据空间导出为 ZIP |

## 集合

集合是条目的视图。本版本一个条目最多属于一个集合；删除集合只移除成员关系，
不会删除条目。`GET /api/v1/collections` 返回活跃条目的 `itemCount`（Agent token 只统计
library/archive），`GET /api/v1/items?collectionId=<id>` 用于过滤。

`PATCH /api/v1/items/{itemId}` 仍然接受集合**名称**；服务端会解析并
在需要时创建集合。集合的创建、修改、删除只允许 cookie 会话；Agent 可用
`vault:read` 读取集合。

## 导出

- `GET /api/v1/items/{itemId}/export` 返回带 YAML 兼容 front matter 的
  Markdown。二进制条目返回 `409 item_not_text`，请改用 blob 端点下载原文件。
- `GET /api/v1/export` 返回 ZIP，包含 `manifest.json`、`README.md`、
  `items.jsonl`、`sources.jsonl`、`revisions.jsonl`、`collections.jsonl`、
  `blobs.jsonl`、`blobs/<blobId>` 与 `checksums.sha256`。
- 导出包含 `library` 与 `archive`，排除 `workspace` 与已删除条目，上限
  25MB。超出返回 `413 export_too_large`，请单条导出。
- 缺失的 R2 对象会被跳过并记录在 `manifest.json.missingBlobs`。
- 两个导出端点对 Bearer token 都要求 `export:create`。

## 错误

所有错误使用同一形状：

```json
{
  "error": {
    "code": "validation_error",
    "message": "Invalid request."
  }
}
```

## 客户端生成

`src/server/api/routes.ts` 与 `schemas.ts` 是契约来源。

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # 生成物漂移时失败
```

前端变更使用生成的 React Query hooks，例如 `useCaptureNote`、
`useUpdateItemContent` 与 `useUploadFile`。SSR loader 继续调用
server functions；两者共享 `src/server/services/*` 中的业务逻辑。文件下载直接
使用 `src/lib/download.ts`，因为需要读取 `Content-Disposition` 并处理 413，
而不是 JSON envelope。
