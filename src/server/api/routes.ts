import { createRoute, z } from "@hono/zod-openapi";
import {
  apiErrorSchema,
  captureNoteInputSchema,
  contextPackageSchema,
  contextQuerySchema,
  healthResponseSchema,
  inboxJobSchema,
  itemDetailSchema,
  itemIdParamsSchema,
  itemRelationSchema,
  itemSummarySchema,
  listItemsQuerySchema,
  relationsQuerySchema,
  revisionParamsSchema,
  searchQuerySchema,
  updateContentInputSchema,
  updateMetadataInputSchema,
  uploadResponseSchema,
  vaultStatsSchema,
} from "./schemas";

const errorResponses = {
  400: {
    description: "Invalid request",
    content: { "application/json": { schema: apiErrorSchema } },
  },
  401: {
    description: "Authentication required",
    content: { "application/json": { schema: apiErrorSchema } },
  },
  403: {
    description: "Agent scope is not sufficient",
    content: { "application/json": { schema: apiErrorSchema } },
  },
  404: {
    description: "Resource not found",
    content: { "application/json": { schema: apiErrorSchema } },
  },
  409: {
    description: "Workspace is not ready",
    content: { "application/json": { schema: apiErrorSchema } },
  },
  500: {
    description: "Server error",
    content: { "application/json": { schema: apiErrorSchema } },
  },
} as const;

const secured: Array<{ [name: string]: string[] }> = [{ cookieAuth: [] }, { bearerAuth: [] }];

export const healthRoute = createRoute({
  method: "get",
  path: "/api/v1/health",
  operationId: "health",
  tags: ["system"],
  summary: "Health check",
  responses: {
    200: {
      description: "Service is up",
      content: { "application/json": { schema: healthResponseSchema } },
    },
  },
});

export const listItemsRoute = createRoute({
  method: "get",
  path: "/api/v1/items",
  operationId: "listItems",
  tags: ["items"],
  summary: "List active items",
  security: secured,
  request: { query: listItemsQuerySchema },
  responses: {
    200: {
      description: "Item summaries",
      content: { "application/json": { schema: z.array(itemSummarySchema) } },
    },
    ...errorResponses,
  },
});

export const getItemRoute = createRoute({
  method: "get",
  path: "/api/v1/items/{itemId}",
  operationId: "getItem",
  tags: ["items"],
  summary: "Get one item with revisions and relations",
  security: secured,
  request: { params: itemIdParamsSchema },
  responses: {
    200: {
      description: "Item detail",
      content: { "application/json": { schema: itemDetailSchema } },
    },
    ...errorResponses,
  },
});

export const searchItemsRoute = createRoute({
  method: "get",
  path: "/api/v1/search",
  operationId: "searchItems",
  tags: ["search"],
  summary: "Search titles, content and tags",
  security: secured,
  request: { query: searchQuerySchema },
  responses: {
    200: {
      description: "Search result",
      content: {
        "application/json": {
          schema: z.object({
            query: z.string(),
            items: z.array(itemSummarySchema),
          }),
        },
      },
    },
    ...errorResponses,
  },
});

export const getContextRoute = createRoute({
  method: "get",
  path: "/api/v1/context",
  operationId: "getContext",
  tags: ["search"],
  summary: "Assemble a citation-rich context package",
  security: secured,
  request: { query: contextQuerySchema },
  responses: {
    200: {
      description: "Context package",
      content: { "application/json": { schema: contextPackageSchema } },
    },
    ...errorResponses,
  },
});

export const getItemRelationsRoute = createRoute({
  method: "get",
  path: "/api/v1/items/{itemId}/relations",
  operationId: "getItemRelations",
  tags: ["items"],
  summary: "List accepted incoming and outgoing relations",
  security: secured,
  request: { params: itemIdParamsSchema, query: relationsQuerySchema },
  responses: {
    200: {
      description: "Accepted relations",
      content: { "application/json": { schema: z.array(itemRelationSchema) } },
    },
    ...errorResponses,
  },
});

export const getInboxRoute = createRoute({
  method: "get",
  path: "/api/v1/inbox",
  operationId: "getInbox",
  tags: ["inbox"],
  summary: "Processing jobs and recent captures",
  security: secured,
  responses: {
    200: {
      description: "Inbox payload",
      content: {
        "application/json": {
          schema: z.object({
            jobs: z.array(inboxJobSchema),
            recent: z.array(itemSummarySchema),
          }),
        },
      },
    },
    ...errorResponses,
  },
});

export const getStatsRoute = createRoute({
  method: "get",
  path: "/api/v1/stats",
  operationId: "getStats",
  tags: ["stats"],
  summary: "Vault counters",
  security: secured,
  responses: {
    200: {
      description: "Vault stats",
      content: { "application/json": { schema: vaultStatsSchema } },
    },
    ...errorResponses,
  },
});

export const captureNoteRoute = createRoute({
  method: "post",
  path: "/api/v1/items",
  operationId: "captureNote",
  tags: ["items"],
  summary: "Create a markdown note",
  security: secured,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: captureNoteInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Created item",
      content: { "application/json": { schema: itemDetailSchema } },
    },
    ...errorResponses,
  },
});

export const updateMetadataRoute = createRoute({
  method: "patch",
  path: "/api/v1/items/{itemId}",
  operationId: "updateItemMetadata",
  tags: ["items"],
  summary: "Update title, tags and collection",
  security: secured,
  request: {
    params: itemIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateMetadataInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Updated item",
      content: { "application/json": { schema: itemDetailSchema } },
    },
    ...errorResponses,
  },
});

export const updateContentRoute = createRoute({
  method: "put",
  path: "/api/v1/items/{itemId}/content",
  operationId: "updateItemContent",
  tags: ["items"],
  summary: "Append a new revision",
  security: secured,
  request: {
    params: itemIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateContentInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Updated item",
      content: { "application/json": { schema: itemDetailSchema } },
    },
    ...errorResponses,
  },
});

export const restoreRevisionRoute = createRoute({
  method: "post",
  path: "/api/v1/items/{itemId}/revisions/{revisionId}/restore",
  operationId: "restoreItemRevision",
  tags: ["items"],
  summary: "Restore an older revision",
  security: secured,
  request: { params: revisionParamsSchema },
  responses: {
    200: {
      description: "Updated item",
      content: { "application/json": { schema: itemDetailSchema } },
    },
    ...errorResponses,
  },
});

export const uploadFileRoute = createRoute({
  method: "post",
  path: "/api/v1/uploads",
  operationId: "uploadFile",
  tags: ["uploads"],
  summary: "Upload a file to R2 and create an item",
  security: secured,
  request: {
    body: {
      required: true,
      content: {
        "multipart/form-data": {
          schema: z.object({
            file: z.custom<File>().openapi({ type: "string", format: "binary" }),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: "Created item reference",
      content: { "application/json": { schema: uploadResponseSchema } },
    },
    ...errorResponses,
  },
});

export const getBlobRoute = createRoute({
  method: "get",
  path: "/api/v1/items/{itemId}/blob",
  operationId: "getItemBlob",
  tags: ["items"],
  summary: "Download the current binary revision",
  security: secured,
  request: { params: itemIdParamsSchema },
  responses: {
    200: {
      description: "Binary content",
      content: {
        "application/octet-stream": {
          schema: z.string().openapi({ format: "binary" }),
        },
      },
    },
    ...errorResponses,
  },
});

export const apiRouteDefinitions = [
  healthRoute,
  listItemsRoute,
  getItemRoute,
  searchItemsRoute,
  getContextRoute,
  getItemRelationsRoute,
  getInboxRoute,
  getStatsRoute,
  captureNoteRoute,
  updateMetadataRoute,
  updateContentRoute,
  restoreRevisionRoute,
  uploadFileRoute,
  getBlobRoute,
];
