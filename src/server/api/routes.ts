import { createRoute, z } from "@hono/zod-openapi";
import {
  apiErrorSchema,
  captureNoteInputSchema,
  collectionIdParamsSchema,
  collectionSchema,
  contextPackageSchema,
  contextQuerySchema,
  createCollectionInputSchema,
  healthResponseSchema,
  inboxJobSchema,
  itemDetailSchema,
  itemIdParamsSchema,
  itemRelationSchema,
  itemSummarySchema,
  listItemsQuerySchema,
  listProposalsQuerySchema,
  proposalApprovalSchema,
  proposalDetailSchema,
  proposalIdParamsSchema,
  proposalSummarySchema,
  rejectProposalInputSchema,
  relationsQuerySchema,
  revisionParamsSchema,
  searchQuerySchema,
  updateCollectionInputSchema,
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
  summary: "Processing jobs and recent items",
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

const exportErrorResponses = {
  ...errorResponses,
  413: {
    description: "Export is larger than 25MB",
    content: { "application/json": { schema: apiErrorSchema } },
  },
} as const;

export const exportItemRoute = createRoute({
  method: "get",
  path: "/api/v1/items/{itemId}/export",
  operationId: "exportItem",
  tags: ["exports"],
  summary: "Export one text item as Markdown",
  security: secured,
  request: { params: itemIdParamsSchema },
  responses: {
    200: {
      description: "Markdown file",
      content: { "text/markdown": { schema: z.string() } },
    },
    ...errorResponses,
    409: {
      description: "The item has no text body",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export const exportVaultRoute = createRoute({
  method: "get",
  path: "/api/v1/export",
  operationId: "exportVault",
  tags: ["exports"],
  summary: "Export the vault as a ZIP archive",
  security: secured,
  responses: {
    200: {
      description: "ZIP archive",
      content: { "application/zip": { schema: z.string().openapi({ format: "binary" }) } },
    },
    ...exportErrorResponses,
  },
});

export const listCollectionsRoute = createRoute({
  method: "get",
  path: "/api/v1/collections",
  operationId: "listCollections",
  tags: ["collections"],
  summary: "List collections with active item counts",
  security: secured,
  responses: {
    200: {
      description: "Collections",
      content: { "application/json": { schema: z.array(collectionSchema) } },
    },
    ...errorResponses,
  },
});

export const createCollectionRoute = createRoute({
  method: "post",
  path: "/api/v1/collections",
  operationId: "createCollection",
  tags: ["collections"],
  summary: "Create a collection",
  security: secured,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createCollectionInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Created collection",
      content: { "application/json": { schema: collectionSchema } },
    },
    ...errorResponses,
  },
});

export const updateCollectionRoute = createRoute({
  method: "patch",
  path: "/api/v1/collections/{collectionId}",
  operationId: "updateCollection",
  tags: ["collections"],
  summary: "Rename a collection or change its description",
  security: secured,
  request: {
    params: collectionIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateCollectionInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Updated collection",
      content: { "application/json": { schema: collectionSchema } },
    },
    ...errorResponses,
  },
});

export const deleteCollectionRoute = createRoute({
  method: "delete",
  path: "/api/v1/collections/{collectionId}",
  operationId: "deleteCollection",
  tags: ["collections"],
  summary: "Delete a collection; items stay in the library",
  security: secured,
  request: { params: collectionIdParamsSchema },
  responses: {
    204: { description: "Collection deleted" },
    ...errorResponses,
  },
});

export const listProposalsRoute = createRoute({
  method: "get",
  path: "/api/v1/proposals",
  operationId: "listProposals",
  tags: ["proposals"],
  summary: "List agent proposals; agents see only their own",
  security: secured,
  request: { query: listProposalsQuerySchema },
  responses: {
    200: {
      description: "Proposals",
      content: { "application/json": { schema: z.array(proposalSummarySchema) } },
    },
    ...errorResponses,
  },
});

export const getProposalRoute = createRoute({
  method: "get",
  path: "/api/v1/proposals/{proposalId}",
  operationId: "getProposal",
  tags: ["proposals"],
  summary: "Proposal detail with a before/after preview",
  security: secured,
  request: { params: proposalIdParamsSchema },
  responses: {
    200: {
      description: "Proposal",
      content: { "application/json": { schema: proposalDetailSchema } },
    },
    ...errorResponses,
  },
});

export const approveProposalRoute = createRoute({
  method: "post",
  path: "/api/v1/proposals/{proposalId}/approve",
  operationId: "approveProposal",
  tags: ["proposals"],
  summary: "Approve a proposal and append the revision (cookie only)",
  security: [{ cookieAuth: [] }],
  request: { params: proposalIdParamsSchema },
  responses: {
    200: {
      description: "Applied proposal",
      content: { "application/json": { schema: proposalApprovalSchema } },
    },
    ...errorResponses,
  },
});

export const rejectProposalRoute = createRoute({
  method: "post",
  path: "/api/v1/proposals/{proposalId}/reject",
  operationId: "rejectProposal",
  tags: ["proposals"],
  summary: "Reject a proposal (cookie only)",
  security: [{ cookieAuth: [] }],
  request: {
    params: proposalIdParamsSchema,
    body: {
      required: false,
      content: { "application/json": { schema: rejectProposalInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Rejected proposal",
      content: { "application/json": { schema: proposalDetailSchema } },
    },
    ...errorResponses,
  },
});

export const apiRouteDefinitions = [
  healthRoute,
  listItemsRoute,
  listCollectionsRoute,
  exportItemRoute,
  exportVaultRoute,
  createCollectionRoute,
  updateCollectionRoute,
  deleteCollectionRoute,
  getItemRoute,
  searchItemsRoute,
  getContextRoute,
  getItemRelationsRoute,
  getInboxRoute,
  getStatsRoute,
  listProposalsRoute,
  getProposalRoute,
  approveProposalRoute,
  rejectProposalRoute,
  captureNoteRoute,
  updateMetadataRoute,
  updateContentRoute,
  restoreRevisionRoute,
  uploadFileRoute,
  getBlobRoute,
];
