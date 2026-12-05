import { createServerFn } from "@tanstack/react-start";
import { redirect } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import type {
  AgentAccessSummary,
  AgentScope,
  AgentTokenRecord,
  Collection,
  InboxJob,
  ItemDetail,
  ItemSummary,
  VaultStats,
  Viewer,
} from "@/lib/types";
import { serverRequestContext } from "./context";
import { ApiError } from "./errors";
import {
  createAgentToken as createAgentTokenService,
  listAgentTokens as listAgentTokensService,
  revokeAgentToken as revokeAgentTokenService,
} from "./agent/service";
import {
  getInbox as getInboxService,
  getItem as getItemService,
  getStats as getStatsService,
  listItems as listItemsService,
  searchItems as searchItemsService,
} from "./services/items";
import { listCollections as listCollectionsService } from "./services/collections";
import { getViewer as getViewerService } from "./session";
import { getWorkspaceStatus as getWorkspaceStatusService } from "./workspace";

function assertSameOrigin() {
  const request = getRequest();
  const origin = request.headers.get("origin");
  if (!origin) return;

  const allowed = new Set([new URL(request.url).origin, process.env.APP_ORIGIN].filter(Boolean));
  if (!allowed.has(origin)) {
    throw new ApiError(403, "origin_not_allowed", "Origin is not allowed.");
  }
}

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

export const listItems = createServerFn({ method: "GET" })
  .validator((data: { collectionId?: string } | undefined) => data ?? {})
  .handler(async ({ data }): Promise<ItemSummary[]> =>
    withUiAuth(() =>
      listItemsService(serverRequestContext(), 200, { collectionId: data.collectionId }),
    ),
  );

export const listCollections = createServerFn({ method: "GET" }).handler(
  async (): Promise<Collection[]> =>
    withUiAuth(() => listCollectionsService(serverRequestContext())),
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

export const getAgentAccess = createServerFn({ method: "GET" }).handler(
  async (): Promise<AgentAccessSummary> =>
    withUiAuth(() => listAgentTokensService(serverRequestContext())),
);

export const createAgentToken = createServerFn({ method: "POST" })
  .validator((data: { name: string; scopes: AgentScope[]; expiresInDays: number }) => data)
  .handler(async ({ data }): Promise<{ token: string; record: AgentTokenRecord }> => {
    assertSameOrigin();
    return withUiAuth(() => createAgentTokenService(serverRequestContext(), data));
  });

export const revokeAgentToken = createServerFn({ method: "POST" })
  .validator((data: { tokenId: string }) => data)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    assertSameOrigin();
    return withUiAuth(() => revokeAgentTokenService(serverRequestContext(), data.tokenId));
  });
