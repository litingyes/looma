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
import { getBlob } from "../services/blobs";
import { uploadFile } from "../services/uploads";
import { apiRequestContext } from "./context";
import {
  captureNoteRoute,
  getBlobRoute,
  getContextRoute,
  getInboxRoute,
  getItemRelationsRoute,
  getItemRoute,
  getStatsRoute,
  healthRoute,
  listItemsRoute,
  restoreRevisionRoute,
  searchItemsRoute,
  updateContentRoute,
  updateMetadataRoute,
  uploadFileRoute,
} from "./routes";
import type { ApiEnv } from "./types";

export function registerApiRoutes(app: OpenAPIHono<ApiEnv>) {
  app.openapi(healthRoute, (c) => c.json({ ok: true }, 200));

  const agentZones = (c: Context<ApiEnv>) => (c.get("agent") ? { zones: AGENT_ZONES } : {});

  app.openapi(listItemsRoute, async (c) => {
    const { limit } = c.req.valid("query");
    const items = await listItems(apiRequestContext(c), limit, agentZones(c));
    return c.json(items, 200);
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
