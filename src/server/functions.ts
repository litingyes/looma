import { createServerFn } from "@tanstack/react-start";
import { redirect } from "@tanstack/react-router";
import type {
  AgentAccessSummary,
  AgentScope,
  AgentTokenRecord,
  Collection,
  InboxJob,
  ProposalApproval,
  ProposalDetail,
  ProposalStatus,
  ProposalSummary,
  ItemDetail,
  ItemSummary,
  OAuthGrantSummary,
  VaultStats,
  Viewer,
} from "@/lib/types";
import { serverRequestContext } from "./context";
import { ApiError } from "./errors";
import { assertSameOrigin } from "./origin";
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
import {
  approveProposal as approveProposalService,
  getProposal as getProposalService,
  listProposals as listProposalsService,
  rejectProposal as rejectProposalService,
} from "./services/proposals";
import { getViewer as getViewerService, requireViewer } from "./session";
import { getWorkspaceStatus as getWorkspaceStatusService } from "./workspace";
import { approveAuthorizeRequest, getAuthorizeViewForParams } from "./oauth/authorize";
import { listOAuthGrants, revokeOAuthGrant as revokeOAuthGrantService } from "./oauth/tokens";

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

export const listProposals = createServerFn({ method: "GET" })
  .validator((data: { status?: ProposalStatus; limit?: number }) => data)
  .handler(async ({ data }): Promise<ProposalSummary[]> =>
    withUiAuth(() => listProposalsService(serverRequestContext(), data)),
  );

export const getProposal = createServerFn({ method: "GET" })
  .validator((data: { proposalId: string }) => data)
  .handler(async ({ data }): Promise<ProposalDetail | null> =>
    withUiAuth(() => getProposalService(serverRequestContext(), data.proposalId)),
  );

export const approveProposal = createServerFn({ method: "POST" })
  .validator((data: { proposalId: string }) => data)
  .handler(async ({ data }): Promise<ProposalApproval> => {
    assertSameOrigin();
    return withUiAuth(() => approveProposalService(serverRequestContext(), data.proposalId));
  });

export const rejectProposal = createServerFn({ method: "POST" })
  .validator((data: { proposalId: string; note?: string }) => data)
  .handler(async ({ data }): Promise<ProposalDetail> => {
    assertSameOrigin();
    return withUiAuth(() =>
      rejectProposalService(serverRequestContext(), data.proposalId, data.note),
    );
  });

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

export const getOAuthAuthorizeRequest = createServerFn({ method: "GET" })
  .validator((data: Record<string, unknown>) => data)
  .handler(async ({ data }) => getAuthorizeViewForParams(serverRequestContext(), data));

export const approveOAuthRequest = createServerFn({ method: "POST" })
  .validator((data: { params: Record<string, unknown>; decision: "allow" | "deny" }) => data)
  .handler(async ({ data }): Promise<{ redirectUrl: string }> => {
    assertSameOrigin();
    return approveAuthorizeRequest(serverRequestContext(), data.params, data.decision);
  });

export const getOAuthGrants = createServerFn({ method: "GET" }).handler(
  async (): Promise<OAuthGrantSummary[]> =>
    withUiAuth(async () => {
      const viewer = await requireViewer(serverRequestContext());
      return listOAuthGrants(viewer.id);
    }),
);

export const revokeOAuthGrant = createServerFn({ method: "POST" })
  .validator((data: { grantId: string }) => data)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    assertSameOrigin();
    return withUiAuth(async () => {
      const viewer = await requireViewer(serverRequestContext());
      const revoked = await revokeOAuthGrantService(data.grantId, viewer.id);
      if (!revoked) {
        throw new ApiError(404, "oauth_grant_not_found", "OAuth grant not found.");
      }
      return { ok: true as const };
    });
  });
