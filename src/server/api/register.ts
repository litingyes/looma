import type { OpenAPIHono } from "@hono/zod-openapi";
import { ApiError } from "../errors";
import {
  captureNote,
  getInbox,
  getItem,
  getStats,
  listItems,
  restoreRevision,
  searchItems,
  updateItemContent,
  updateItemMetadata,
} from "../services/items";
import { getBlob } from "../services/blobs";
import { uploadFile } from "../services/uploads";
import { honoRequestContext } from "./context";
import {
  captureNoteRoute,
  getBlobRoute,
  getInboxRoute,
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

  app.openapi(listItemsRoute, async (c) => {
    const { limit } = c.req.valid("query");
    const items = await listItems(honoRequestContext(c), limit);
    return c.json(items, 200);
  });

  app.openapi(getItemRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const item = await getItem(honoRequestContext(c), itemId);
    if (!item) throw new ApiError(404, "item_not_found", "Item not found.");
    return c.json(item, 200);
  });

  app.openapi(searchItemsRoute, async (c) => {
    const { q } = c.req.valid("query");
    const result = await searchItems(honoRequestContext(c), q ?? "");
    return c.json(result, 200);
  });

  app.openapi(getInboxRoute, async (c) => c.json(await getInbox(honoRequestContext(c)), 200));

  app.openapi(getStatsRoute, async (c) => c.json(await getStats(honoRequestContext(c)), 200));

  app.openapi(captureNoteRoute, async (c) => {
    const input = c.req.valid("json");
    const item = await captureNote(honoRequestContext(c), input);
    return c.json(item, 201);
  });

  app.openapi(updateMetadataRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const input = c.req.valid("json");
    const item = await updateItemMetadata(honoRequestContext(c), itemId, input);
    return c.json(item, 200);
  });

  app.openapi(updateContentRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    const { content } = c.req.valid("json");
    const item = await updateItemContent(honoRequestContext(c), itemId, content);
    return c.json(item, 200);
  });

  app.openapi(restoreRevisionRoute, async (c) => {
    const { itemId, revisionId } = c.req.valid("param");
    const item = await restoreRevision(honoRequestContext(c), itemId, revisionId);
    return c.json(item, 200);
  });

  app.openapi(uploadFileRoute, async (c) => {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new ApiError(400, "missing_file", "Missing file.");
    }
    const result = await uploadFile(honoRequestContext(c), file);
    return c.json(result, 201);
  });

  app.openapi(getBlobRoute, async (c) => {
    const { itemId } = c.req.valid("param");
    return getBlob(honoRequestContext(c), itemId);
  });
}
