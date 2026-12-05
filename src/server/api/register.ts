import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { ApiError } from "../errors";
import {
  captureNote,
  getInbox,
  getItem,
  getItemRelations,
  getStats,
  listItems,
  restoreRevision,
  searchItems,
  updateItemContent,
  updateItemMetadata,
} from "../services/items";
import { AGENT_ZONES, getAgentContext } from "../services/agent";
import {
  createCollection,
  deleteCollection,
  listCollections,
  updateCollection,
} from "../services/collections";
import { getBlob } from "../services/blobs";
import { uploadFile } from "../services/uploads";
import { approveProposal, getProposal, listProposals, rejectProposal } from "../services/proposals";
import {
  exportVault,
  formatItemMarkdown,
  isExportableItem,
  itemExportFilename,
} from "../export/service";
import { apiRequestContext } from "./context";
import {
  approveProposalRoute,
  captureNoteRoute,
  createCollectionRoute,
  deleteCollectionRoute,
  exportItemRoute,
  exportVaultRoute,
  getBlobRoute,
  getContextRoute,
  getInboxRoute,
  getItemRelationsRoute,
  getItemRoute,
  getProposalRoute,
  getStatsRoute,
  healthRoute,
  listProposalsRoute,
  listCollectionsRoute,
  listItemsRoute,
  restoreRevisionRoute,
  rejectProposalRoute,
  searchItemsRoute,
  updateCollectionRoute,
  updateContentRoute,
  updateMetadataRoute,
  uploadFileRoute,
} from "./routes";
import type { ApiEnv } from "./types";

export function registerApiRoutes(app: OpenAPIHono<ApiEnv>) {
  app.openapi(healthRoute, (c) => c.json({ ok: true }, 200));

  const agentZones = (c: Context<ApiEnv>) => (c.get("agent") ? { zones: AGENT_ZONES } : {});

  app.openapi(listItemsRoute, async (c) => {
    const { limit, collectionId } = c.req.valid("query");
    const items = await listItems(apiRequestContext(c), limit, {
      ...agentZones(c),
      collectionId,
    });
    return c.json(items, 200);
  });

  app.openapi(exportItemRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const item = await getItem(apiRequestContext(c), itemId, { allowWorkspace: false });
    if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
    if (!isExportableItem(item)) {
      throw new ApiError(409, "item_not_text", "Only items with a text body can be exported.");
    }

    return new Response(formatItemMarkdown(item), {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(itemExportFilename(item))}`,
        "cache-control": "private, no-store",
      },
    });
  });

  app.openapi(exportVaultRoute, async (c) => {
    const archive = await exportVault(apiRequestContext(c));
    const body = archive.zip.buffer.slice(
      archive.zip.byteOffset,
      archive.zip.byteOffset + archive.zip.byteLength,
    ) as ArrayBuffer;

    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(archive.filename)}`,
        "content-length": String(archive.zip.byteLength),
        "cache-control": "private, no-store",
      },
    });
  });

  app.openapi(listCollectionsRoute, async (c) =>
    c.json(await listCollections(apiRequestContext(c), agentZones(c)), 200),
  );

  app.openapi(createCollectionRoute, async (c) => {
    const input = c.req.valid("json");
    return c.json(await createCollection(apiRequestContext(c), input), 201);
  });

  app.openapi(updateCollectionRoute, async (c) => {
    const { collectionId } = c.req.valid("param");
    const input = c.req.valid("json");
    return c.json(await updateCollection(apiRequestContext(c), collectionId, input), 200);
  });

  app.openapi(deleteCollectionRoute, async (c) => {
    const { collectionId } = c.req.valid("param");
    await deleteCollection(apiRequestContext(c), collectionId);
    return c.body(null, 204);
  });

  app.openapi(getItemRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const item = await getItem(apiRequestContext(c), itemId, {
      allowWorkspace: !c.get("agent"),
    });
    if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
    return c.json(item, 200);
  });

  app.openapi(searchItemsRoute, async (c) => {
    const { q } = c.req.valid("query");
    const result = await searchItems(apiRequestContext(c), q ?? "", agentZones(c));
    return c.json(result, 200);
  });

  app.openapi(getContextRoute, async (c) => {
    const { q, maxTokens } = c.req.valid("query");
    const context = await getAgentContext(apiRequestContext(c), {
      query: q ?? "",
      maxTokens,
    });
    return c.json(context, 200);
  });

  app.openapi(getItemRelationsRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const { direction } = c.req.valid("query");
    const relations = await getItemRelations(apiRequestContext(c), itemId, direction ?? "both");
    return c.json(relations, 200);
  });

  app.openapi(getInboxRoute, async (c) =>
    c.json(await getInbox(apiRequestContext(c), agentZones(c)), 200),
  );

  app.openapi(getStatsRoute, async (c) =>
    c.json(await getStats(apiRequestContext(c), agentZones(c)), 200),
  );

  app.openapi(listProposalsRoute, async (c) => {
    const { status, limit } = c.req.valid("query");
    const agent = c.get("agent");
    const proposals = await listProposals(apiRequestContext(c), {
      status,
      limit,
      ownerId: agent?.ownerId,
    });
    return c.json(proposals, 200);
  });

  app.openapi(getProposalRoute, async (c) => {
    const { proposalId } = c.req.valid("param");
    const agent = c.get("agent");
    const proposal = await getProposal(apiRequestContext(c), proposalId, agent?.ownerId);
    if (!proposal) throw new ApiError(404, "proposal_not_found", "Proposal not found.");
    return c.json(proposal, 200);
  });

  app.openapi(approveProposalRoute, async (c) => {
    const { proposalId } = c.req.valid("param");
    const approval = await approveProposal(apiRequestContext(c), proposalId);
    return c.json(approval, 200);
  });

  app.openapi(rejectProposalRoute, async (c) => {
    const { proposalId } = c.req.valid("param");
    const input = c.req.valid("json");
    const proposal = await rejectProposal(apiRequestContext(c), proposalId, input?.note);
    return c.json(proposal, 200);
  });

  app.openapi(captureNoteRoute, async (c) => {
    const input = c.req.valid("json");
    const item = await captureNote(apiRequestContext(c), input);
    return c.json(item, 201);
  });

  app.openapi(updateMetadataRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const input = c.req.valid("json");
    const item = await updateItemMetadata(apiRequestContext(c), itemId, input);
    return c.json(item, 200);
  });

  app.openapi(updateContentRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const { content } = c.req.valid("json");
    const item = await updateItemContent(apiRequestContext(c), itemId, content);
    return c.json(item, 200);
  });

  app.openapi(restoreRevisionRoute, async (c) => {
    const { itemId, revisionId } = c.req.valid("param");
    const item = await restoreRevision(apiRequestContext(c), itemId, revisionId);
    return c.json(item, 200);
  });

  app.openapi(uploadFileRoute, async (c) => {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new ApiError(400, "missing_file", "Missing file.");
    }
    const result = await uploadFile(apiRequestContext(c), file);
    return c.json(result, 201);
  });

  app.openapi(getBlobRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    return getBlob(apiRequestContext(c), itemId);
  });
}
