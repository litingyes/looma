import type { InboxJob, ItemDetail, ItemKind, ItemSummary, SourceRef } from "./types";

const now = Date.now();
const hours = (n: number) => n * 60 * 60 * 1000;

const source = (type: SourceRef["type"], label: string, uri?: string): SourceRef => ({
  type,
  label,
  uri,
});

const make = (
  id: string,
  title: string,
  kind: ItemKind,
  excerpt: string,
  content: string,
  tags: string[],
  collection: string,
  ageHours: number,
  src: SourceRef,
): ItemDetail => ({
  id,
  title,
  kind,
  zone: "library",
  status: "active",
  processingState: "ready",
  source: src,
  collection,
  tags,
  excerpt,
  content,
  createdAt: now - hours(ageHours + 4),
  updatedAt: now - hours(ageHours),
  revisions: [
    {
      id: `${id}_rev_2`,
      createdAt: now - hours(ageHours),
      changeType: "update",
      summary: "补充结构与来源",
      author: "你",
      format: "text/markdown",
    },
    {
      id: `${id}_rev_1`,
      createdAt: now - hours(ageHours + 4),
      changeType: "create",
      summary: "首次采集",
      author: "你",
      format: "text/markdown",
    },
  ],
  relations: [],
});

export const demoItems: ItemDetail[] = [
  make(
    "itm_01",
    "个人数据中枢的产品边界",
    "note",
    "它不是另一个 Notion，而是可迁移、可授权、Agent 可读的数据基础设施。",
    `# 个人数据中枢的产品边界

## 一句话

一个部署在用户自己的 Cloudflare 账号中的个人数据中心，用来统一收集、存储、搜索和授权使用个人数据。

## 不做什么

- 不做通用笔记应用
- 不做个人 CRM
- 不做 AI 聊天入口
- 不先做数据交易市场

## 核心闭环

上传 → 保存 → 搜索 → 导出 → Agent 读取。

原始数据永远保留，AI 生成物只是派生数据。`,
    ["产品", "PDH", "边界"],
    "Research",
    1.2,
    source("manual", "Quick Capture"),
  ),
  make(
    "itm_02",
    "Cloudflare D1 FTS5 与中文检索",
    "note",
    "trigram 处理 3 字以上；1–2 字中文用 LIKE 回退，不能只测英文。",
    `# D1 FTS5 与中文检索

D1 支持 FTS5。个人规模下不需要向量库。

## 方案

- 3 字以上：trigram tokenizer
- 1–2 字：LIKE 回退
- 索引是可重建的派生数据
- 不要让 FTS 成为唯一存储

## 注意

中文分词是坑。先测「数据」「笔记」，再测「Cloudflare」。`,
    ["Cloudflare", "D1", "FTS5", "中文"],
    "Engineering",
    2.4,
    source("manual", "Quick Capture"),
  ),
  make(
    "itm_03",
    "Your data. Your infrastructure. Your AI.",
    "webpage",
    "A personal data hub deployed in your own Cloudflare account.",
    `# Personal Data Hub

Your data. Your infrastructure. Your AI.

A self-hosted personal data hub that unifies files, web pages, notes, and agent context.

## Why

Your data should outlive every SaaS product you use.`,
    ["product", "cloudflare", "agents"],
    "Research",
    5,
    source("browser_capture", "Cloudflare Blog", "https://blog.cloudflare.com/"),
  ),
  make(
    "itm_04",
    "Looma v1 架构草稿",
    "document",
    "Better Auth stateless + Cloudflare OAuth + D1/R2 REST data plane.",
    `# Looma v1

- Better Auth stateless: session_data / account_data cookies
- Cloudflare OAuth: authorization code + refresh token
- Data: D1 query API + R2 object API
- No auth database

## 待验证

1. account_data cookie size
2. getAccessToken refresh + Set-Cookie forwarding
3. R2 object REST 延迟`,
    ["architecture", "v1", "auth"],
    "Engineering",
    7,
    source("file_upload", "looma-architecture.md"),
  ),
  make(
    "itm_05",
    "Agent 读取个人数据的五个工具",
    "note",
    "vault_overview、search_items、read_item、get_context、get_relations。",
    `# MCP read tools

MCP 不应该拥有自己的业务逻辑，只是 Domain API 的适配器。

## Tools

- vault_overview
- search_items
- read_item
- get_context
- get_relations

默认只读。写入必须走 Proposal / 审批。`,
    ["Agent", "MCP", "API"],
    "Research",
    12,
    source("manual", "Quick Capture"),
  ),
  make(
    "itm_06",
    "2026 年个人数据基础设施观察",
    "webpage",
    "Self-hosting, portability and agent-native data access are converging.",
    `# 2026 observations

The personal data stack is moving toward:

1. User-owned storage
2. Agent-readable APIs
3. Portable export formats
4. Least-privilege OAuth

The Web UI is becoming a control surface, not the main entry point.`,
    ["market", "agents", "self-hosting"],
    "Research",
    26,
    source("browser_capture", "Example Research", "https://example.com/personal-data"),
  ),
  make(
    "itm_07",
    "数据集字段说明",
    "dataset",
    "CSV · 1,248 rows · 8 columns",
    `id,title,kind,source,updated_at\nitm_01,个人数据中枢,note,manual,2026-12-02\nitm_02,D1 FTS5,note,manual,2026-12-02`,
    ["dataset", "csv"],
    "Engineering",
    31,
    source("file_upload", "sample-dataset.csv"),
  ),
  make(
    "itm_08",
    "阅读清单封面",
    "image",
    "图片 · 1.2 MB · 无 OCR",
    "",
    ["image", "reading"],
    "Personal",
    40,
    source("file_upload", "reading-list.png"),
  ),
];

export const demoInbox: InboxJob[] = [
  {
    id: "job_01",
    itemId: "itm_03",
    title: "Your data. Your infrastructure. Your AI.",
    status: "processing",
    message: "正在提取网页正文与快照",
    createdAt: now - hours(0.2),
  },
  {
    id: "job_02",
    itemId: "itm_07",
    title: "数据集字段说明",
    status: "failed",
    message: "CSV 编码检测失败：expected UTF-8，got GB18030",
    createdAt: now - hours(1.5),
  },
];

export function demoSummary(item: ItemDetail): ItemSummary {
  const { content: _content, revisions: _revisions, relations: _relations, ...summary } = item;
  return summary;
}
