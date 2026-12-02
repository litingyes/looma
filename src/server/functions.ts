import { createServerFn } from "@tanstack/react-start";
import { redirect } from "@tanstack/react-router";
import { demoInbox, demoItems, demoSummary } from "@/lib/demo-data";
import type { InboxJob, ItemDetail, ItemSummary, VaultStats, Viewer } from "@/lib/types";
import { getSessionUser } from "./auth";

let runtimeItems: ItemDetail[] = structuredClone(demoItems);
let runtimeInbox: InboxJob[] = structuredClone(demoInbox);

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

export const getAuthStatus = createServerFn({ method: "GET" }).handler(async () => ({
  demoMode: process.env.DEMO_MODE === "1",
  oauthConfigured: Boolean(
    process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET,
  ),
}));

export const listItems = createServerFn({ method: "GET" }).handler(
  async (): Promise<ItemSummary[]> => {
    await requireViewer();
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
    return runtimeItems.find((item) => item.id === data.id) ?? null;
  });

export const searchItems = createServerFn({ method: "GET" })
  .validator((data: { q: string }) => data)
  .handler(async ({ data }): Promise<{ query: string; items: ItemSummary[] }> => {
    await requireViewer();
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

export const captureNote = createServerFn({ method: "POST" })
  .validator((data: { title: string; content: string; tags?: string[] }) => data)
  .handler(async ({ data }): Promise<ItemDetail> => {
    await requireViewer();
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
