import { demoSummary } from "@/lib/demo-data";
import type { InboxJob, ItemDetail, ItemSummary, VaultStats } from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore } from "../demo/store";
import { ApiError } from "../errors";
import {
  captureLiveNote,
  getLiveInbox,
  getLiveItem,
  getLiveStats,
  listLiveItems,
  restoreLiveRevision,
  searchLiveItems,
  updateLiveItem,
  updateLiveMetadata,
} from "../live";
import { requireViewer } from "../session";
import { getWorkspace } from "../workspace";

export async function listItems(ctx: RequestContext, limit = 200): Promise<ItemSummary[]> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return listLiveItems(workspace.db, workspace.selection.vaultId, limit);
  }

  return demoStore()
    .items.filter((item) => item.status === "active")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit)
    .map(demoSummary);
}

export async function getItem(ctx: RequestContext, id: string): Promise<ItemDetail | null> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveItem(workspace.db, workspace.plane, workspace.selection.vaultId, id);
  }
  return demoStore().items.find((item) => item.id === id) ?? null;
}

export async function searchItems(
  ctx: RequestContext,
  query: string,
): Promise<{ query: string; items: ItemSummary[] }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return searchLiveItems(workspace.db, workspace.selection.vaultId, query);
  }

  const q = query.trim().toLowerCase();
  const items = demoStore()
    .items.filter((item) => item.status === "active")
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
    .map(demoSummary);
  return { query, items };
}

export async function getInbox(
  ctx: RequestContext,
): Promise<{ jobs: InboxJob[]; recent: ItemSummary[] }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveInbox(workspace.db, workspace.selection.vaultId);
  }

  const store = demoStore();
  return {
    jobs: store.inbox,
    recent: store.items
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 5)
      .map(demoSummary),
  };
}

export async function getStats(ctx: RequestContext): Promise<VaultStats> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveStats(workspace.db, workspace.selection.vaultId);
  }

  const store = demoStore();
  const count = (kind: ItemDetail["kind"]) =>
    store.items.filter((item) => item.kind === kind).length;

  return {
    total: store.items.length,
    notes: count("note"),
    webpages: count("webpage"),
    documents: count("document"),
    images: count("image"),
    datasets: count("dataset"),
    failed: store.inbox.filter((job) => job.status === "failed").length,
    lastUpdatedAt: Math.max(...store.items.map((item) => item.updatedAt)),
  };
}

export async function captureNote(
  ctx: RequestContext,
  input: { title: string; content: string; tags?: string[] },
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return captureLiveNote(workspace.plane, workspace.selection.vaultId, viewer.id, input);
  }

  const id = `itm_${Date.now().toString(36)}`;
  const createdAt = Date.now();
  const item: ItemDetail = {
    id,
    title: input.title.trim() || "Untitled note",
    kind: "note",
    zone: "library",
    status: "active",
    processingState: "ready",
    source: { type: "manual", label: "Quick Capture" },
    collection: "Inbox",
    tags: input.tags?.length ? input.tags : ["capture"],
    excerpt: input.content.replace(/\s+/g, " ").slice(0, 140),
    content: input.content,
    createdAt,
    updatedAt: createdAt,
    revisions: [
      {
        id: `${id}_rev_1`,
        createdAt,
        changeType: "create",
        summary: "Quick capture",
        author: "你",
        format: "text/markdown",
      },
    ],
    relations: [],
  };

  demoStore().items = [item, ...demoStore().items];
  return item;
}

export async function restoreRevision(
  ctx: RequestContext,
  id: string,
  revisionId: string,
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "demo") {
    throw new ApiError(409, "demo_read_only", "Revision restore needs the live D1 workspace.");
  }
  return restoreLiveRevision(
    workspace.plane,
    workspace.selection.vaultId,
    id,
    revisionId,
    viewer.id,
  );
}

export async function updateItemMetadata(
  ctx: RequestContext,
  id: string,
  input: { title: string; tags: string[]; collection: string | null },
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return updateLiveMetadata(workspace.plane, workspace.selection.vaultId, id, viewer.id, input);
  }

  const store = demoStore();
  const existing = store.items.find((item) => item.id === id);
  if (!existing) throw new ApiError(404, "item_not_found", "Item not found.");

  const updated: ItemDetail = {
    ...existing,
    title: input.title.trim() || existing.title,
    tags: input.tags,
    collection: input.collection?.trim() || undefined,
    updatedAt: Date.now(),
  };
  store.items = store.items.map((item) => (item.id === id ? updated : item));
  return updated;
}

export async function updateItemContent(
  ctx: RequestContext,
  id: string,
  content: string,
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return updateLiveItem(workspace.plane, workspace.selection.vaultId, id, viewer.id, content);
  }

  const store = demoStore();
  const existing = store.items.find((item) => item.id === id);
  if (!existing) throw new ApiError(404, "item_not_found", "Item not found.");

  const now = Date.now();
  const updated: ItemDetail = {
    ...existing,
    content,
    excerpt: content.replace(/\s+/g, " ").trim().slice(0, 180),
    updatedAt: now,
    revisions: [
      {
        id: `${id}_rev_${now}`,
        createdAt: now,
        changeType: "update",
        summary: "Edited in Looma",
        author: viewer.name,
        format: "text/markdown",
      },
      ...existing.revisions,
    ],
  };
  store.items = store.items.map((item) => (item.id === id ? updated : item));
  return updated;
}
