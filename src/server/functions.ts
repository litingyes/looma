import { createServerFn } from "@tanstack/react-start";
import { redirect } from "@tanstack/react-router";
import type { InboxJob, ItemDetail, ItemSummary, VaultStats, Viewer } from "@/lib/types";
import { serverRequestContext } from "./context";
import { ApiError } from "./errors";
import {
  getInbox as getInboxService,
  getItem as getItemService,
  getStats as getStatsService,
  listItems as listItemsService,
  searchItems as searchItemsService,
} from "./services/items";
import { getViewer as getViewerService } from "./session";
import { getWorkspaceStatus as getWorkspaceStatusService } from "./workspace";

async function withUiAuth<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw redirect({ to: "/login" });
    }
    throw error;
  }
}

export const getViewer = createServerFn({ method: "GET" }).handler(
  async (): Promise<Viewer | null> => getViewerService(serverRequestContext()),
);

export const getWorkspaceStatus = createServerFn({ method: "GET" }).handler(async () =>
  getWorkspaceStatusService(serverRequestContext()),
);

export const getAuthStatus = createServerFn({ method: "GET" }).handler(async () => ({
  demoMode: process.env.DEMO_MODE === "1",
  oauthConfigured: Boolean(
    process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET,
  ),
}));

export const listItems = createServerFn({ method: "GET" }).handler(
  async (): Promise<ItemSummary[]> => withUiAuth(() => listItemsService(serverRequestContext())),
);

export const getItem = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }): Promise<ItemDetail | null> =>
    withUiAuth(() => getItemService(serverRequestContext(), data.id)),
  );

export const searchItems = createServerFn({ method: "GET" })
  .validator((data: { q: string }) => data)
  .handler(async ({ data }): Promise<{ query: string; items: ItemSummary[] }> =>
    withUiAuth(() => searchItemsService(serverRequestContext(), data.q)),
  );

export const getInbox = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ jobs: InboxJob[]; recent: ItemSummary[] }> =>
    withUiAuth(() => getInboxService(serverRequestContext())),
);

export const getStats = createServerFn({ method: "GET" }).handler(async (): Promise<VaultStats> =>
  withUiAuth(() => getStatsService(serverRequestContext())),
);
