import type { AgentScope, ItemDetail } from "@/lib/types";
import type { RequestContext, RequestActor } from "../context";
import { normalizeTagNames } from "../db/taxonomy";
import { ApiError } from "../errors";
import { sha256Hex } from "../live";
import { requireViewer } from "../session";
import { getWorkspace } from "../workspace";
import {
  assertWriteContent,
  normalizeChangeSummary,
  normalizeCollection,
  normalizeTitle,
  MAX_TAGS,
  WRITES_PER_HOUR,
} from "../agent/limits";
import {
  normalizeClientRequestId,
  readIdempotentResult,
  idempotencyKey,
  writeIdempotentResult,
} from "../agent/idempotency";
import { checkAgentRateLimit } from "../agent/rate-limit";
import { agentWritePolicy } from "../agent/types";
import {
  captureNote,
  getItem,
  restoreRevision,
  updateItemContent,
  updateItemMetadata,
} from "./items";
import { createProposal } from "./proposals";

export interface AgentWriteResult {
  status: "applied" | "proposed";
  itemId?: string;
  revisionId?: string;
  currentRevisionId?: string;
  contentHash?: string;
  proposalId?: string;
  baseRevisionId?: string;
  requiresReview: boolean;
  deduplicated?: boolean;
  title?: string;
  kind?: string;
  zone?: string;
  tags?: string[];
  collection?: string | null;
  createdAt?: number;
  source?: { type: string; label: string; uri?: string };
}

export interface AgentCaptureInput {
  title?: string;
  content: string;
  tags?: string[];
  collection?: string | null;
  clientRequestId?: string;
}

export interface AgentUpdateContentInput {
  itemId: string;
  content: string;
  changeSummary?: string;
  expectedRevisionId?: string;
  clientRequestId?: string;
}

export interface AgentUpdateItemInput {
  itemId: string;
  title?: string;
  tags?: string[];
  collection?: string | null;
  expectedRevisionId?: string;
  clientRequestId?: string;
}

export interface AgentRestoreInput {
  itemId: string;
  revisionId: string;
  changeSummary?: string;
  expectedRevisionId?: string;
  clientRequestId?: string;
}

function agentActor(ctx: RequestContext): RequestActor {
  const actor = ctx.actor;
  if (!actor || actor.type !== "agent") {
    throw new ApiError(403, "agent_required", "This operation requires an agent token.");
  }
  return actor;
}

function ownerOf(actor: RequestActor) {
  return actor.ownerId ?? actor.id;
}

function currentRevisionId(item: ItemDetail) {
  return item.currentRevisionId ?? item.revisions[0]?.id;
}

function assertExpectedRevision(item: ItemDetail, expectedRevisionId?: string) {
  if (expectedRevisionId === undefined) return;
  const current = currentRevisionId(item);
  if (current !== expectedRevisionId) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: current,
    });
  }
}

function insufficientScope(required: AgentScope[]): never {
  throw new ApiError(
    403,
    "insufficient_scope",
    `This agent token needs one of: ${required.join(", ")}.`,
    { required },
  );
}

function sourceLabel(name: string) {
  return `MCP · ${name.replace(/^MCP · /, "")}`.slice(0, 80);
}

function writeMetadata(actor: RequestActor, ownerId: string, clientRequestId?: string) {
  return {
    via: "mcp",
    tokenId: actor.tokenId,
    ownerId,
    ...(clientRequestId ? { clientRequestId } : {}),
  };
}

function directCaptureResult(item: ItemDetail, contentHash: string): AgentWriteResult {
  return {
    status: "applied",
    itemId: item.id,
    revisionId: currentRevisionId(item),
    currentRevisionId: currentRevisionId(item),
    contentHash,
    requiresReview: false,
    title: item.title,
    kind: item.kind,
    zone: item.zone,
    tags: item.tags,
    collection: item.collection ?? null,
    createdAt: item.createdAt,
    source: item.source,
  };
}

function directUpdateResult(item: ItemDetail, contentHash?: string): AgentWriteResult {
  return {
    status: "applied",
    itemId: item.id,
    revisionId: currentRevisionId(item),
    currentRevisionId: currentRevisionId(item),
    contentHash,
    requiresReview: false,
    title: item.title,
    kind: item.kind,
    zone: item.zone,
    tags: item.tags,
    collection: item.collection ?? null,
    createdAt: item.createdAt,
  };
}

async function replay<T extends AgentWriteResult>(
  ownerId: string,
  tool: string,
  clientRequestId: string | undefined,
): Promise<T | null> {
  if (!clientRequestId) return null;
  const stored = await readIdempotentResult(idempotencyKey(ownerId, tool, clientRequestId));
  if (!stored) return null;
  return { ...(stored as unknown as T), deduplicated: true };
}

async function remember(
  ownerId: string,
  tool: string,
  clientRequestId: string | undefined,
  result: AgentWriteResult,
) {
  if (!clientRequestId) return;
  await writeIdempotentResult(
    idempotencyKey(ownerId, tool, clientRequestId),
    result as unknown as Record<string, unknown>,
  );
}

export async function captureAgentNote(
  ctx: RequestContext,
  input: AgentCaptureInput,
): Promise<AgentWriteResult> {
  const actor = agentActor(ctx);
  await requireViewer(ctx);
  const ownerId = ownerOf(actor);
  const scopes = actor.scopes;
  const policy = scopes.includes("capture:create") ? "direct" : agentWritePolicy(scopes);
  if (policy === "none") {
    insufficientScope(["capture:create", "vault:propose", "vault:write"]);
  }

  assertWriteContent(input.content);
  const title = normalizeTitle(input.title);
  const tags = normalizeTagNames(input.tags).slice(0, MAX_TAGS);
  const collection = normalizeCollection(input.collection);
  const clientRequestId = normalizeClientRequestId(input.clientRequestId);

  const replayed = await replay<AgentWriteResult>(ownerId, "capture_note", clientRequestId);
  if (replayed) return replayed;

  await checkAgentRateLimit(ownerId, "write", WRITES_PER_HOUR, 60 * 60);

  if (policy === "review") {
    const proposal = await createProposal(ctx, {
      tool: "capture_note",
      payload: { title, content: input.content, tags, collection },
      ownerId,
      tokenId: actor.tokenId ?? actor.id,
      actorName: actor.name,
    });
    const result: AgentWriteResult = {
      status: "proposed",
      proposalId: proposal.id,
      requiresReview: true,
      title: title || "Untitled note",
      tags,
      collection,
    };
    await remember(ownerId, "capture_note", clientRequestId, result);
    return result;
  }

  const metadata = writeMetadata(actor, ownerId, clientRequestId);
  const item = await captureNote(
    ctx,
    { title, content: input.content, tags, collection },
    {
      sourceType: "api",
      sourceLabel: sourceLabel(actor.name),
      changeSummary: "Captured via MCP",
      action: "item.capture",
      metadata,
    },
  );
  const contentHash = await sha256Hex(input.content);
  const result = directCaptureResult(item, contentHash);
  await remember(ownerId, "capture_note", clientRequestId, result);
  return result;
}

export async function updateAgentContent(
  ctx: RequestContext,
  input: AgentUpdateContentInput,
): Promise<AgentWriteResult> {
  const actor = agentActor(ctx);
  await requireViewer(ctx);
  const ownerId = ownerOf(actor);
  const policy = agentWritePolicy(actor.scopes);
  if (policy === "none") {
    insufficientScope(["vault:propose", "vault:write"]);
  }

  assertWriteContent(input.content);
  const clientRequestId = normalizeClientRequestId(input.clientRequestId);
  const replayed = await replay<AgentWriteResult>(ownerId, "update_content", clientRequestId);
  if (replayed) return replayed;

  const item = await getItem(ctx, input.itemId, { allowWorkspace: false });
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
  if (!item.content) throw new ApiError(409, "item_not_text", "Only text items can be edited.");
  assertExpectedRevision(item, input.expectedRevisionId);

  await checkAgentRateLimit(ownerId, "write", WRITES_PER_HOUR, 60 * 60);

  if (policy === "review") {
    const baseRevisionId = input.expectedRevisionId ?? currentRevisionId(item);
    const proposal = await createProposal(ctx, {
      tool: "update_content",
      targetItemId: item.id,
      payload: {
        content: input.content,
        changeSummary: normalizeChangeSummary(input.changeSummary, "Edited via MCP"),
      },
      baseRevisionId,
      ownerId,
      tokenId: actor.tokenId ?? actor.id,
      actorName: actor.name,
    });
    const result: AgentWriteResult = {
      status: "proposed",
      itemId: item.id,
      proposalId: proposal.id,
      baseRevisionId,
      requiresReview: true,
    };
    await remember(ownerId, "update_content", clientRequestId, result);
    return result;
  }

  const metadata = writeMetadata(actor, ownerId, clientRequestId);
  const updated = await updateItemContent(ctx, item.id, input.content, {
    expectedRevisionId: input.expectedRevisionId,
    changeSummary: normalizeChangeSummary(input.changeSummary, "Edited via MCP"),
    metadata,
  });
  const result = directUpdateResult(updated, await sha256Hex(input.content));
  await remember(ownerId, "update_content", clientRequestId, result);
  return result;
}

export async function updateAgentItem(
  ctx: RequestContext,
  input: AgentUpdateItemInput,
): Promise<AgentWriteResult> {
  const actor = agentActor(ctx);
  await requireViewer(ctx);
  const ownerId = ownerOf(actor);
  const policy = agentWritePolicy(actor.scopes);
  if (policy === "none") {
    insufficientScope(["vault:propose", "vault:write"]);
  }
  if (input.title === undefined && input.tags === undefined && input.collection === undefined) {
    throw new ApiError(400, "invalid_update", "Provide title, tags, or collection.");
  }

  const clientRequestId = normalizeClientRequestId(input.clientRequestId);
  const replayed = await replay<AgentWriteResult>(ownerId, "update_item", clientRequestId);
  if (replayed) return replayed;

  const item = await getItem(ctx, input.itemId, { allowWorkspace: false });
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
  assertExpectedRevision(item, input.expectedRevisionId);

  await checkAgentRateLimit(ownerId, "write", WRITES_PER_HOUR, 60 * 60);

  const title = input.title === undefined ? undefined : normalizeTitle(input.title);
  if (input.title !== undefined && !title) {
    throw new ApiError(400, "invalid_title", "Title cannot be empty.");
  }
  const tags =
    input.tags === undefined ? undefined : normalizeTagNames(input.tags).slice(0, MAX_TAGS);
  const collection =
    input.collection === undefined ? undefined : normalizeCollection(input.collection);
  const baseRevisionId = input.expectedRevisionId ?? currentRevisionId(item);

  if (policy === "review") {
    const proposal = await createProposal(ctx, {
      tool: "update_item",
      targetItemId: item.id,
      payload: {
        ...(title === undefined ? {} : { title }),
        ...(tags === undefined ? {} : { tags }),
        ...(collection === undefined ? {} : { collection }),
      },
      baseRevisionId,
      ownerId,
      tokenId: actor.tokenId ?? actor.id,
      actorName: actor.name,
    });
    const result: AgentWriteResult = {
      status: "proposed",
      itemId: item.id,
      proposalId: proposal.id,
      baseRevisionId,
      requiresReview: true,
      title: title ?? item.title,
      tags: tags ?? item.tags,
      collection: collection === undefined ? (item.collection ?? null) : collection,
    };
    await remember(ownerId, "update_item", clientRequestId, result);
    return result;
  }

  const metadata = writeMetadata(actor, ownerId, clientRequestId);
  const updated = await updateItemMetadata(
    ctx,
    item.id,
    {
      title: title ?? item.title,
      tags: tags ?? item.tags,
      collection: collection === undefined ? (item.collection ?? null) : collection,
    },
    {
      expectedRevisionId: input.expectedRevisionId,
      metadata,
    },
  );
  const result = directUpdateResult(updated);
  await remember(ownerId, "update_item", clientRequestId, result);
  return result;
}

export async function restoreAgentRevision(
  ctx: RequestContext,
  input: AgentRestoreInput,
): Promise<AgentWriteResult> {
  const actor = agentActor(ctx);
  await requireViewer(ctx);
  const ownerId = ownerOf(actor);
  const policy = agentWritePolicy(actor.scopes);
  if (policy === "none") {
    insufficientScope(["vault:propose", "vault:write"]);
  }

  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "demo") {
    throw new ApiError(409, "demo_read_only", "Revision restore needs the live D1 workspace.");
  }

  const clientRequestId = normalizeClientRequestId(input.clientRequestId);
  const replayed = await replay<AgentWriteResult>(ownerId, "restore_revision", clientRequestId);
  if (replayed) return replayed;

  const item = await getItem(ctx, input.itemId, { allowWorkspace: false });
  if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
  if (!item.revisions.some((revision) => revision.id === input.revisionId)) {
    throw new ApiError(404, "revision_not_found", "Revision not found.");
  }
  assertExpectedRevision(item, input.expectedRevisionId);

  await checkAgentRateLimit(ownerId, "write", WRITES_PER_HOUR, 60 * 60);

  const baseRevisionId = input.expectedRevisionId ?? currentRevisionId(item);
  const summary = normalizeChangeSummary(
    input.changeSummary,
    `Restored ${input.revisionId.slice(0, 12)} via MCP`,
  );

  if (policy === "review") {
    const proposal = await createProposal(ctx, {
      tool: "restore_revision",
      targetItemId: item.id,
      payload: { revisionId: input.revisionId, changeSummary: summary },
      baseRevisionId,
      ownerId,
      tokenId: actor.tokenId ?? actor.id,
      actorName: actor.name,
    });
    const result: AgentWriteResult = {
      status: "proposed",
      itemId: item.id,
      proposalId: proposal.id,
      baseRevisionId,
      requiresReview: true,
    };
    await remember(ownerId, "restore_revision", clientRequestId, result);
    return result;
  }

  const metadata = writeMetadata(actor, ownerId, clientRequestId);
  const updated = await restoreRevision(ctx, item.id, input.revisionId, {
    expectedRevisionId: input.expectedRevisionId,
    changeSummary: summary,
    metadata,
  });
  const result = directUpdateResult(updated);
  await remember(ownerId, "restore_revision", clientRequestId, result);
  return result;
}
