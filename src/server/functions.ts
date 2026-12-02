import { createServerFn } from "@tanstack/react-start";
import { redirect } from "@tanstack/react-router";
import { demoInbox, demoItems, demoSummary } from "@/lib/demo-data";
import type { InboxJob, ItemDetail, ItemSummary, VaultStats, Viewer } from "@/lib/types";
import { getSessionUser } from "./auth";
import {
  ensureVault,
  getDataPlane,
  readSelection,
  type CloudflareDataPlane,
  type CloudflareSelection,
} from "./cloudflare";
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
} from "./live";

let runtimeItems: ItemDetail[] = structuredClone(demoItems);
let runtimeInbox: InboxJob[] = structuredClone(demoInbox);

type Workspace =
  | { mode: "demo" }
  | { mode: "live"; plane: CloudflareDataPlane; selection: CloudflareSelection };

async function requireViewer(): Promise<Viewer> {
  const session = await getSessionUser();
  if (!session) throw redirect({ to: "/login" });
  return {
    id: session.user.id,
    name: session.user.name ?? "Looma user",
    email: session.user.email ?? "",
    demo: session.demo,
  };
}

async function getWorkspace(): Promise<Workspace> {
  if (process.env.DEMO_MODE === "1") return { mode: "demo" };

  const selection = await readSelection();
  const plane = await getDataPlane();
  if (!plane || !selection) {
    throw new Error("Cloudflare workspace is not connected. Open /setup/cloudflare first.");
  }

  const vaultId = selection.vaultId || "vault_default";
  try {
    await ensureVault(plane, vaultId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("no such table")) {
      throw new Error(
        "D1 schema is missing. Run `wrangler d1 migrations apply looma-db --remote` (or --local) first.",
      );
    }
    throw error;
  }

  return { mode: "live", plane, selection: { ...selection, vaultId } };
}

export const getViewer = createServerFn({ method: "GET" }).handler(
  async (): Promise<Viewer | null> => {
    const session = await getSessionUser();
    if (!session) return null;
    return {
      id: session.user.id,
      name: session.user.name ?? "Looma user",
      email: session.user.email ?? "",
      demo: session.demo,
    };
  },
);

export const getWorkspaceStatus = createServerFn({ method: "GET" }).handler(async () => {
  if (process.env.DEMO_MODE === "1") return { demo: true, connected: true };
  const selection = await readSelection();
  return {
    demo: false,
    connected: Boolean(selection && process.env.D1_DATABASE_ID),
  };
});

export const getAuthStatus = createServerFn({ method: "GET" }).handler(async () => ({
  demoMode: process.env.DEMO_MODE === "1",
  oauthConfigured: Boolean(
    process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET,
  ),
}));

export const listItems = createServerFn({ method: "GET" }).handler(
  async (): Promise<ItemSummary[]> => {
    await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return listLiveItems(workspace.plane, workspace.selection.vaultId);
    }
    return runtimeItems
      .filter((item) => item.status === "active")
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(demoSummary);
  },
);

export const getItem = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }): Promise<ItemDetail | null> => {
    await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return getLiveItem(workspace.plane, workspace.selection.vaultId, data.id);
    }
    return runtimeItems.find((item) => item.id === data.id) ?? null;
  });

export const searchItems = createServerFn({ method: "GET" })
  .validator((data: { q: string }) => data)
  .handler(async ({ data }): Promise<{ query: string; items: ItemSummary[] }> => {
    await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return searchLiveItems(workspace.plane, workspace.selection.vaultId, data.q);
    }

    const q = data.q.trim().toLowerCase();
    const items = runtimeItems
      .filter((item) => item.status === "active")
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
    return { query: data.q, items };
  });

export const getInbox = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    jobs: InboxJob[];
    recent: ItemSummary[];
  }> => {
    await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return getLiveInbox(workspace.plane, workspace.selection.vaultId);
    }
    return {
      jobs: runtimeInbox,
      recent: runtimeItems
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5)
        .map(demoSummary),
    };
  },
);

export const getStats = createServerFn({ method: "GET" }).handler(async (): Promise<VaultStats> => {
  await requireViewer();
  const workspace = await getWorkspace();
  if (workspace.mode === "live") {
    return getLiveStats(workspace.plane, workspace.selection.vaultId);
  }

  const count = (kind: ItemDetail["kind"]) =>
    runtimeItems.filter((item) => item.kind === kind).length;
  return {
    total: runtimeItems.length,
    notes: count("note"),
    webpages: count("webpage"),
    documents: count("document"),
    images: count("image"),
    datasets: count("dataset"),
    failed: runtimeInbox.filter((job) => job.status === "failed").length,
    lastUpdatedAt: Math.max(...runtimeItems.map((item) => item.updatedAt)),
  };
});

export const restoreRevision = createServerFn({ method: "POST" })
  .validator((data: { id: string; revisionId: string }) => data)
  .handler(async ({ data }): Promise<ItemDetail> => {
    const viewer = await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "demo") {
      throw new Error("Revision restore needs the live D1 workspace.");
    }
    return restoreLiveRevision(
      workspace.plane,
      workspace.selection.vaultId,
      data.id,
      data.revisionId,
      viewer.id,
    );
  });

export const updateItemMetadata = createServerFn({ method: "POST" })
  .validator(
    (data: { id: string; title: string; tags: string[]; collection: string | null }) => data,
  )
  .handler(async ({ data }): Promise<ItemDetail> => {
    const viewer = await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return updateLiveMetadata(workspace.plane, workspace.selection.vaultId, data.id, viewer.id, {
        title: data.title,
        tags: data.tags,
        collection: data.collection,
      });
    }

    const existing = runtimeItems.find((item) => item.id === data.id);
    if (!existing) throw new Error("Item not found.");
    const updated: ItemDetail = {
      ...existing,
      title: data.title.trim() || existing.title,
      tags: data.tags,
      collection: data.collection?.trim() || undefined,
      updatedAt: Date.now(),
    };
    runtimeItems = runtimeItems.map((item) => (item.id === data.id ? updated : item));
    return updated;
  });

export const updateItemContent = createServerFn({ method: "POST" })
  .validator((data: { id: string; content: string }) => data)
  .handler(async ({ data }): Promise<ItemDetail> => {
    const viewer = await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return updateLiveItem(
        workspace.plane,
        workspace.selection.vaultId,
        data.id,
        viewer.id,
        data.content,
      );
    }

    const existing = runtimeItems.find((item) => item.id === data.id);
    if (!existing) throw new Error("Item not found.");
    const now = Date.now();
    const updated: ItemDetail = {
      ...existing,
      content: data.content,
      excerpt: data.content.replace(/\s+/g, " ").trim().slice(0, 180),
      updatedAt: now,
      revisions: [
        {
          id: `${data.id}_rev_${now}`,
          createdAt: now,
          changeType: "update",
          summary: "Edited in Looma",
          author: viewer.name,
          format: "text/markdown",
        },
        ...existing.revisions,
      ],
    };
    runtimeItems = runtimeItems.map((item) => (item.id === data.id ? updated : item));
    return updated;
  });

export const captureNote = createServerFn({ method: "POST" })
  .validator((data: { title: string; content: string; tags?: string[] }) => data)
  .handler(async ({ data }): Promise<ItemDetail> => {
    const viewer = await requireViewer();
    const workspace = await getWorkspace();
    if (workspace.mode === "live") {
      return captureLiveNote(workspace.plane, workspace.selection.vaultId, viewer.id, data);
    }

    const id = `itm_${Date.now().toString(36)}`;
    const createdAt = Date.now();
    const item: ItemDetail = {
      id,
      title: data.title.trim() || "Untitled note",
      kind: "note",
      zone: "library",
      status: "active",
      processingState: "ready",
      source: { type: "manual", label: "Quick Capture" },
      collection: "Inbox",
      tags: data.tags?.length ? data.tags : ["capture"],
      excerpt: data.content.replace(/\s+/g, " ").slice(0, 140),
      content: data.content,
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
    runtimeItems = [item, ...runtimeItems];
    return item;
  });
