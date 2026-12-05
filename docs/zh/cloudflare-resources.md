---
title: Cloudflare 资源
description: Worker、D1、R2、KV 的统一命名、binding 和创建命令。
section: setup
order: 15
---

# Cloudflare 资源

Looma 在 Cloudflare 账户里只创建下面这几类资源。名称统一按本页执行；以前会在
Dashboard 里看到 `AGENT_KV` 和 `looma-*` 混在一起，现在不再保留这个差异。

## 命名

| 资源 | Cloudflare 名称 | Worker binding | 配置字段 | 创建方式 |
| --- | --- | --- | --- | --- |
| Worker | `looma` | — | `name` | `pnpm deploy` |
| D1 | `looma-db` | `LOOMA_DB` | `database_id` | `wrangler d1 create looma-db` |
| R2 | `looma-blobs` | `LOOMA_BLOBS` | `bucket_name` | `wrangler r2 bucket create looma-blobs` |
| KV | `looma-kv` | `LOOMA_KV` | `id` | `wrangler kv namespace create looma-kv` |
| OAuth client | `Looma` | — | `CLOUDFLARE_OAUTH_CLIENT_ID` | Cloudflare Dashboard |

规则：

- Worker 使用产品 slug `looma`；附属资源使用 `looma-<role>`，全部小写 kebab-case。
- Binding 使用 `LOOMA_*` 大写蛇形。Binding 不是资源名，但必须和资源名保持可读的对应关系。
- 当前只有一个部署环境，因此不加 `-prod` / `-dev`；将来拆分环境时使用
  `looma-<env>` / `looma-<env>-<role>`。
- OAuth client 的显示名保留 `Looma`（会出现在用户 consent 页面），这是唯一有意保留
  Title Case 的例外。
- 资源身份以 ID / 名称为准：D1 `database_id`、KV `id`、R2 `bucket_name`。改名或改
  binding 不更换 ID。
- 如果以后需要多个 KV，使用 `looma-<purpose>-kv`；当前只有一个泛用 KV，所以是
  `looma-kv`。

### 为什么 KV 叫 `looma-kv`

这个 KV 存 `agent:<id>` 的 token 元数据、secret hash、加密的浏览器会话快照，以及
MCP OAuth 记录（`oauth:client:<id>`、`oauth:code:<hash>`、`oauth:grant:<id>`、
`oauth:refresh:<hash>` 和限流计数）。`agent` 和 `oauth` 是用途，不是资源类型，key
前缀已经表达；`looma-kv` 与 `looma-db` / `looma-blobs` 对称，以后在这个 KV 里放
别的 key 也不需要改名。

MCP OAuth 需要这个 binding。没有它时 OAuth endpoint 返回
`503 temporarily_unavailable`；Agent token 路径不受影响。

代码里的 `KvAgentTokenStore`、`agent:` key 前缀和 `looma_agent_` token 前缀保持
不变；它们表达用途，不是 Cloudflare 资源名。

## 登录后的自动初始化

Cloudflare 登录后，`/setup/cloudflare` 是一个就绪门禁，按顺序检查：

1. OAuth token 与账号访问；
2. D1 数据库 `looma-db`（或 `D1_DATABASE_ID` pin 的数据库）；
3. `migrations/0001_data.sql` 定义的 Looma schema；
4. R2 存储桶 `looma-blobs`（或 `R2_BUCKET_NAME`）；
5. 默认 `vault_default` 行。

所有检查都是只读的。缺失项会变成进度卡片上的待处理动作；只有用户勾选页面内的
授权确认后，Looma 才会用上面固定的名称调用 Cloudflare API 创建/初始化资源。
它不会删除任何资源，并在每一步后重新检查；全部 blocking 步骤就绪后才进入工作区。

`D1_DATABASE_ID` 是 pin：设置后 Looma 只校验该数据库，绝不会另建一个；如果 pin 的
数据库不存在，setup 页会报配置错误。`R2_BUCKET_NAME` 决定 bucket 名称，
`CLOUDFLARE_ACCOUNT_ID` 必须与所选账号一致。

解析出的 ID 存在加密的 `looma_cf` cookie 中，env 值仍然优先。KV namespace 不走
这条路径（OAuth client 没有申请 KV scope），仍是部署时 binding，setup 页只把它作为
可选检查展示。

## 创建

```bash
pnpm exec wrangler d1 create looma-db
pnpm exec wrangler r2 bucket create looma-blobs
pnpm exec wrangler kv namespace create looma-kv
```

把返回的 D1 `database_id` 和 KV `id` 写进 `wrangler.jsonc`，把
`CLOUDFLARE_ACCOUNT_ID`、`D1_DATABASE_ID`、`R2_BUCKET_NAME` 写进 `.env.local`。
R2 bucket 名固定为 `looma-blobs`。

然后应用 D1 migration：

```bash
pnpm db:migrate:remote
```

## 已部署环境：把 KV 改成 `looma-kv`

旧版本文档创建的 KV 标题是 `AGENT_KV`。改名只修改标题，不修改 namespace id，
因此 KV 里的 agent token 不会失效：

```bash
pnpm exec wrangler kv namespace list
pnpm exec wrangler kv namespace rename \
  --namespace-id <wrangler.jsonc 中 kv_namespaces[0].id> \
  --new-name looma-kv
```

然后把 `wrangler.jsonc` 的 binding 从 `AGENT_KV` 改为 `LOOMA_KV`，重新部署一次。
改名和部署的先后顺序可以互换；两者都完成后 Dashboard 和 Worker 配置才一致。

如果 `wrangler kv namespace rename` 因认证失败而不可用，可以在 Dashboard 的
Workers KV 页面选中对应 namespace 直接改标题，效果相同。

## 不要直接改 ID

如果 Dashboard 里的 D1 / R2 名称和上表不一致，不要只改 `wrangler.jsonc` 里的
名称或 ID：

- R2 bucket 不能原地改名，需要新建 bucket 并复制对象。
- D1 没有 rename 命令，需要新建数据库、导出/导入数据或重放 migration。
- 在没有迁移数据前改 `database_id` / KV `id` 会让 Worker 指向错误资源。

这种情况下先暂停并单独处理迁移。

## 验证

```bash
pnpm exec wrangler d1 list
pnpm exec wrangler r2 bucket list
pnpm exec wrangler kv namespace list
```

确认 `wrangler.jsonc` 里的 `database_id` / KV `id` 和账号里的资源一致，然后：

```bash
pnpm deploy
```

部署后打开 Settings → Agent access，创建并列出 token；如果改名前已经有 token，
再用旧 token 访问一次 `/mcp` 或 `/api/v1`，确认 namespace id 没变、token 仍然有效。
