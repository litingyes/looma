import { demoSummary } from "@/lib/demo-data";
import type {
  InboxJob,
  ItemDetail,
  ItemRelation,
  ItemSummary,
  SourceRef,
  VaultStats,
  Zone,
} from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore, ensureDemoCollection } from "../demo/store";
import { ApiError } from "../errors";
import {
  captureLiveNote,
  getLiveInbox,
  getLiveItem,
  getLiveRelations,
  getLiveStats,
  listLiveItems,
  restoreLiveRevision,
  searchLiveItems,
  updateLiveItem,
  updateLiveMetadata,
} from "../live";
import { requireViewer } from "../session";
import { getWorkspace } from "../workspace";

function inZones(zone: Zone, zones?: Zone[]) {
  return !zones?.length || zones.includes(zone);
}

export async function listItems(
  ctx: RequestContext,
  limit = 200,
  options: { zones?: Zone[]; collectionId?: string } = {},
): Promise<ItemSummary[]> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return listLiveItems(
      workspace.db,
      workspace.selection.vaultId,
      limit,
      options.zones,
      options.collectionId,
    );
  }

  return demoStore()
    .items.filter(
      (item) =>
        item.status === "active" &&
        inZones(item.zone, options.zones) &&
        (!options.collectionId || item.collectionId === options.collectionId),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit)
    .map(demoSummary);
}

export async function getItem(
  ctx: RequestContext,
  id: string,
  options: { allowWorkspace?: boolean } = {},
): Promise<ItemDetail | null> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveItem(workspace.db, workspace.plane, workspace.selection.vaultId, id, options);
  }

  const item = demoStore().items.find(
    (candidate) =>
      candidate.id === id && (options.allowWorkspace !== false || candidate.zone !== "workspace"),
  );
  return item ?? null;
}

export async function searchItems(
  ctx: RequestContext,
  query: string,
  options: { zones?: Zone[] } = {},
): Promise<{ query: string; items: ItemSummary[] }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return searchLiveItems(workspace.db, workspace.selection.vaultId, query, 50, options.zones);
  }

  const q = query.trim().toLowerCase();
  const items = demoStore()
    .items.filter((item) => item.status === "active" && inZones(item.zone, options.zones))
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
  options: { zones?: Zone[] } = {},
): Promise<{ jobs: InboxJob[]; recent: ItemSummary[] }> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveInbox(workspace.db, workspace.selection.vaultId, options.zones);
  }

  const store = demoStore();
  const jobs = options.zones?.length
    ? store.inbox.filter((job) => {
        const item = store.items.find((candidate) => candidate.id === job.itemId);
        return !item || inZones(item.zone, options.zones);
      })
    : store.inbox;
  return {
    jobs,
    recent: store.items
      .filter((item) => inZones(item.zone, options.zones))
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 5)
      .map(demoSummary),
  };
}

export async function getStats(
  ctx: RequestContext,
  options: { zones?: Zone[] } = {},
): Promise<VaultStats> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveStats(workspace.db, workspace.selection.vaultId, options.zones);
  }

  const store = demoStore();
  const scoped = store.items.filter((item) => inZones(item.zone, options.zones));
  const count = (kind: ItemDetail["kind"]) => scoped.filter((item) => item.kind === kind).length;

  return {
    total: scoped.length,
    notes: count("note"),
    webpages: count("webpage"),
    documents: count("document"),
    images: count("image"),
    datasets: count("dataset"),
    failed: store.inbox.filter((job) => job.status === "failed").length,
    lastUpdatedAt: Math.max(...scoped.map((item) => item.updatedAt), 0) || Date.now(),
  };
}

export function demoItemRelations(
  id: string,
  direction: "incoming" | "outgoing" | "both" = "both",
): ItemRelation[] {
  const store = demoStore();
  const item = store.items.find((candidate) => candidate.id === id);
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");

  const byId = new Map(store.items.map((candidate) => [candidate.id, candidate]));
  const relations: ItemRelation[] = [];

  if (direction !== "incoming") {
    for (const relation of item.relations) {
      const target = byId.get(relation.id);
      if (!target || target.status === "deleted" || target.zone === "workspace") continue;
      relations.push({ ...relation, direction: "outgoing" });
    }
  }

  if (direction !== "outgoing") {
    for (const candidate of store.items) {
      if (candidate.status === "deleted" || candidate.zone === "workspace") continue;
      for (const relation of candidate.relations) {
        if (relation.id !== id) continue;
        relations.push({
          id: candidate.id,
          title: candidate.title,
          kind: candidate.kind,
          relation: relation.relation,
          direction: "incoming",
        });
      }
    }
  }

  return relations.slice(0, 50);
}

export async function getItemRelations(
  ctx: RequestContext,
  id: string,
  direction: "incoming" | "outgoing" | "both" = "both",
): Promise<ItemRelation[]> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return getLiveRelations(workspace.db, workspace.selection.vaultId, id, direction);
  }

  return demoItemRelations(id, direction);
}

export interface CaptureNoteOptions {
  sourceType?: SourceRef["type"];
  sourceLabel?: string;
  changeSummary?: string;
  action?: string;
  metadata?: Record<string, unknown>;
}

export interface RevisionWriteOptions {
  expectedRevisionId?: string;
  changeSummary?: string;
  metadata?: Record<string, unknown>;
}

function demoCurrentRevisionId(item: ItemDetail) {
  return item.revisions[0]?.id;
}

function assertDemoRevision(item: ItemDetail, expectedRevisionId?: string) {
  if (expectedRevisionId === undefined) return;
  const current = demoCurrentRevisionId(item);
  if (current !== expectedRevisionId) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: current,
    });
  }
}

export async function captureNote(
  ctx: RequestContext,
  input: { title: string; content: string; tags?: string[]; collection?: string | null },
  options: CaptureNoteOptions = {},
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return captureLiveNote(workspace.plane, workspace.selection.vaultId, viewer.id, input, options);
  }

  const id = `itm_${Date.now().toString(36)}`;
  const createdAt = Date.now();
  const collection = ensureDemoCollection(input.collection?.trim() || "Inbox");
  const item: ItemDetail = {
    id,
    title: input.title.trim() || "Untitled note",
    kind: "note",
    zone: "library",
    status: "active",
    processingState: "ready",
    source: {
      type: options.sourceType ?? "manual",
      label: options.sourceLabel ?? "Quick Capture",
    },
    collection: collection.name,
    collectionId: collection.id,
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
        summary: options.changeSummary ?? "Quick capture",
        author: viewer.name,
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
  options: RevisionWriteOptions = {},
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
    options,
  );
}

export async function updateItemMetadata(
  ctx: RequestContext,
  id: string,
  input: { title: string; tags: string[]; collection: string | null },
  options: RevisionWriteOptions = {},
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return updateLiveMetadata(
      workspace.plane,
      workspace.selection.vaultId,
      id,
      viewer.id,
      input,
      options,
    );
  }

  const store = demoStore();
  const existing = store.items.find((item) => item.id === id);
  if (!existing) throw new ApiError(404, "item_not_found", "Item not found.");
  assertDemoRevision(existing, options.expectedRevisionId);

  const collectionName = input.collection?.trim() || null;
  const collection = collectionName ? ensureDemoCollection(collectionName) : null;
  const updated: ItemDetail = {
    ...existing,
    title: input.title.trim() || existing.title,
    tags: input.tags,
    collection: collection?.name,
    collectionId: collection?.id,
    updatedAt: Date.now(),
  };
  store.items = store.items.map((item) => (item.id === id ? updated : item));
  return updated;
}

export async function updateItemContent(
  ctx: RequestContext,
  id: string,
  content: string,
  options: RevisionWriteOptions = {},
): Promise<ItemDetail> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "live") {
    return updateLiveItem(
      workspace.plane,
      workspace.selection.vaultId,
      id,
      viewer.id,
      content,
      options,
    );
  }

  const store = demoStore();
  const existing = store.items.find((item) => item.id === id);
  if (!existing) throw new ApiError(404, "item_not_found", "Item not found.");
  assertDemoRevision(existing, options.expectedRevisionId);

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
        summary: options.changeSummary ?? "Edited in Looma",
        author: viewer.name,
        format: "text/markdown",
      },
      ...existing.revisions,
    ],
  };
  store.items = store.items.map((item) => (item.id === id ? updated : item));
  return updated;
}
