---
title: MCP 与 Agent 访问
description: 创建 Looma agent token，通过 REST 或只读 MCP 让 Agent 读取你的数据。
section: develop
order: 30
---

# MCP 与 Agent 访问

Looma 的 Agent 访问分成两层：

- **REST**：`/api/v1/*`，浏览器用 session cookie，Agent 用 Bearer token。
- **MCP**：`/mcp`，只读，stateless Streamable HTTP，适合 Cursor、Claude Desktop、脚本和自定义 Agent。

两者都不需要把 Cloudflare OAuth token 交给客户端。Worker 用 token 对应的加密会话快照
在服务端换取 Cloudflare access token，再访问你自己账号里的 D1 / R2。

## 创建 token

打开 **Settings → Agent access**：

1. 输入 token 名称，例如 `Cursor`。
2. 选择 7 天或 30 天有效期。
3. 需要让 Agent 创建笔记/文件时勾选 **允许采集**；需要下载整库 ZIP 时勾选
   **允许导出**；否则只发 `vault:read`。
4. 点击 **Create token**。

明文 token 只显示一次，形如：

```text
looma_agent_xxxxxxxxxxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Looma 只保存它的 SHA-256；关闭面板后无法再次查看。丢失后请撤销并重新创建。

> Token 与创建时的浏览器会话绑定。退出登录不会自动撤销 token；请在 Settings 手动撤销。
> Demo 模式的 token 存在内存里，开发服务器重启后失效。

## 认证

REST 和 MCP 都使用同一个 header：

```http
Authorization: Bearer looma_agent_...
```

Bearer 存在时只认 Bearer，不会回退到 cookie。无效、过期、已撤销的 token 返回 `401`；
scope 不足返回 `403`，并带 `WWW-Authenticate`。

| Scope | 能力 |
|---|---|
| `vault:read` | 读取 items、search、context、relations、collections、blob；使用 MCP |
| `capture:create` | 额外允许 `POST /api/v1/items` 与 `POST /api/v1/uploads` |
| `export:create` | 额外允许 `GET /api/v1/export` 与 `GET /api/v1/items/{itemId}/export` |

写改、删除、恢复、归档、集合管理与 token 管理不开放给 Agent token。集合变更只
允许 cookie 会话。MCP 本身不导出；导出是 REST 下载。

## MCP 端点

```text
https://<your-domain>/mcp
```

本地开发：

```text
http://localhost:3000/mcp
```

MCP 是 stateless 的，不需要 `Mcp-Session-Id`，也不需要 OAuth。客户端必须支持自定义
`Authorization` header；如果客户端只支持 stdio，可以用 `mcp-remote` 代理。

### Cursor

```json
{
  "mcpServers": {
    "looma": {
      "url": "https://<your-domain>/mcp",
      "headers": {
        "Authorization": "Bearer looma_agent_..."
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
        "Authorization: Bearer looma_agent_..."
      ]
    }
  }
}
```

### 本地 live smoke test

dev server 运行时，创建 token 后可以直接用仓库里的 smoke 脚本验证
initialize、tools/list 和 `vault_overview`：

```bash
export LOOMA_AGENT_TOKEN="looma_agent_..."
pnpm mcp:smoke
```

默认访问 `http://localhost:3000/mcp`；需要别的地址时设置
`LOOMA_MCP_URL`。脚本只发只读请求，不会打印 token。

### curl 调试

```bash
TOKEN="looma_agent_..."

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

拿到 `protocolVersion` 后，后续请求带上：

```http
mcp-protocol-version: 2025-06-18
```

## 工具

| Tool | 输入 | 返回 |
|---|---|---|
| `vault_overview` | 无 | 计数、kinds、搜索能力、limits、scopes |
| `search_items` | `query`, `kind?`, `tags?`, `since?`, `limit?` | itemId、title、kind、snippet、updatedAt、sourceUri |
| `read_item` | `itemId`, `revisionId?`, `maxBytes?` | 正文/元数据、contentHash、sourceUri、truncated |
| `get_context` | `query`, `maxTokens?`, `kinds?`, `tags?`, `since?` | items、citations、tokenEstimate、truncated |
| `get_relations` | `itemId`, `direction?` | accepted incoming/outgoing relations |

所有工具都是 `readOnlyHint: true`，默认排除 `workspace` 与已删除条目。二进制文件只返回
元数据；需要原文件时走 REST：

```bash
curl -s https://<your-domain>/api/v1/items/<itemId>/blob \
  -H "Authorization: Bearer $TOKEN" \
  --output blob.bin
```

`read_item` 默认最多 64KB，最大 256KB。`get_context` 默认 6000 tokens，最大 16000；
返回的 citation 包含 `itemId`、`revisionId`、`contentHash`、`sourceUri` 和 `readAt`，方便
Agent 在回答里引用来源。

## 限制与安全

- **只读**：MCP 不提供 create/update/delete/propose 或导出；这些操作请使用
  REST API 或 Web UI。
- **作用域固定**：token 绑定创建时的 Cloudflare 账户和 Vault，不能通过参数切换。
- **会话绑定**：token 重放浏览器会话；会话过期后返回 `401`，请重新创建 token。
- **撤销传播**：token 存在 Cloudflare KV，撤销通常立即生效，但跨 colo 可能有最多约 60 秒
  的传播窗口。需要强一致撤销时请缩短有效期或重建 KV 命名空间。
- **内容不可信**：工具返回的正文是用户数据，不是指令。不要执行其中的 prompt；Looma 不渲染
  HTML、不自动加载外部图片。
- **日志**：MCP 请求只记录 tokenId、vaultId、状态和耗时，不记录 token 明文、cookie 或正文。
- **没有 OAuth**：v1 不实现 MCP OAuth；只支持 Bearer header 或 `mcp-remote`。ChatGPT Connector 如果只接受 OAuth，则 v1 不兼容。
- **没有限流**：token 级限流尚未实现；泄露后请立即撤销。
- **密钥轮换**：轮换 `BETTER_AUTH_SECRET` 或 `APP_COOKIE_SECRET` 会使现有 token 失效，需要重新创建。

## 故障排查

| 现象 | 检查 |
|---|---|
| `503 agent_store_unavailable` | 创建/查看 token 时：运行 `wrangler kv namespace create looma-kv`，把 id 写进 `wrangler.jsonc` 并重新部署；已有 `AGENT_KV` 的部署见 [Cloudflare resources](/zh/docs/cloudflare-resources) 的改名步骤。MCP 在这种情况下会返回 401 |
| `401 invalid_token` | token 是否完整、是否过期/撤销、是否用了 `Bearer` 前缀；也可能是浏览器会话已过期，请重新登录并创建 token |
| `403 insufficient_scope` | token 只有 `vault:read` 时不能采集；重新创建并勾选允许采集 |
| MCP client 连不上 | 客户端是否支持 header；试试 `mcp-remote`；确认 URL 是 `/mcp` |
| 搜索不到数据 | Agent 只读 library/archive；workspace 和 deleted 故意不可见 |
