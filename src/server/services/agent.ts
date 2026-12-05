import { demoSummary } from "@/lib/demo-data";
import type {
  ContextCitation,
  ContextItem,
  ContextPackage,
  ItemDetail,
  ItemKind,
  ItemRelation,
  ItemSummary,
  Zone,
} from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore } from "../demo/store";
import { ApiError } from "../errors";
import {
  getLiveItem,
  getLiveRelations,
  getLiveRevisionContent,
  searchLiveItems,
  sha256Hex,
} from "../live";
import { requireViewer } from "../session";
import { getWorkspace, type Workspace } from "../workspace";
import { getStats } from "./items";
import { demoItemRelations } from "./items";
import type {
  AgentContextInput,
  AgentOverview,
  AgentReadInput,
  AgentReadItem,
  AgentRelationsInput,
  AgentSearchHit,
  AgentSearchInput,
} from "../agent/types";

export const AGENT_ZONES: Zone[] = ["library", "archive"];

const DEFAULT_READ_BYTES = 64 * 1024;
const MAX_READ_BYTES = 256 * 1024;
const DEFAULT_CONTEXT_TOKENS = 6000;
const MAX_CONTEXT_TOKENS = 16000;
const MAX_CONTEXT_BYTES = 256 * 1024;

function clamp(value: number | undefined, fallback: number, min: number, max: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value as number)));
}

function isTextFormat(format: string) {
  return /^(text\/|application\/(json|xml|csv|javascript))/.test(format);
}

function byteLength(value: string) {
  return new TextEncoder().encode(value).length;
}

function truncateBytes(value: string, maxBytes: number) {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length <= maxBytes) return { content: value, truncated: false };
  return {
    content: new TextDecoder().decode(bytes.slice(0, Math.max(0, maxBytes))),
    truncated: true,
  };
}

function includesFilters(
  item: ItemSummary,
  filters: { kinds?: string[]; tags?: string[]; since?: number },
) {
  if (filters.kinds?.length && !filters.kinds.includes(item.kind)) return false;
  if (filters.tags?.length && !filters.tags.every((tag) => item.tags.includes(tag))) return false;
  if (filters.since !== undefined && item.updatedAt < filters.since) return false;
  return true;
}

async function searchFromWorkspace(
  workspace: Workspace,
  query: string,
  limit: number,
): Promise<ItemSummary[]> {
  if (workspace.mode === "live") {
    const result = await searchLiveItems(
      workspace.db,
      workspace.selection.vaultId,
      query,
      limit,
      AGENT_ZONES,
    );
    return result.items;
  }

  const q = query.trim().toLowerCase();
  return demoStore()
    .items.filter((item) => item.status === "active" && AGENT_ZONES.includes(item.zone))
    .filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit)
    .map(demoSummary);
}

async function loadItem(workspace: Workspace, itemId: string): Promise<ItemDetail | null> {
  if (workspace.mode === "live") {
    return getLiveItem(workspace.db, workspace.plane, workspace.selection.vaultId, itemId, {
      allowWorkspace: false,
    });
  }

  const item = demoStore().items.find(
    (candidate) =>
      candidate.id === itemId && candidate.status !== "deleted" && candidate.zone !== "workspace",
  );
  return item ?? null;
}

interface ContextSource {
  itemId: string;
  title: string;
  kind: ItemKind;
  zone: Zone;
  updatedAt: number;
  revisionId: string;
  content: string;
  contentHash: string;
  sourceUri?: string;
}

async function loadContextSource(
  workspace: Workspace,
  itemId: string,
): Promise<ContextSource | null> {
  if (workspace.mode === "live") {
    const revision = await getLiveRevisionContent(
      workspace.db,
      workspace.plane,
      workspace.selection.vaultId,
      itemId,
    );
    if (!revision) return null;
    return {
      itemId: revision.itemId,
      title: revision.title,
      kind: revision.kind,
      zone: revision.zone,
      updatedAt: revision.updatedAt,
      revisionId: revision.revisionId,
      content: revision.content,
      contentHash: revision.contentHash,
      sourceUri: revision.sourceUri,
    };
  }

  const item = await loadItem(workspace, itemId);
  if (!item) return null;
  return {
    itemId: item.id,
    title: item.title,
    kind: item.kind,
    zone: item.zone,
    updatedAt: item.updatedAt,
    revisionId: item.revisions[0]?.id ?? `rev_${item.id}`,
    content: item.content,
    contentHash: item.currentContentHash ?? (await sha256Hex(item.content)),
    sourceUri: item.source.uri,
  };
}

async function relationsFor(workspace: Workspace, itemId: string): Promise<ItemRelation[]> {
  if (workspace.mode === "live") {
    return getLiveRelations(workspace.db, workspace.selection.vaultId, itemId, "both");
  }
  return demoItemRelations(itemId, "both");
}

export async function searchAgentItems(
  ctx: RequestContext,
  input: AgentSearchInput,
): Promise<{ query: string; hits: AgentSearchHit[]; total: number }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const limit = clamp(input.limit, 20, 1, 50);
  const hasFilters = Boolean(input.kind || input.tags?.length || input.since !== undefined);
  const items = await searchFromWorkspace(
    workspace,
    input.query,
    hasFilters ? Math.min(100, limit * 3) : limit,
  );

  const filtered = items
    .filter((item) => !input.kind || item.kind === input.kind)
    .filter((item) => includesFilters(item, { tags: input.tags, since: input.since }))
    .slice(0, limit);

  return {
    query: input.query,
    total: filtered.length,
    hits: filtered.map((item) => ({
      itemId: item.id,
      title: item.title,
      kind: item.kind,
      zone: item.zone,
      snippet: item.excerpt,
      updatedAt: item.updatedAt,
      sourceUri: item.source.uri,
      tags: item.tags,
    })),
  };
}

export async function readAgentItem(
  ctx: RequestContext,
  input: AgentReadInput,
): Promise<AgentReadItem> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const maxBytes = clamp(input.maxBytes, DEFAULT_READ_BYTES, 1024, MAX_READ_BYTES);

  if (workspace.mode === "live") {
    const revision = await getLiveRevisionContent(
      workspace.db,
      workspace.plane,
      workspace.selection.vaultId,
      input.itemId,
      input.revisionId,
    );
    if (!revision) throw new ApiError(404, "item_not_found", "Item or revision not found.");

    const fullBytes = byteLength(revision.content);
    const truncated = truncateBytes(revision.content, maxBytes);
    return {
      itemId: revision.itemId,
      title: revision.title,
      kind: revision.kind,
      zone: revision.zone,
      revisionId: revision.revisionId,
      currentRevisionId: revision.currentRevisionId ?? undefined,
      contentFormat: revision.contentFormat,
      content: truncated.content,
      contentHash: revision.contentHash,
      sourceUri: revision.sourceUri,
      updatedAt: revision.updatedAt,
      contentBytes: fullBytes,
      truncated: truncated.truncated,
      contentUnavailable: !isTextFormat(revision.contentFormat) && !revision.content,
    };
  }

  const item = await loadItem(workspace, input.itemId);
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");

  const currentRevision = item.revisions[0];
  const requested =
    (input.revisionId
      ? item.revisions.find((revision) => revision.id === input.revisionId)
      : currentRevision) ?? null;
  if (!requested) throw new ApiError(404, "revision_not_found", "Revision not found.");

  const isCurrent = requested.id === currentRevision?.id;
  const content = isCurrent ? item.content : "";
  const contentHash = isCurrent ? await sha256Hex(item.content) : "";
  const fullBytes = byteLength(content);
  const truncated = truncateBytes(content, maxBytes);

  return {
    itemId: item.id,
    title: item.title,
    kind: item.kind,
    zone: item.zone,
    revisionId: requested.id,
    currentRevisionId: currentRevision?.id,
    contentFormat: requested.format,
    content: truncated.content,
    contentHash,
    sourceUri: item.source.uri,
    updatedAt: item.updatedAt,
    contentBytes: fullBytes,
    truncated: truncated.truncated,
    contentUnavailable: !content,
  };
}

export async function getAgentRelations(
  ctx: RequestContext,
  input: AgentRelationsInput,
): Promise<{ itemId: string; direction: string; relations: ItemRelation[] }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const direction = input.direction ?? "both";

  if (workspace.mode === "live") {
    const relations = await getLiveRelations(
      workspace.db,
      workspace.selection.vaultId,
      input.itemId,
      direction,
    );
    return { itemId: input.itemId, direction, relations };
  }

  return {
    itemId: input.itemId,
    direction,
    relations: demoItemRelations(input.itemId, direction),
  };
}

export async function getAgentOverview(
  ctx: RequestContext,
  vaultId: string,
): Promise<AgentOverview> {
  const stats = await getStats(ctx, { zones: AGENT_ZONES });
  return {
    vaultId,
    vaultName: "My Vault",
    counts: {
      total: stats.total,
      notes: stats.notes,
      webpages: stats.webpages,
      documents: stats.documents,
      images: stats.images,
      datasets: stats.datasets,
      failed: stats.failed,
      lastUpdatedAt: stats.lastUpdatedAt,
    },
    capabilities: {
      kinds: ["note", "webpage", "document", "image", "dataset"],
      search: { engine: "fts5-trigram", cjkFallback: "like" },
      limits: {
        searchResults: 50,
        readBytes: MAX_READ_BYTES,
        contextTokens: MAX_CONTEXT_TOKENS,
        contextBytes: MAX_CONTEXT_BYTES,
      },
      scopes: ctx.actor?.type === "agent" ? ctx.actor.scopes : ["vault:read"],
    },
    generatedAt: Date.now(),
  };
}

export async function getAgentContext(
  ctx: RequestContext,
  input: AgentContextInput,
): Promise<ContextPackage> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const maxTokens = clamp(input.maxTokens, DEFAULT_CONTEXT_TOKENS, 500, MAX_CONTEXT_TOKENS);
  const searchLimit = 50;
  const candidates = (await searchFromWorkspace(workspace, input.query, searchLimit)).filter(
    (item) =>
      includesFilters(item, {
        kinds: input.kinds,
        tags: input.tags,
        since: input.since,
      }),
  );

  const top = candidates.slice(0, 5);
  const ordered: Array<{ id: string; relation?: string }> = top.map((item) => ({ id: item.id }));
  const seen = new Set(ordered.map((entry) => entry.id));

  for (const item of top) {
    const relations = await relationsFor(workspace, item.id);
    for (const relation of relations) {
      if (seen.has(relation.id)) continue;
      seen.add(relation.id);
      ordered.push({ id: relation.id, relation: relation.relation });
      if (ordered.length >= 20) break;
    }
    if (ordered.length >= 20) break;
  }

  let tokenEstimate = 0;
  let usedBytes = 0;
  let excludedCount = 0;
  let truncated = false;
  const items: ContextItem[] = [];
  const citations: ContextCitation[] = [];
  const readAt = Date.now();

  for (const entry of ordered) {
    const source = await loadContextSource(workspace, entry.id);
    if (!source) {
      excludedCount += 1;
      continue;
    }

    const remainingTokens = maxTokens - tokenEstimate;
    const remainingBytes = MAX_CONTEXT_BYTES - usedBytes;
    if (remainingTokens <= 0 || remainingBytes <= 0) {
      excludedCount += 1;
      continue;
    }

    const maxChars = remainingTokens * 3;
    const content = source.content;
    const byChars = content.slice(0, maxChars);
    const byBytes = truncateBytes(byChars, remainingBytes).content;
    const isTruncated = byBytes.length < content.length;
    if (!byBytes && content) {
      excludedCount += 1;
      continue;
    }
    if (isTruncated) truncated = true;

    const tokenCount = Math.ceil(byBytes.length / 3);
    tokenEstimate += tokenCount;
    usedBytes += byteLength(byBytes);

    items.push({
      itemId: source.itemId,
      revisionId: source.revisionId,
      title: source.title,
      kind: source.kind,
      zone: source.zone,
      content: byBytes,
      contentHash: source.contentHash,
      sourceUri: source.sourceUri,
      updatedAt: source.updatedAt,
      relation: entry.relation,
    });

    citations.push({
      itemId: source.itemId,
      revisionId: source.revisionId,
      contentHash: source.contentHash,
      sourceUri: source.sourceUri,
      readAt,
    });
  }

  return {
    query: input.query,
    items,
    citations,
    tokenEstimate,
    truncated,
    excludedCount,
  };
}
