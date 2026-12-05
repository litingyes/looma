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

- 请求携带 Bearer token 时只接受 Bearer token，
  不会回退到 cookie。
- 无效、过期或已撤销的 token 返回 `401`；权限范围不足返回
  `403`。
- **Write access** 用于选择 `vault:propose`（可评审的修改）、`vault:write`
  （直接修改），或两者都不选。**Allow capture** 会追加 `capture:create`，
  **Allow export** 会追加 `export:create`。每个 token 仍然携带 `vault:read`。
- token 管理只在 Settings UI 中提供，不通过 REST 暴露。

## 权限范围

| 请求 | Cookie | `vault:read` | `capture:create` | `vault:propose` | `vault:write` | `export:create` |
|---|---|---|---|---|---|---|
| `GET /api/v1/health` | 公开 | 公开 | 公开 | 公开 | 公开 | 公开 |
| `GET /api/v1/items`、`/items/{itemId}`、`/items/{itemId}/blob`、`/items/{itemId}/relations` | 是 | 是 | 是 | 是 | 是 | 是 |
| `GET /api/v1/search`、`/context`、`/inbox`、`/stats`、`/collections` | 是 | 是 | 是 | 是 | 是 | 是 |
| `GET /api/v1/proposals`、`/proposals/{proposalId}` | 是 | 自己的 | 自己的 | 自己的 | 自己的 | 自己的 |
| `POST /api/v1/items`、`/api/v1/uploads` | 是 | 否 | 是 | 否 | 是 | 否 |
| `PATCH/PUT /api/v1/items/**`；修订恢复 | 是 | 否 | 否 | 否 | 是 | 否 |
| `POST /api/v1/proposals/{proposalId}/approve`、`/reject` | 是 | 否 | 否 | 否 | 否 | 否 |
| `POST/PATCH/DELETE /api/v1/collections/**` | 是 | 否 | 否 | 否 | 否 | 否 |
| `GET /api/v1/export`、`GET /api/v1/items/{itemId}/export` | 是 | 否 | 否 | 否 | 否 | 是 |

`401` 会带 `WWW-Authenticate: Bearer realm="looma"`；权限范围不足的 `403` 会带
`Bearer error="insufficient_scope", scope="..."`。

MCP OAuth 端点位于 `/oauth/*` 和 `/.well-known/*`。它们**不属于** `/api/v1` 契约，
也不会出现在 `openapi.json` 中；详见 [MCP 与 Agent 访问](/zh/docs/mcp)。OAuth
access token 的 audience 绑定到 `/mcp`，不能用于 `/api/v1`。

## 端点

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/health` | 公开健康检查 |
| GET | `/api/v1/items` | 列出活跃条目；可选 `collectionId` |
| GET | `/api/v1/items/{itemId}` | 条目详情 + 修订 + 关系 |
| GET | `/api/v1/items/{itemId}/relations` | 已接受的传入/传出关系 |
| GET | `/api/v1/search?q=` | 搜索标题、正文和标签 |
| GET | `/api/v1/context?q=&maxTokens=` | 上下文包（带引用） |
| GET | `/api/v1/inbox` | 处理任务 + 最近条目 |
| GET | `/api/v1/stats` | 数据空间计数 |
| GET | `/api/v1/collections` | 集合及活跃条目计数 |
| POST | `/api/v1/collections` | 新建集合 |
| PATCH | `/api/v1/collections/{collectionId}` | 重命名集合或修改描述 |
| DELETE | `/api/v1/collections/{collectionId}` | 删除集合；条目保留 |
| GET | `/api/v1/proposals?status=&limit=` | Agent 提案；Agent 只能看到自己的 |
| GET | `/api/v1/proposals/{proposalId}` | 提案详情，含前后对比预览 |
| POST | `/api/v1/proposals/{proposalId}/approve` | 应用提案（仅 cookie） |
| POST | `/api/v1/proposals/{proposalId}/reject` | 拒绝提案（仅 cookie） |
| POST | `/api/v1/items` | 新建 Markdown 笔记 |
| PATCH | `/api/v1/items/{itemId}` | 修改标题 / 标签 / 集合 |
| PUT | `/api/v1/items/{itemId}/content` | 追加修订 |
| POST | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | 恢复修订 |
| POST | `/api/v1/uploads` | 上传文件到 R2 并创建条目 |
| GET | `/api/v1/items/{itemId}/blob` | 下载当前二进制修订 |
| GET | `/api/v1/items/{itemId}/export` | 将单个文本条目导出为 Markdown |
| GET | `/api/v1/export` | 将数据空间导出为 ZIP 归档 |

## 集合

集合是条目的视图。本版本一个条目最多属于一个集合；删除集合只移除成员关系，
永远不会删除条目。`GET /api/v1/collections` 返回活跃条目的 `itemCount`
（对 Agent token 限定为 library/archive），`GET /api/v1/items?collectionId=<id>`
用于过滤列表。

`PATCH /api/v1/items/{itemId}` 仍然接受集合**名称**；服务端会解析它，
并在需要时创建集合。集合的创建、修改和删除只允许 cookie 会话；Agent 可以用
`vault:read` 读取集合。

## 写入与提案

直接写入使用 `vault:write`：`PATCH /items/{itemId}`、
`PUT /items/{itemId}/content` 和修订恢复。`capture:create` 与 `vault:write`
都允许 `POST /items` 和 `/uploads`。

`vault:propose` 是 MCP 优先的 scope。带有 propose 权限的 token 可以调用
MCP 写入工具创建提案，但 REST 写入路由返回 `403`。提案在 Inbox 中评审，也可以通过上面
四个 `/api/v1/proposals` 路由处理；批准提案会以已登录用户的身份追加修订，
并把 Agent token 记录在修订元数据中。提案 7 天后过期，基线修订已过期时返回
`409 proposal_conflict`。

`vault:write` 包含采集。`vault:propose` 不会直接修改条目。
删除、归档和集合变更仍然只允许 cookie 会话。

## 导出

- `GET /api/v1/items/{itemId}/export` 返回带 YAML 兼容 front matter 的
  Markdown。二进制条目返回 `409 item_not_text`；请改用 blob 端点下载原文件。
- `GET /api/v1/export` 返回 ZIP，包含 `manifest.json`、`README.md`、
  `items.jsonl`、`sources.jsonl`、`revisions.jsonl`、`collections.jsonl`、
  `blobs.jsonl`、`blobs/<blobId>` 和 `checksums.sha256`。
- 导出包含 `library` 和 `archive`，排除 `workspace` 和已删除条目，上限为
  25MB。更大的数据空间返回 `413 export_too_large`；请改为单条导出。
- 缺失的 R2 对象会被跳过，并记录在 `manifest.json.missingBlobs` 中。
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

`src/server/api/routes.ts` 和 `schemas.ts` 是契约的来源。

```bash
pnpm api:spec      # openapi.json
pnpm api:generate  # src/lib/api/generated
pnpm api:check     # 生成物出现漂移时失败
```

前端的变更操作使用生成的 React Query hooks，例如 `useCaptureNote`、
`useUpdateItemContent` 和 `useUploadFile`。SSR loader 继续调用
server function；两者共享 `src/server/services/*` 中的业务逻辑。文件下载直接
使用 `src/lib/download.ts`，因为需要处理 `Content-Disposition` 和 413，
而不是 JSON envelope。
