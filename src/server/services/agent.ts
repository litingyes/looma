import { demoSummary } from "@/lib/demo-data";
import type {
  AgentScope,
  ContextCitation,
  ContextItem,
  ContextPackage,
  ItemDetail,
  ItemKind,
  ItemRelation,
  ItemSummary,
  Zone,
} from "@/lib/types";
import { sql } from "drizzle-orm";
import type { RequestContext } from "../context";
import { demoStore } from "../demo/store";
import { ApiError } from "../errors";
import {
  getLiveItem,
  getLiveRelations,
  getLiveRevisionContent,
  listLiveItems,
  searchLiveItems,
  sha256Hex,
} from "../live";
import { requireViewer } from "../session";
import { getWorkspace, type Workspace } from "../workspace";
import { getStats } from "./items";
import { demoItemRelations } from "./items";
import { listCollections } from "./collections";
import { countPendingProposals } from "./proposals";
import type {
  AgentContextInput,
  AgentListInput,
  AgentOverview,
  AgentReadInput,
  AgentReadItem,
  AgentRelationsInput,
  AgentRevisionInput,
  AgentSearchHit,
  AgentSearchInput,
} from "../agent/types";
import { agentWritePolicy } from "../agent/types";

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

function matchesCollection(item: ItemSummary, collection?: string) {
  if (!collection) return true;
  return item.collection === collection || item.collectionId === collection;
}

function includesFilters(
  item: ItemSummary,
  filters: { kinds?: string[]; tags?: string[]; since?: number; collection?: string },
) {
  if (filters.kinds?.length && !filters.kinds.includes(item.kind)) return false;
  if (filters.tags?.length && !filters.tags.every((tag) => item.tags.includes(tag))) return false;
  if (filters.since !== undefined && item.updatedAt < filters.since) return false;
  if (!matchesCollection(item, filters.collection)) return false;
  return true;
}

function encodeCursor(value: { updatedAt: number; id: string }) {
  const raw = JSON.stringify(value);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(value: string | undefined) {
  if (!value) return undefined;
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const parsed = JSON.parse(raw) as { updatedAt?: unknown; id?: unknown };
    if (typeof parsed.updatedAt !== "number" || typeof parsed.id !== "string") {
      throw new Error("invalid cursor");
    }
    return { updatedAt: parsed.updatedAt, id: parsed.id };
  } catch {
    throw new ApiError(400, "invalid_cursor", "The pagination cursor is invalid.");
  }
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
  const offset = clamp(input.offset, 0, 0, 200);
  const hasFilters = Boolean(
    input.kind || input.tags?.length || input.since !== undefined || input.collection,
  );
  const items = await searchFromWorkspace(
    workspace,
    input.query,
    hasFilters ? Math.min(200, (limit + offset) * 3) : limit + offset,
  );

  const filtered = items
    .filter((item) => !input.kind || item.kind === input.kind)
    .filter((item) =>
      includesFilters(item, {
        tags: input.tags,
        since: input.since,
        collection: input.collection,
      }),
    )
    .slice(offset, offset + limit);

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

export async function listAgentItems(
  ctx: RequestContext,
  input: AgentListInput,
): Promise<{ items: ItemSummary[]; nextCursor?: string }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const limit = clamp(input.limit, 20, 1, 100);
  const cursor = decodeCursor(input.cursor);
  const tags = input.tags?.filter(Boolean).slice(0, 10);
  const fetchLimit = tags?.length ? Math.min(300, limit * 3) : limit + 1;

  let collectionId: string | undefined;
  if (input.collection) {
    const collections = await listCollections(ctx, { zones: AGENT_ZONES });
    const match = collections.find(
      (collection) => collection.id === input.collection || collection.name === input.collection,
    );
    if (!match) return { items: [] };
    collectionId = match.id;
  }

  let raw: ItemSummary[];
  if (workspace.mode === "live") {
    raw = await listLiveItems(
      workspace.db,
      workspace.selection.vaultId,
      fetchLimit,
      AGENT_ZONES,
      collectionId,
      {
        kind: input.kind,
        updatedSince: input.updatedSince,
        cursor,
      },
    );
  } else {
    raw = demoStore()
      .items.filter((item) => item.status === "active" && AGENT_ZONES.includes(item.zone))
      .filter((item) => !input.kind || item.kind === input.kind)
      .filter((item) => input.updatedSince === undefined || item.updatedAt >= input.updatedSince)
      .filter((item) => matchesCollection(item, input.collection))
      .filter((item) => !tags?.length || tags.every((tag) => item.tags.includes(tag)))
      .filter(
        (item) =>
          !cursor ||
          item.updatedAt < cursor.updatedAt ||
          (item.updatedAt === cursor.updatedAt && item.id < cursor.id),
      )
      .sort((left, right) => right.updatedAt - left.updatedAt || right.id.localeCompare(left.id))
      .slice(0, fetchLimit)
      .map(demoSummary);
  }

  const filtered = tags?.length
    ? raw.filter((item) => tags.every((tag) => item.tags.includes(tag)))
    : raw;
  const items = filtered.slice(0, limit);
  const hasMore = raw.length > limit;
  const cursorSource =
    items[items.length - 1] ?? (filtered.length === 0 ? raw[raw.length - 1] : undefined);
  return {
    items,
    ...(hasMore && cursorSource
      ? { nextCursor: encodeCursor({ updatedAt: cursorSource.updatedAt, id: cursorSource.id }) }
      : {}),
  };
}

export async function listAgentRevisions(
  ctx: RequestContext,
  input: AgentRevisionInput,
): Promise<{
  itemId: string;
  revisions: Array<{
    revisionId: string;
    createdAt: number;
    changeType: string;
    summary: string;
    author: string;
    contentHash: string;
  }>;
}> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const limit = clamp(input.limit, 20, 1, 50);

  if (workspace.mode === "live") {
    const [visible] = await workspace.db.all<{ id: string }>(
      sql`SELECT id FROM items
           WHERE vault_id = ${workspace.selection.vaultId} AND id = ${input.itemId}
             AND status != 'deleted' AND zone != 'workspace'
           LIMIT 1`,
    );
    if (!visible) throw new ApiError(404, "item_not_found", "Item not found.");

    const rows = await workspace.db.all<{
      id: string;
      created_at: number;
      change_type: string;
      change_summary: string;
      author_id: string;
      content_hash: string;
    }>(
      sql`SELECT id, created_at, change_type, change_summary, author_id, content_hash
            FROM revisions
           WHERE vault_id = ${workspace.selection.vaultId} AND item_id = ${input.itemId}
           ORDER BY created_at DESC
           LIMIT ${limit}`,
    );
    return {
      itemId: input.itemId,
      revisions: rows.map((row) => ({
        revisionId: row.id,
        createdAt: Number(row.created_at),
        changeType: row.change_type,
        summary: row.change_summary,
        author: row.author_id,
        contentHash: row.content_hash,
      })),
    };
  }

  const item = await loadItem(workspace, input.itemId);
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
  return {
    itemId: item.id,
    revisions: item.revisions.slice(0, limit).map((revision) => ({
      revisionId: revision.id,
      createdAt: revision.createdAt,
      changeType: revision.changeType,
      summary: revision.summary,
      author: revision.author,
      contentHash: "",
    })),
  };
}

export async function listAgentCollections(ctx: RequestContext) {
  await requireViewer(ctx);
  const collections = await listCollections(ctx, { zones: AGENT_ZONES });
  return collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    description: collection.description,
    itemCount: collection.itemCount,
  }));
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
  const scopes: AgentScope[] = ctx.actor?.type === "agent" ? ctx.actor.scopes : ["vault:read"];
  const ownerId = ctx.actor?.type === "agent" ? (ctx.actor.ownerId ?? ctx.actor.id) : undefined;
  const [collections, pendingProposals] = await Promise.all([
    listCollections(ctx, { zones: AGENT_ZONES }),
    countPendingProposals(ctx, ownerId),
  ]);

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
      scopes,
      writePolicy: agentWritePolicy(scopes),
      capturePolicy: scopes.includes("capture:create") ? "direct" : agentWritePolicy(scopes),
    },
    pendingProposals,
    collections: collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      itemCount: collection.itemCount,
    })),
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
        collection: input.collection,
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
