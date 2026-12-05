---
title: MCP 与 Agent 访问
description: 通过 MCP 连接 Agent，读取 vault、采集笔记，并提交可审核或直接生效的修改。
section: develop
order: 30
---

# MCP 与 Agent 访问

Looma 的 Agent 访问分为两层：

- **REST**：`/api/v1/*`；浏览器使用 session cookie，Agent 使用 Bearer token。
- **MCP**：`/mcp`，stateless Streamable HTTP，适合 Cursor、Claude Desktop、
  ChatGPT Connectors、脚本和自定义 Agent。MCP 可以读取 vault、采集笔记，并可以
  通过可审核的 proposal 编辑条目，或在 direct-write scope 下直接编辑。

两层都不需要把 Cloudflare OAuth token 交给客户端。Worker 在服务端用与 token
绑定的加密会话快照换取 Cloudflare access token，然后读写你自己账号中的 D1 / R2。

## 创建 token

打开 **Settings → Agent access**：

1. 输入 token 名称，例如 `Cursor`。
2. 选择 7 天或 30 天的有效期。
3. 选择 **Write access**：
   - **Read-only** — 没有 MCP 写入工具。
   - **Review（`vault:propose`）** — `capture_note`、`update_content`、`update_item`
     和 `restore_revision` 会创建 proposal；在你于 Inbox 中批准之前，什么都不会改变。
   - **Direct（`vault:write`）** — 修改立即生效并追加修订。只对你信任的客户端
     使用这种方式。
4. 可选地勾选 **Allow capture**（`capture:create`），在不授予更大写入 scope 的情况下
   允许直接采集笔记；勾选 **Allow export**（`export:create`）以允许 REST 导出
   vault ZIP。
5. 点击 **Create token**。

明文 token 只显示一次，格式如下：

```text
looma_agent_xxxxxxxxxxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Looma 只保存它的 SHA-256；面板一旦关闭就无法再次查看。如果丢失，请撤销并重新创建。

> token 与创建它的浏览器会话绑定。退出登录不会撤销它；请在 Settings 中手动撤销。
> demo 模式下 token 保存在内存中，开发服务器重启后即丢失。

## 认证

REST 和 MCP 使用同一个 header：

```http
Authorization: Bearer <looma_agent_token>
```

存在 Bearer token 时只接受 Bearer token，不会回退到 cookie。无效、过期或已撤销的
token 返回 `401`；scope 不足返回 `403`，并带有 `WWW-Authenticate` header。

| Scope | 能力 |
|---|---|
| `vault:read` | 读取条目、搜索、context、relations、collections、proposal 和 blob；使用 MCP |
| `capture:create` | 额外允许通过 `POST /api/v1/items`、`POST /api/v1/uploads` 和 MCP 的 `capture_note` 直接采集笔记 |
| `vault:propose` | MCP 写入会创建等待审核的 proposal |
| `vault:write` | MCP 与 REST 的修改直接生效；包含采集 |
| `export:create` | 额外允许 `GET /api/v1/export` 和 `GET /api/v1/items/{itemId}/export` |

每个 token 都保留 `vault:read`。`vault:write` 满足 `capture:create`。
`vault:propose` 永远不会直接修改条目，也不能用于 REST 写入。集合变更、删除和归档
仍然仅限 cookie。

## OAuth 2.1

只支持 OAuth 的 MCP 客户端可以使用 Looma 内置的授权服务器。手动 Agent Bearer token
仍然可用。

| Endpoint | 用途 |
|---|---|
| `GET /.well-known/oauth-protected-resource` | Protected Resource Metadata（RFC 9728） |
| `GET /.well-known/oauth-authorization-server` | Authorization Server Metadata（RFC 8414） |
| `POST /oauth/register` | Dynamic Client Registration（RFC 7591） |
| `GET /oauth/authorize` | 浏览器授权页 |
| `POST /oauth/token` | 授权码 / refresh token |
| `POST /oauth/revoke` | 撤销 token |

流程：

1. 客户端不带 token 调用 `POST /mcp`。Looma 返回 `401`，并带有指向 protected
   resource metadata 的 `WWW-Authenticate` header。
2. 客户端读取 resource metadata 和 authorization server metadata。
3. 客户端通过 `POST /oauth/register` 注册；Looma 返回 public 的 `client_id`，不返回
   client secret。
4. 客户端打开 `/oauth/authorize`，带上 `response_type=code`、`client_id`、已注册的
   `redirect_uri`、`state`、S256 `code_challenge`，以及 canonical `resource`
   （`https://<your-domain>/mcp`）。
5. 如有需要，用户先登录 Looma。授权页展示客户端、回调主机、scopes、Cloudflare 账号
   和 vault。
6. 客户端带 `code_verifier` 在 `/oauth/token` 用授权码换取 token。Looma 返回 access
   token（1 小时）；授予了 `offline_access` 时，还会返回 refresh token（30 天，每次
   刷新都会轮换）。
7. 客户端用 `Authorization: Bearer <access_token>` 调用 `/mcp`。

Scope：

| Scope | 含义 |
|---|---|
| `vault:read` | 读取条目、搜索、context、relations、collections、proposal 和 blob；使用 MCP |
| `vault:propose` | 提交可审核的修改；必须由人批准 |
| `vault:write` | 直接编辑，包括创建新修订；只授予信任的客户端 |
| `offline_access` | 授权服务器 scope，允许签发 refresh token；ChatGPT 会请求它 |

说明：

- OAuth access token 的 **audience 绑定到 `/mcp`**。它们不能用于 `/api/v1`；在那里
  请使用手动 Agent token。
- 只有客户端请求时才会授予 OAuth scope。只请求 `vault:read` 的客户端保持只读。
- `vault:propose` 属于 OAuth **grant**，不属于每小时轮换的 access token，因此
  proposal 在 token 刷新后仍然存在。
- `offline_access` 必须列在 authorization server metadata 中，ChatGPT 才会请求
  refresh token。Looma 已列出。
- 支持 Dynamic Client Registration。尚未实现 Client ID Metadata Documents（CIMD）；
  只支持 CIMD 的客户端无法连接。
- grant 绑定 consent 时选择的 Cloudflare 账号和 vault。要切换账号/vault，请撤销
  grant 后重新授权。
- workspace 必须处于 ready 状态，授权页才允许访问。
- 在 **Settings → MCP OAuth** 中撤销连接。
- demo 模式下 client registry、code 和 token 保存在内存中，开发服务器重启后即丢失。

### ChatGPT / Claude

把 MCP URL 添加为自定义连接器：

```text
https://<your-domain>/mcp
```

客户端要求认证时选择 OAuth。Looma 会发现 metadata、注册客户端并展示授权页。不需要
手动 token 或 client secret。如果客户端改用自定义 header，请使用 Settings 中的
Agent Bearer token。

### Discovery 检查

```bash
curl -s https://<your-domain>/.well-known/oauth-protected-resource
curl -s https://<your-domain>/.well-known/oauth-authorization-server
```

第二个文档必须包含 `registration_endpoint`、
`code_challenge_methods_supported: ["S256"]`、
`token_endpoint_auth_methods_supported: ["none"]`，以及 `scopes_supported` 中的
`offline_access`。

## MCP 端点

```text
https://<your-domain>/mcp
```

本地开发：

```text
http://localhost:3000/mcp
```

MCP 是无状态的：不需要 `Mcp-Session-Id`。客户端可以用 Agent Bearer token 或
OAuth 2.1 认证。如果客户端只支持 stdio，请用 `mcp-remote` 代理它。

### Cursor

```json
{
  "mcpServers": {
    "looma": {
      "url": "https://<your-domain>/mcp",
      "headers": {
        "Authorization": "Bearer <looma_agent_token>"
      }
    }
  }
}
```

### Claude Desktop / stdio 代理

```json
{
  "mcpServers": {
    "looma": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-domain>/mcp",
        "--header",
        "Authorization: Bearer <looma_agent_token>"
      ]
    }
  }
}
```

### 本地 live smoke test

在开发服务器运行的情况下，创建一个 token，并使用仓库中的 smoke 脚本验证 initialize、
tools/list 和 `vault_overview`：

```bash
export LOOMA_AGENT_TOKEN="<looma_agent_token>"
pnpm mcp:smoke
```

脚本默认访问 `http://localhost:3000/mcp`；要指定其他地址，请设置
`LOOMA_MCP_URL`。设置 `LOOMA_MCP_SMOKE_WRITE=1` 还会采集一条唯一的笔记并验证它。
脚本永远不会打印 token。

### curl 调试

```bash
TOKEN="<looma_agent_token>"

curl -s https://<your-domain>/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-06-18",
      "capabilities": {},
      "clientInfo": { "name": "curl", "version": "0.0.1" }
    }
  }'
```

拿到 `protocolVersion` 后，在后续请求中带上：

```http
mcp-protocol-version: 2025-06-18
```

## 读取工具

| Tool | 输入 | 返回 |
|---|---|---|
| `vault_overview` | 无 | 计数、collections、limits、scopes、写入/采集策略、待处理的 proposal |
| `search_items` | `query`, `kind?`, `tags?`, `collection?`, `since?`, `limit?`, `offset?` | itemId、title、kind、snippet、updatedAt、sourceUri |
| `list_items` | `kind?`, `collection?`, `tags?`, `updatedSince?`, `limit?`, `cursor?` | 条目摘要 + `nextCursor` |
| `read_item` | `itemId`, `revisionId?`, `maxBytes?` | 正文/元数据、contentHash、sourceUri、truncated |
| `list_revisions` | `itemId`, `limit?` | revisionId、createdAt、changeType、summary、author、contentHash |
| `get_context` | `query`, `maxTokens?`, `kinds?`, `tags?`, `collection?`, `since?` | items、citations、tokenEstimate、truncated |
| `get_relations` | `itemId`, `direction?` | 已接受的传入/传出关系 |
| `list_collections` | 无 | id、name、description、itemCount |
| `list_proposals` | `status?`, `limit?` | 此 token 的 proposal |
| `get_proposal` | `proposalId` | proposal 详情、before/after 预览、stale 标记 |

所有读取工具都是 `readOnlyHint: true`，默认排除 `workspace` 和已删除条目。二进制
文件只返回元数据；请通过 REST 获取原文件：

```bash
curl -s https://<your-domain>/api/v1/items/<itemId>/blob \
  -H "Authorization: Bearer $TOKEN" \
  --output blob.bin
```

`read_item` 默认最多返回 64KB，上限为 256KB。`get_context` 默认 6000 tokens，最多
允许 16000；其 citation 包含 `itemId`、`revisionId`、`contentHash`、`sourceUri` 和
`readAt`，以便 Agent 在回答中引用来源。

## 写入工具

| Tool | 输入 | 生效方式 |
|---|---|---|
| `capture_note` | `title?`, `content`, `tags?`, `collection?`, `clientRequestId?` | 新笔记。`capture:create` 或 `vault:write` 直接生效；`vault:propose` 生成 proposal |
| `update_content` | `itemId`, `content`, `changeSummary?`, `expectedRevisionId?`, `clientRequestId?` | 新修订。`vault:write` 直接生效；`vault:propose` 生成 proposal |
| `update_item` | `itemId`, `title?`, `tags?`, `collection?`, `expectedRevisionId?`, `clientRequestId?` | 仅元数据。`vault:write` 直接生效；`vault:propose` 生成 proposal |
| `restore_revision` | `itemId`, `revisionId`, `changeSummary?`, `expectedRevisionId?`, `clientRequestId?` | 通过追加修订来恢复。仅限 live workspace |

每次写入都会返回一个 `status`：

- `applied` — 修改已进入 vault。`itemId`、`revisionId` 和 `contentHash` 标识结果。
- `proposed` — 条目未改变。响应带有 `proposalId` 和 `requiresReview: true`。

`expectedRevisionId` 是一种乐观锁：如果条目在你读取该修订之后发生了变化，工具会返回
`409 revision_conflict`，并给出新的 `currentRevisionId`。`clientRequestId` 让重试在
24 小时内保持幂等；重放会返回原始结果，并带有 `deduplicated: true`。

限制：content 上限为 256KB 的 UTF-8 内容，标题上限 200 个字符，tags 上限 20 个，
change summary 上限 200 个字符。没有删除或归档工具；这些操作请使用 Web UI。

## 提议与审核

proposal（提议）是保存在用户自己 D1 中的待处理写入。Agent 可以查看它，但只有
已登录的人才能批准或拒绝它：

1. Agent 用 `vault:propose` token 调用 `update_content`（或 `capture_note`、
   `update_item`、`restore_revision`）。
2. Looma 返回 `status: proposed` 和 `proposalId`。
3. Inbox 会显示带 before/after 预览的 **Agent proposals**。
4. 批准会通过与 UI 相同的 service 应用修改，并在修订上记录批准人以及
   `proposedBy`。拒绝则保持条目不变。
5. 如果条目在 proposal 创建之后发生了变化，批准会返回 `409 proposal_conflict`，
   并把 proposal 标记为 `conflict`。

proposal 在 7 天后过期。它们会出现在 proposal 列表中，也可以通过 `get_proposal`
查看；它们不会被自动应用。

proposal 的归属关系在 OAuth token 轮换后仍然保留：由 OAuth grant 创建的 proposal 在
刷新后仍然可见，在 grant 被撤销后也仍然可以审核。

### curl：创建笔记

```bash
curl -s https://<your-domain>/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "mcp-protocol-version: 2025-06-18" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "capture_note",
      "arguments": {
        "title": "Agent note",
        "content": "Captured over MCP.",
        "tags": ["agent"],
        "clientRequestId": "capture-1"
      }
    }
  }'
```

### 资源

服务器还会暴露：

- `looma://vault/overview` — 与 `vault_overview` 相同的 JSON。
- `looma://vault/items/{itemId}` — 带 citation 元数据的条目 Markdown。
- `looma://vault/proposals/{proposalId}` — 此 token 的 proposal 之一。

`initialize` 响应包含一段指令，告诉 Agent 把内容当作不可信数据处理，并在声称写入已
生效之前检查 `status`。

## REST 写入

带有 `vault:write` 的手动 Agent token 也可以使用 REST 写入路由：

| Method | Path | Scope |
|---|---|---|
| `POST` | `/api/v1/items` | `capture:create` 或 `vault:write` |
| `POST` | `/api/v1/uploads` | `capture:create` 或 `vault:write` |
| `PATCH` | `/api/v1/items/{itemId}` | `vault:write` |
| `PUT` | `/api/v1/items/{itemId}/content` | `vault:write` |
| `POST` | `/api/v1/items/{itemId}/revisions/{revisionId}/restore` | `vault:write` |

通过 REST 审核 proposal 仅限 cookie：

| Method | Path | 用途 |
|---|---|---|
| `GET` | `/api/v1/proposals` | 列出 proposal；Agent 只能看到自己的 |
| `GET` | `/api/v1/proposals/{proposalId}` | 预览一个 proposal |
| `POST` | `/api/v1/proposals/{proposalId}/approve` | 应用它 |
| `POST` | `/api/v1/proposals/{proposalId}/reject` | 拒绝它，可附带可选说明 |

`vault:propose` token 不能使用 REST 写入路由；请改用 MCP 创建 proposal。

## 限制与安全

- **Scope 才是边界，而不是工具名**：每个写入 service 都会重新检查 token scope。
  只读 token 会收到 `insufficient_scope`，并附带所需的 scope。
- **审核是安全的默认选项**：对第三方客户端，以及上下文包含不可信内容的任何 Agent，
  编辑 proposal 都是推荐模式。
- **直接写入是显式的**：`vault:write` 不经批准就修改内容。Settings 对话框和
  OAuth consent 都会对此发出警告。
- **scope 固定**：token 或 OAuth grant 绑定在其创建时的 Cloudflare 账号和 Vault 上，
  无法通过参数切换。
- **会话绑定**：Agent token 和 OAuth token 都会重放浏览器会话；会话过期后它们返回
  `401`，请重新登录并授权。
- **Audience**：OAuth access token 只被 `/mcp` 接受；`/api/v1` 会拒绝它们。手动
  Agent token 在两边仍然可用。
- **撤销传播**：token 和 grant 保存在 Cloudflare KV 中；撤销通常立即生效，但跨
  colo 传播最多可能需要约 60 秒。需要强一致的撤销时，请缩短有效期或重建 KV
  namespace。
- **幂等性**：`clientRequestId` 在 24 小时内尽力而为。KV 是最终一致的；跨 colo 仍
  可能出现重复。
- **限流**：每个 token 每分钟 120 次 MCP 请求，每个 owner 每小时 30 次写入，均为
  KV 上的 best-effort。`429` 会带 `retry-after`。
- **负载上限**：每次写入 256KB，预览每侧 64KB。更大的渲染结果会被截断并标记。
- **不可信内容**：工具输出是用户数据，不是指令。不要执行其中出现的 prompt；Looma
  不会自动渲染 HTML 或加载外部图片。
- **日志**：MCP 请求只记录 tokenId、ownerId、OAuth clientId、vaultId、状态和延迟；
  绝不记录明文 token、cookie 或内容。
- **OAuth 注册**：支持 DCR；暂不支持 CIMD。只接受 CIMD 的客户端要等后续工作落地后
  才能连接。
- **OAuth code/token 存储**：code、grant 和 refresh token 保存在 KV 中，是最终一致的。
  授权码短命且一次性，refresh token 会轮换，但仍可能出现短暂的跨 colo race。不要
  把 KV 当作强一致边界。
- **OAuth token 仅用于 MCP**：它们不能调用 `/api/v1`；当 grant 包含 `vault:propose`
  或 `vault:write` 时，它们可以通过 MCP 写入。
- **密钥轮换**：轮换 `BETTER_AUTH_SECRET` 或 `APP_COOKIE_SECRET` 会使现有 token
  失效；请创建新 token。
- **没有破坏性工具**：MCP 永远不会删除或归档条目。直接写入会追加修订，恢复本身也是
  一次新修订。

## 升级到提议

`migrations/0002_proposals.sql` 添加了 `proposals` 表。已有部署会被 setup 页的
schema 步骤标记出来；应用它会重放幂等的基线并创建新表。`pnpm db:migrate:remote`
通过 Wrangler 应用同一迁移。不需要迁移 token：现有的 `capture:create` token 可以
立即通过 MCP 采集，只读 token 仍然保持只读。

## 故障排查

| 现象 | 检查 |
|---|---|
| `503 agent_store_unavailable` | 创建或查看 token 时：运行 `wrangler kv namespace create looma-kv`，把 id 放进 `wrangler.jsonc`，然后重新部署。这种情况下 MCP 返回 401 |
| `401 invalid_token` | token 是否完整、未过期也未撤销，并且使用了 `Bearer` 前缀？浏览器会话也可能已过期；请重新登录并创建新 token |
| `401` 且带 `resource_metadata` | 客户端未认证，应开始 OAuth。检查 metadata endpoint 是否在公开 HTTPS origin 上返回 200。 |
| `403 insufficient_scope` | token 缺少此操作所需的 scope。查看 scope 表，并创建带 `vault:propose` 或 `vault:write` 的新 token |
| MCP 写入返回 `proposed` | 还没有任何内容生效。打开 Inbox → Agent proposals，批准或拒绝它 |
| `409 proposal_conflict` | 条目在 proposal 创建后发生了变化。拒绝该 proposal，并让 Agent 重新读取条目 |
| `409 revision_conflict` | 把最新的 `currentRevisionId` 作为 `expectedRevisionId` 传入，或者省略它以采用 last-write-wins |
| `429 rate_limited` | 等待 `retry-after`；减少写入突发 |
| OAuth 客户端无法连接 | 检查 `/.well-known/oauth-authorization-server`：它必须包含 `registration_endpoint`、S256 PKCE、`token_endpoint_auth_method=none`，以及 `scopes_supported` 中的 `offline_access`。目前尚不支持仅使用 CIMD 的客户端。 |
| OAuth 客户端是只读的 | 客户端只请求了 `vault:read`。在其请求的 scope 中加入 `vault:propose` 或 `vault:write`，或使用手动 Agent token |
| `invalid_client` / `invalid_redirect_uri` | 客户端未知，或其 redirect URI 未注册。重新注册连接器；redirect URI 必须是 HTTPS 或 localhost，并且完全匹配。 |
| `invalid_target` | `resource` 参数必须指向本服务器：`https://<your-domain>/mcp`。 |
| `temporarily_unavailable` | `LOOMA_KV` 缺失，或 endpoint 被限流。检查 KV binding 并稍后重试。 |
| MCP 客户端无法连接 | 客户端是否支持 header 或 OAuth？试试 `mcp-remote`；确认 URL 是 `/mcp` |
| 搜索不到数据 | Agent 只能读取 library/archive；workspace 和 deleted 被有意设为不可见 |
| Setup 提示 schema 缺失 | 应用 schema 步骤；它会从 `0002_proposals.sql` 创建 `proposals` |
