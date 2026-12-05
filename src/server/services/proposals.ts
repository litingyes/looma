import type {
  ProposalApproval,
  ProposalDetail,
  ProposalPreview,
  ProposalPreviewField,
  ProposalStatus,
  ProposalSummary,
  ProposalTool,
} from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore } from "../demo/store";
import { ApiError } from "../errors";
import { getLiveRevisionContent } from "../live";
import { requireViewer } from "../session";
import { getWorkspace, type Workspace } from "../workspace";
import { PROPOSAL_TTL_DAYS, truncatePreview } from "../agent/limits";
import type { ProposalPayload, StoredProposal } from "../proposals/types";
import {
  captureNote,
  getItem,
  restoreRevision,
  updateItemContent,
  updateItemMetadata,
} from "./items";

interface ProposalRow {
  id: string;
  vault_id: string;
  owner_id: string;
  token_id: string;
  actor_name: string;
  tool: string;
  target_item_id: string | null;
  payload_json: string;
  base_revision_id: string | null;
  status: string;
  result_item_id: string | null;
  result_revision_id: string | null;
  decided_by: string | null;
  decided_at: number | null;
  decision_note: string | null;
  created_at: number;
  expires_at: number;
  target_title?: string | null;
}

const PROPOSAL_SELECT = `
  SELECT p.*, i.title AS target_title
    FROM proposals p
    LEFT JOIN items i ON i.vault_id = p.vault_id AND i.id = p.target_item_id
`;

function parsePayload(value: string): ProposalPayload {
  try {
    return JSON.parse(value) as ProposalPayload;
  } catch {
    return {};
  }
}

function rowToProposal(row: ProposalRow): StoredProposal {
  return {
    id: row.id,
    vaultId: row.vault_id,
    ownerId: row.owner_id,
    tokenId: row.token_id,
    actorName: row.actor_name,
    tool: row.tool as ProposalTool,
    targetItemId: row.target_item_id,
    payload: parsePayload(row.payload_json),
    baseRevisionId: row.base_revision_id,
    status: row.status as ProposalStatus,
    resultItemId: row.result_item_id,
    resultRevisionId: row.result_revision_id,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at === null ? null : Number(row.decided_at),
    decisionNote: row.decision_note,
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
  };
}

function fallbackTitle(proposal: StoredProposal) {
  return proposal.payload.title?.trim() || "Untitled note";
}

function summarize(proposal: StoredProposal, targetTitle?: string | null): ProposalSummary {
  return {
    id: proposal.id,
    tool: proposal.tool,
    status: proposal.status,
    targetItemId: proposal.targetItemId ?? undefined,
    targetTitle:
      proposal.targetItemId !== null ? targetTitle || "Deleted item" : fallbackTitle(proposal),
    actorName: proposal.actorName,
    createdAt: proposal.createdAt,
    expiresAt: proposal.expiresAt,
  };
}

function field(name: ProposalPreviewField["name"], before: string, after: string) {
  return { name, before, after };
}

async function readRevisionContent(
  workspace: Workspace,
  itemId: string,
  revisionId?: string | null,
) {
  if (workspace.mode === "demo") {
    const item = demoStore().items.find((candidate) => candidate.id === itemId);
    return item?.content ?? "";
  }

  const revision = await getLiveRevisionContent(
    workspace.db,
    workspace.plane,
    workspace.selection.vaultId,
    itemId,
    revisionId || undefined,
  );
  return revision?.content ?? "";
}

async function buildPreview(
  ctx: RequestContext,
  proposal: StoredProposal,
): Promise<ProposalPreview> {
  const workspace = await getWorkspace(ctx);
  const item = proposal.targetItemId !== null ? await getItem(ctx, proposal.targetItemId) : null;
  const currentRevisionId = item ? (item.currentRevisionId ?? item.revisions[0]?.id) : undefined;
  const stale =
    proposal.baseRevisionId !== null &&
    currentRevisionId !== undefined &&
    currentRevisionId !== proposal.baseRevisionId;

  if (proposal.tool === "capture_note") {
    const after = truncatePreview(proposal.payload.content ?? "");
    const fields: ProposalPreviewField[] = [
      field("title", "", proposal.payload.title?.trim() || "Untitled note"),
      field("tags", "", (proposal.payload.tags ?? []).join(", ")),
      field("collection", "", proposal.payload.collection ?? "Inbox"),
    ];
    return {
      after: after.content,
      fields,
      truncated: after.truncated,
      stale: false,
    };
  }

  if (!item) {
    return { stale, truncated: false };
  }

  if (proposal.tool === "update_content") {
    const before = truncatePreview(
      await readRevisionContent(workspace, item.id, proposal.baseRevisionId),
    );
    const after = truncatePreview(proposal.payload.content ?? "");
    return {
      before: before.content,
      after: after.content,
      currentRevisionId,
      stale,
      truncated: before.truncated || after.truncated,
    };
  }

  if (proposal.tool === "restore_revision") {
    const before = truncatePreview(await readRevisionContent(workspace, item.id));
    const after = truncatePreview(
      await readRevisionContent(workspace, item.id, proposal.payload.revisionId),
    );
    return {
      before: before.content,
      after: after.content,
      currentRevisionId,
      stale,
      truncated: before.truncated || after.truncated,
    };
  }

  const title = proposal.payload.title;
  const tags = proposal.payload.tags;
  const collection = proposal.payload.collection;
  const fields = [
    field("title", item.title, title ?? item.title),
    field("tags", item.tags.join(", "), (tags ?? item.tags).join(", ")),
    field(
      "collection",
      item.collection ?? "",
      collection === undefined ? (item.collection ?? "") : (collection ?? ""),
    ),
  ];
  return { fields, currentRevisionId, stale, truncated: false };
}

async function proposalDetail(
  ctx: RequestContext,
  proposal: StoredProposal,
  targetTitle?: string | null,
): Promise<ProposalDetail> {
  const preview = await buildPreview(ctx, proposal);
  return {
    ...summarize(proposal, targetTitle),
    baseRevisionId: proposal.baseRevisionId ?? undefined,
    resultItemId: proposal.resultItemId ?? undefined,
    resultRevisionId: proposal.resultRevisionId ?? undefined,
    decidedAt: proposal.decidedAt ?? undefined,
    decisionNote: proposal.decisionNote ?? undefined,
    changeSummary: proposal.payload.changeSummary,
    preview,
  };
}

export interface CreateProposalInput {
  tool: ProposalTool;
  targetItemId?: string | null;
  payload: ProposalPayload;
  baseRevisionId?: string | null;
  ownerId: string;
  tokenId: string;
  actorName: string;
}

export async function createProposal(
  ctx: RequestContext,
  input: CreateProposalInput,
): Promise<StoredProposal> {
  const workspace = await getWorkspace(ctx);
  const now = Date.now();
  const id = `prop_${crypto.randomUUID().replace(/-/g, "")}`;
  const proposal: StoredProposal = {
    id,
    vaultId: workspace.mode === "live" ? workspace.selection.vaultId : "vault_default",
    ownerId: input.ownerId,
    tokenId: input.tokenId,
    actorName: input.actorName,
    tool: input.tool,
    targetItemId: input.targetItemId ?? null,
    payload: input.payload,
    baseRevisionId: input.baseRevisionId ?? null,
    status: "proposed",
    resultItemId: null,
    resultRevisionId: null,
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: now,
    expiresAt: now + PROPOSAL_TTL_DAYS * 24 * 60 * 60 * 1000,
  };

  if (workspace.mode === "demo") {
    demoStore().proposals.push(proposal);
    return proposal;
  }

  await workspace.plane.query(
    `INSERT INTO proposals
       (id, vault_id, owner_id, token_id, actor_name, tool, target_item_id, payload_json, base_revision_id, status, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposed', ?, ?)`,
    [
      proposal.id,
      proposal.vaultId,
      proposal.ownerId,
      proposal.tokenId,
      proposal.actorName,
      proposal.tool,
      proposal.targetItemId,
      JSON.stringify(proposal.payload),
      proposal.baseRevisionId,
      proposal.createdAt,
      proposal.expiresAt,
    ],
  );
  await workspace.plane.query(
    `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
     VALUES (?, ?, ?, 'proposal.create', ?, ?, ?, ?)`,
    [
      `act_${crypto.randomUUID().replace(/-/g, "")}`,
      proposal.vaultId,
      proposal.ownerId,
      proposal.targetItemId ? "item" : "proposal",
      proposal.targetItemId ?? proposal.id,
      JSON.stringify({ proposalId: proposal.id, tool: proposal.tool }),
      now,
    ],
  );
  return proposal;
}

export interface ListProposalsOptions {
  status?: ProposalStatus;
  limit?: number;
  ownerId?: string;
}

export async function listProposals(
  ctx: RequestContext,
  options: ListProposalsOptions = {},
): Promise<ProposalSummary[]> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const ownerId =
    options.ownerId ??
    (ctx.actor?.type === "agent" ? (ctx.actor.ownerId ?? ctx.actor.id) : undefined);
  const status = options.status ?? "proposed";
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? 20)));
  const now = Date.now();

  if (workspace.mode === "demo") {
    return demoStore()
      .proposals.filter((proposal) => proposal.vaultId === "vault_default")
      .filter((proposal) => !ownerId || proposal.ownerId === ownerId)
      .filter((proposal) => proposal.status === status)
      .filter((proposal) => status !== "proposed" || proposal.expiresAt > now)
      .sort((left, right) => right.createdAt - left.createdAt)
      .slice(0, limit)
      .map((proposal) => {
        const target = proposal.targetItemId
          ? demoStore().items.find((item) => item.id === proposal.targetItemId)
          : null;
        return summarize(proposal, target?.title);
      });
  }

  const params: unknown[] = [workspace.selection.vaultId, status];
  let sql = `${PROPOSAL_SELECT} WHERE p.vault_id = ? AND p.status = ?`;
  if (status === "proposed") {
    sql += ` AND p.expires_at > ?`;
    params.push(now);
  }
  if (ownerId) {
    sql += ` AND p.owner_id = ?`;
    params.push(ownerId);
  }
  sql += ` ORDER BY p.created_at DESC LIMIT ?`;
  params.push(limit);

  const rows = await workspace.plane.query<ProposalRow>(sql, params);
  return rows.map((row) => summarize(rowToProposal(row), row.target_title));
}

export async function getProposal(
  ctx: RequestContext,
  proposalId: string,
  ownerId?: string,
): Promise<ProposalDetail | null> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const effectiveOwner =
    ownerId ?? (ctx.actor?.type === "agent" ? (ctx.actor.ownerId ?? ctx.actor.id) : undefined);

  if (workspace.mode === "demo") {
    const proposal = demoStore().proposals.find(
      (candidate) =>
        candidate.id === proposalId &&
        candidate.vaultId === "vault_default" &&
        (!effectiveOwner || candidate.ownerId === effectiveOwner),
    );
    if (!proposal) return null;
    const target = proposal.targetItemId
      ? demoStore().items.find((item) => item.id === proposal.targetItemId)
      : null;
    return proposalDetail(ctx, proposal, target?.title);
  }

  const params: unknown[] = [workspace.selection.vaultId, proposalId];
  let sql = `${PROPOSAL_SELECT} WHERE p.vault_id = ? AND p.id = ?`;
  if (effectiveOwner) {
    sql += ` AND p.owner_id = ?`;
    params.push(effectiveOwner);
  }
  sql += ` LIMIT 1`;
  const [row] = await workspace.plane.query<ProposalRow>(sql, params);
  if (!row) return null;
  return proposalDetail(ctx, rowToProposal(row), row.target_title);
}

export async function countPendingProposals(
  ctx: RequestContext,
  ownerId?: string,
): Promise<number> {
  const workspace = await getWorkspace(ctx);
  const effectiveOwner =
    ownerId ?? (ctx.actor?.type === "agent" ? (ctx.actor.ownerId ?? ctx.actor.id) : undefined);
  const now = Date.now();

  if (workspace.mode === "demo") {
    return demoStore().proposals.filter(
      (proposal) =>
        proposal.status === "proposed" &&
        proposal.expiresAt > now &&
        (!effectiveOwner || proposal.ownerId === effectiveOwner),
    ).length;
  }

  const params: unknown[] = [workspace.selection.vaultId, now];
  let sql = `SELECT COUNT(*) AS count FROM proposals
              WHERE vault_id = ? AND status = 'proposed' AND expires_at > ?`;
  if (effectiveOwner) {
    sql += ` AND owner_id = ?`;
    params.push(effectiveOwner);
  }
  const [row] = await workspace.plane.query<{ count: number }>(sql, params);
  return Number(row?.count ?? 0);
}

async function loadProposal(
  ctx: RequestContext,
  proposalId: string,
): Promise<{ workspace: Workspace; proposal: StoredProposal }> {
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "demo") {
    const proposal = demoStore().proposals.find(
      (candidate) => candidate.id === proposalId && candidate.vaultId === "vault_default",
    );
    if (!proposal) throw new ApiError(404, "proposal_not_found", "Proposal not found.");
    return { workspace, proposal };
  }

  const [row] = await workspace.plane.query<ProposalRow>(
    `${PROPOSAL_SELECT} WHERE p.vault_id = ? AND p.id = ? LIMIT 1`,
    [workspace.selection.vaultId, proposalId],
  );
  if (!row) throw new ApiError(404, "proposal_not_found", "Proposal not found.");
  return { workspace, proposal: rowToProposal(row) };
}

async function markProposal(
  workspace: Workspace,
  proposal: StoredProposal,
  status: ProposalStatus,
  update: {
    resultItemId?: string;
    resultRevisionId?: string;
    decidedBy?: string;
    decisionNote?: string;
  },
) {
  const now = Date.now();
  if (workspace.mode === "demo") {
    const stored = demoStore().proposals.find((candidate) => candidate.id === proposal.id);
    if (!stored || stored.status !== "proposed") {
      throw new ApiError(409, "proposal_already_decided", "This proposal was already decided.");
    }
    stored.status = status;
    stored.resultItemId = update.resultItemId ?? stored.resultItemId;
    stored.resultRevisionId = update.resultRevisionId ?? stored.resultRevisionId;
    stored.decidedBy = update.decidedBy ?? null;
    stored.decidedAt = now;
    stored.decisionNote = update.decisionNote ?? null;
    return;
  }

  await workspace.plane.query(
    `UPDATE proposals
        SET status = ?, result_item_id = ?, result_revision_id = ?, decided_by = ?, decided_at = ?, decision_note = ?
      WHERE vault_id = ? AND id = ? AND status = 'proposed'`,
    [
      status,
      update.resultItemId ?? proposal.resultItemId ?? null,
      update.resultRevisionId ?? proposal.resultRevisionId ?? null,
      update.decidedBy ?? null,
      now,
      update.decisionNote ?? null,
      workspace.selection.vaultId,
      proposal.id,
    ],
  );

  const [row] = await workspace.plane.query<{ status: string }>(
    `SELECT status FROM proposals WHERE vault_id = ? AND id = ? LIMIT 1`,
    [workspace.selection.vaultId, proposal.id],
  );
  if (!row || row.status !== status) {
    throw new ApiError(409, "proposal_already_decided", "This proposal was already decided.");
  }
}

async function recordApprovalActivity(
  workspace: Workspace,
  proposal: StoredProposal,
  viewerId: string,
  resultItemId: string,
  resultRevisionId?: string,
) {
  if (workspace.mode !== "live") return;
  await workspace.plane.query(
    `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
     VALUES (?, ?, ?, 'proposal.approve', 'proposal', ?, ?, ?)`,
    [
      `act_${crypto.randomUUID().replace(/-/g, "")}`,
      workspace.selection.vaultId,
      viewerId,
      proposal.id,
      JSON.stringify({
        proposalId: proposal.id,
        tool: proposal.tool,
        itemId: resultItemId,
        revisionId: resultRevisionId ?? null,
        proposedBy: proposal.ownerId,
      }),
      Date.now(),
    ],
  );
}

export async function approveProposal(
  ctx: RequestContext,
  proposalId: string,
): Promise<ProposalApproval> {
  if (ctx.actor?.type === "agent") {
    throw new ApiError(
      403,
      "agent_write_not_supported",
      "Only a signed-in human can approve a proposal.",
    );
  }
  const viewer = await requireViewer(ctx);
  const { workspace, proposal } = await loadProposal(ctx, proposalId);

  if (proposal.status === "applied" && proposal.resultItemId) {
    const detail = await proposalDetail(ctx, proposal);
    return {
      proposal: detail,
      itemId: proposal.resultItemId,
      revisionId: proposal.resultRevisionId ?? undefined,
    };
  }
  if (proposal.status !== "proposed") {
    throw new ApiError(409, "proposal_already_decided", "This proposal can no longer be applied.");
  }
  if (proposal.expiresAt <= Date.now()) {
    await markProposal(workspace, proposal, "expired", { decidedBy: viewer.id });
    throw new ApiError(409, "proposal_expired", "This proposal has expired.");
  }

  const metadata = {
    via: "proposal",
    proposalId: proposal.id,
    proposedBy: proposal.ownerId,
  };

  try {
    if (proposal.tool === "capture_note") {
      const item = await captureNote(
        ctx,
        {
          title: proposal.payload.title ?? "",
          content: proposal.payload.content ?? "",
          tags: proposal.payload.tags,
          collection: proposal.payload.collection,
        },
        {
          sourceType: "api",
          sourceLabel: `Approved proposal · ${proposal.actorName.replace(/^MCP · /, "")}`,
          changeSummary: "Approved agent proposal",
          action: "item.capture",
          metadata,
        },
      );
      const revisionId = item.currentRevisionId ?? item.revisions[0]?.id;
      await markProposal(workspace, proposal, "applied", {
        resultItemId: item.id,
        resultRevisionId: revisionId,
        decidedBy: viewer.id,
        decisionNote: proposal.payload.changeSummary,
      });
      await recordApprovalActivity(workspace, proposal, viewer.id, item.id, revisionId).catch(
        () => undefined,
      );
      return {
        proposal: await proposalDetail(ctx, {
          ...proposal,
          status: "applied",
          resultItemId: item.id,
          resultRevisionId: revisionId ?? null,
          decidedBy: viewer.id,
          decidedAt: Date.now(),
        }),
        itemId: item.id,
        revisionId,
      };
    }

    const targetItemId = proposal.targetItemId;
    if (!targetItemId) {
      throw new ApiError(409, "proposal_target_missing", "This proposal has no target item.");
    }
    const target = await getItem(ctx, targetItemId, { allowWorkspace: false });
    if (!target) {
      throw new ApiError(409, "proposal_target_missing", "The target item no longer exists.");
    }

    let item;
    if (proposal.tool === "update_content") {
      if (!target.content) {
        throw new ApiError(409, "item_not_text", "Only text items can be edited.");
      }
      item = await updateItemContent(ctx, targetItemId, proposal.payload.content ?? "", {
        expectedRevisionId: proposal.baseRevisionId ?? undefined,
        changeSummary: proposal.payload.changeSummary,
        metadata,
      });
    } else if (proposal.tool === "update_item") {
      item = await updateItemMetadata(
        ctx,
        targetItemId,
        {
          title: proposal.payload.title ?? target.title,
          tags: proposal.payload.tags ?? target.tags,
          collection:
            proposal.payload.collection === undefined
              ? (target.collection ?? null)
              : proposal.payload.collection,
        },
        {
          expectedRevisionId: proposal.baseRevisionId ?? undefined,
          metadata,
        },
      );
    } else {
      item = await restoreRevision(ctx, targetItemId, proposal.payload.revisionId ?? "", {
        expectedRevisionId: proposal.baseRevisionId ?? undefined,
        changeSummary: proposal.payload.changeSummary,
        metadata,
      });
    }

    const revisionId = item.currentRevisionId ?? item.revisions[0]?.id;
    await markProposal(workspace, proposal, "applied", {
      resultItemId: item.id,
      resultRevisionId: revisionId,
      decidedBy: viewer.id,
      decisionNote: proposal.payload.changeSummary,
    });
    await recordApprovalActivity(workspace, proposal, viewer.id, item.id, revisionId).catch(
      () => undefined,
    );

    return {
      proposal: await proposalDetail(ctx, {
        ...proposal,
        status: "applied",
        resultItemId: item.id,
        resultRevisionId: revisionId ?? null,
        decidedBy: viewer.id,
        decidedAt: Date.now(),
      }),
      itemId: item.id,
      revisionId,
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      await markProposal(workspace, proposal, "conflict", {
        decidedBy: viewer.id,
        decisionNote: error.message,
      }).catch(() => undefined);
    }
    throw error;
  }
}

export async function rejectProposal(
  ctx: RequestContext,
  proposalId: string,
  note?: string,
): Promise<ProposalDetail> {
  if (ctx.actor?.type === "agent") {
    throw new ApiError(
      403,
      "agent_write_not_supported",
      "Only a signed-in human can reject a proposal.",
    );
  }
  const viewer = await requireViewer(ctx);
  const { workspace, proposal } = await loadProposal(ctx, proposalId);
  if (proposal.status !== "proposed") {
    throw new ApiError(409, "proposal_already_decided", "This proposal was already decided.");
  }
  await markProposal(workspace, proposal, "rejected", {
    decidedBy: viewer.id,
    decisionNote: (note ?? "").trim().slice(0, 500) || undefined,
  });

  if (workspace.mode === "live") {
    await workspace.plane
      .query(
        `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
         VALUES (?, ?, ?, 'proposal.reject', 'proposal', ?, ?, ?)`,
        [
          `act_${crypto.randomUUID().replace(/-/g, "")}`,
          workspace.selection.vaultId,
          viewer.id,
          proposal.id,
          JSON.stringify({ proposalId: proposal.id, note: note ?? "" }),
          Date.now(),
        ],
      )
      .catch(() => undefined);
  }

  return proposalDetail(ctx, {
    ...proposal,
    status: "rejected",
    decidedBy: viewer.id,
    decidedAt: Date.now(),
    decisionNote: note ?? null,
  });
}
