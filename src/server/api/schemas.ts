import { z } from "@hono/zod-openapi";
import type {
  Collection,
  ContextPackage,
  InboxJob,
  ItemDetail,
  ItemRelation,
  ItemSummary,
  ProposalApproval,
  ProposalDetail,
  ProposalPreview,
  ProposalSummary,
  RevisionSummary,
  SourceRef,
  VaultStats,
  Viewer,
} from "@/lib/types";

export const itemKindSchema = z.enum(["note", "webpage", "document", "image", "dataset"]);
export const zoneSchema = z.enum(["archive", "library", "workspace"]);
export const itemStatusSchema = z.enum(["active", "archived", "deleted"]);
export const processingStateSchema = z.enum(["ready", "processing", "failed"]);
export const revisionChangeTypeSchema = z.enum(["create", "update", "append", "import", "restore"]);
export const revisionFormatSchema = z.enum(["text/markdown", "application/json", "text/plain"]);

export const sourceRefSchema = z
  .object({
    type: z.enum(["manual", "browser_capture", "file_upload", "api"]),
    label: z.string(),
    uri: z.string().optional(),
  })
  .openapi("SourceRef") satisfies z.ZodType<SourceRef>;

export const revisionSummarySchema = z
  .object({
    id: z.string(),
    createdAt: z.number().int(),
    changeType: revisionChangeTypeSchema,
    summary: z.string(),
    author: z.string(),
    format: revisionFormatSchema,
  })
  .openapi("RevisionSummary") satisfies z.ZodType<RevisionSummary>;

const itemSummaryObject = z.object({
  id: z.string(),
  title: z.string(),
  kind: itemKindSchema,
  zone: zoneSchema,
  status: itemStatusSchema,
  processingState: processingStateSchema,
  source: sourceRefSchema,
  collection: z.string().optional(),
  collectionId: z.string().optional(),
  tags: z.array(z.string()),
  excerpt: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<ItemSummary>;

export const itemSummarySchema = itemSummaryObject.openapi("ItemSummary");

const itemDetailObject = itemSummaryObject.extend({
  currentRevisionId: z.string().optional(),
  currentContentHash: z.string().optional(),
  content: z.string(),
  revisions: z.array(revisionSummarySchema),
  relations: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      kind: itemKindSchema,
      relation: z.string(),
    }),
  ),
}) satisfies z.ZodType<ItemDetail>;

export const itemDetailSchema = itemDetailObject.openapi("ItemDetail");

export const itemRelationSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    kind: itemKindSchema,
    relation: z.string(),
    direction: z.enum(["incoming", "outgoing"]),
  })
  .openapi("ItemRelation") satisfies z.ZodType<ItemRelation>;

export const contextCitationSchema = z.object({
  itemId: z.string(),
  revisionId: z.string(),
  contentHash: z.string(),
  sourceUri: z.string().optional(),
  readAt: z.number().int(),
});

export const contextItemSchema = z.object({
  itemId: z.string(),
  revisionId: z.string(),
  title: z.string(),
  kind: itemKindSchema,
  zone: zoneSchema,
  content: z.string(),
  contentHash: z.string(),
  sourceUri: z.string().optional(),
  updatedAt: z.number().int(),
  relation: z.string().optional(),
});

export const contextPackageSchema = z
  .object({
    query: z.string(),
    items: z.array(contextItemSchema),
    citations: z.array(contextCitationSchema),
    tokenEstimate: z.number().int(),
    truncated: z.boolean(),
    excludedCount: z.number().int(),
  })
  .openapi("ContextPackage") satisfies z.ZodType<ContextPackage>;

export const inboxJobSchema = z
  .object({
    id: z.string(),
    itemId: z.string(),
    title: z.string(),
    status: z.enum(["queued", "processing", "failed"]),
    message: z.string().optional(),
    createdAt: z.number().int(),
  })
  .openapi("InboxJob") satisfies z.ZodType<InboxJob>;

export const vaultStatsSchema = z
  .object({
    total: z.number().int(),
    notes: z.number().int(),
    webpages: z.number().int(),
    documents: z.number().int(),
    images: z.number().int(),
    datasets: z.number().int(),
    failed: z.number().int(),
    lastUpdatedAt: z.number().int(),
  })
  .openapi("VaultStats") satisfies z.ZodType<VaultStats>;

export const viewerSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    demo: z.boolean(),
  })
  .openapi("Viewer") satisfies z.ZodType<Viewer>;

export const apiErrorSchema = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().optional(),
    }),
  })
  .openapi("ApiError");

export const itemIdParamsSchema = z.object({
  itemId: z.string().openapi({
    param: { name: "itemId", in: "path" },
    example: "itm_01",
  }),
});

export const revisionParamsSchema = z.object({
  itemId: z.string().openapi({
    param: { name: "itemId", in: "path" },
    example: "itm_01",
  }),
  revisionId: z.string().openapi({
    param: { name: "revisionId", in: "path" },
    example: "itm_01_rev_1",
  }),
});

export const listItemsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .optional()
    .openapi({
      param: { name: "limit", in: "query" },
      example: 200,
    }),
  collectionId: z
    .string()
    .optional()
    .openapi({ param: { name: "collectionId", in: "query" }, example: "col_01" }),
});

export const collectionSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string().optional(),
    itemCount: z.number().int(),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
  })
  .openapi("Collection") satisfies z.ZodType<Collection>;

export const createCollectionInputSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).nullable().optional(),
});

export const updateCollectionInputSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(500).nullable().optional(),
});

export const collectionIdParamsSchema = z.object({
  collectionId: z.string().openapi({
    param: { name: "collectionId", in: "path" },
    example: "col_01",
  }),
});

export const searchQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .openapi({ param: { name: "q", in: "query" }, example: "Cloudflare" }),
});

export const contextQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .openapi({ param: { name: "q", in: "query" }, example: "Cloudflare" }),
  maxTokens: z.coerce
    .number()
    .int()
    .min(500)
    .max(16000)
    .optional()
    .openapi({ param: { name: "maxTokens", in: "query" }, example: 6000 }),
});

export const relationsQuerySchema = z.object({
  direction: z
    .enum(["incoming", "outgoing", "both"])
    .optional()
    .openapi({ param: { name: "direction", in: "query" }, example: "both" }),
});

export const captureNoteInputSchema = z.object({
  title: z.string().max(200).optional().default(""),
  content: z.string().min(1),
  tags: z.array(z.string()).optional(),
});

export const updateMetadataInputSchema = z.object({
  title: z.string().max(200),
  tags: z.array(z.string()).max(20),
  collection: z.string().nullable(),
});

export const updateContentInputSchema = z.object({
  content: z.string().min(1),
});

export const uploadResponseSchema = z.object({
  itemId: z.string(),
});

export const proposalToolSchema = z.enum([
  "capture_note",
  "update_content",
  "update_item",
  "restore_revision",
]);

export const proposalStatusSchema = z.enum([
  "proposed",
  "applied",
  "rejected",
  "conflict",
  "expired",
]);

export const proposalSummarySchema = z
  .object({
    id: z.string(),
    tool: proposalToolSchema,
    status: proposalStatusSchema,
    targetItemId: z.string().optional(),
    targetTitle: z.string(),
    actorName: z.string(),
    createdAt: z.number().int(),
    expiresAt: z.number().int(),
  })
  .openapi("ProposalSummary") satisfies z.ZodType<ProposalSummary>;

export const proposalPreviewFieldSchema = z.object({
  name: z.enum(["title", "tags", "collection"]),
  before: z.string(),
  after: z.string(),
});

export const proposalPreviewSchema = z
  .object({
    before: z.string().optional(),
    after: z.string().optional(),
    fields: z.array(proposalPreviewFieldSchema).optional(),
    currentRevisionId: z.string().optional(),
    stale: z.boolean(),
    truncated: z.boolean(),
  })
  .openapi("ProposalPreview") satisfies z.ZodType<ProposalPreview>;

export const proposalDetailSchema = z
  .object({
    id: z.string(),
    tool: proposalToolSchema,
    status: proposalStatusSchema,
    targetItemId: z.string().optional(),
    targetTitle: z.string(),
    actorName: z.string(),
    createdAt: z.number().int(),
    expiresAt: z.number().int(),
    baseRevisionId: z.string().optional(),
    resultItemId: z.string().optional(),
    resultRevisionId: z.string().optional(),
    decidedAt: z.number().int().optional(),
    decisionNote: z.string().optional(),
    changeSummary: z.string().optional(),
    preview: proposalPreviewSchema,
  })
  .openapi("ProposalDetail") satisfies z.ZodType<ProposalDetail>;

export const proposalApprovalSchema = z
  .object({
    proposal: proposalDetailSchema,
    itemId: z.string(),
    revisionId: z.string().optional(),
  })
  .openapi("ProposalApproval") satisfies z.ZodType<ProposalApproval>;

export const proposalIdParamsSchema = z.object({
  proposalId: z.string().openapi({
    param: { name: "proposalId", in: "path" },
    example: "prop_01",
  }),
});

export const listProposalsQuerySchema = z.object({
  status: proposalStatusSchema
    .optional()
    .openapi({ param: { name: "status", in: "query" }, example: "proposed" }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .openapi({ param: { name: "limit", in: "query" }, example: 20 }),
});

export const rejectProposalInputSchema = z.object({
  note: z.string().max(500).optional(),
});

export const healthResponseSchema = z.object({
  ok: z.boolean(),
});
