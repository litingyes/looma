import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

export const vaults = sqliteTable("vaults", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  settingsJson: text("settings_json").notNull().default("{}"),
  status: text("status", { enum: ["active", "archived"] })
    .notNull()
    .default("active"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    sourceType: text("source_type").notNull(),
    originUri: text("origin_uri"),
    domain: text("domain"),
    capturedAt: integer("captured_at").notNull(),
    capturedBy: text("captured_by").notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    contentHash: text("content_hash"),
    parentSourceId: text("parent_source_id"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    unique("sources_vault_id_unique").on(table.vaultId, table.id),
    index("idx_sources_type").on(table.vaultId, table.sourceType),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.parentSourceId],
      foreignColumns: [table.vaultId, table.id],
    }),
  ],
);

export const items = sqliteTable(
  "items",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    kind: text("kind").notNull(),
    schemaId: text("schema_id"),
    zone: text("zone", { enum: ["archive", "library", "workspace"] })
      .notNull()
      .default("library"),
    title: text("title").notNull(),
    description: text("description"),
    currentRevisionId: text("current_revision_id"),
    sourceId: text("source_id"),
    status: text("status", { enum: ["active", "archived", "deleted"] })
      .notNull()
      .default("active"),
    processingState: text("processing_state", {
      enum: ["ready", "processing", "failed"],
    })
      .notNull()
      .default("ready"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (table) => [
    unique("items_vault_id_unique").on(table.vaultId, table.id),
    index("idx_items_updated").on(table.vaultId, table.updatedAt),
    index("idx_items_kind").on(table.vaultId, table.kind, table.status),
    index("idx_items_zone").on(table.vaultId, table.zone, table.status),
    index("idx_items_processing").on(table.vaultId, table.processingState),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.sourceId],
      foreignColumns: [sources.vaultId, sources.id],
    }),
  ],
);

export const revisions = sqliteTable(
  "revisions",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    itemId: text("item_id").notNull(),
    parentRevisionId: text("parent_revision_id"),
    contentFormat: text("content_format").notNull(),
    contentText: text("content_text"),
    contentRef: text("content_ref"),
    contentHash: text("content_hash").notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    changeType: text("change_type", {
      enum: ["create", "update", "append", "import", "restore"],
    }).notNull(),
    changeSummary: text("change_summary").notNull(),
    authorId: text("author_id").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    unique("revisions_vault_item_unique").on(table.vaultId, table.itemId, table.id),
    index("idx_revisions_item").on(table.vaultId, table.itemId, table.createdAt),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.itemId],
      foreignColumns: [items.vaultId, items.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.itemId, table.parentRevisionId],
      foreignColumns: [table.vaultId, table.itemId, table.id],
    }),
  ],
);

export const blobs = sqliteTable(
  "blobs",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    contentHash: text("content_hash").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    encryptionMode: text("encryption_mode", {
      enum: ["standard", "client"],
    })
      .notNull()
      .default("standard"),
    status: text("status", { enum: ["staging", "active", "deleted"] })
      .notNull()
      .default("active"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    unique("blobs_vault_hash_unique").on(table.vaultId, table.contentHash),
    unique("blobs_vault_key_unique").on(table.vaultId, table.storageKey),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
  ],
);

export const relations = sqliteTable(
  "relations",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    fromItemId: text("from_item_id").notNull(),
    toItemId: text("to_item_id").notNull(),
    relationType: text("relation_type").notNull(),
    status: text("status", {
      enum: ["proposed", "accepted", "rejected"],
    })
      .notNull()
      .default("accepted"),
    confidence: real("confidence").notNull().default(1),
    createdBy: text("created_by").notNull(),
    evidenceJson: text("evidence_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    unique("relations_vault_edge_unique").on(
      table.vaultId,
      table.fromItemId,
      table.toItemId,
      table.relationType,
    ),
    index("idx_relations_from").on(table.vaultId, table.fromItemId, table.relationType),
    index("idx_relations_to").on(table.vaultId, table.toItemId, table.relationType),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.fromItemId],
      foreignColumns: [items.vaultId, items.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.toItemId],
      foreignColumns: [items.vaultId, items.id],
    }),
  ],
);

export const collections = sqliteTable(
  "collections",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    unique("collections_vault_id_unique").on(table.vaultId, table.id),
    unique("collections_vault_name_unique").on(table.vaultId, table.name),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
  ],
);

export const collectionItems = sqliteTable(
  "collection_items",
  {
    vaultId: text("vault_id").notNull(),
    collectionId: text("collection_id").notNull(),
    itemId: text("item_id").notNull(),
    addedAt: integer("added_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.vaultId, table.collectionId, table.itemId],
    }),
    index("idx_collection_items_item").on(table.vaultId, table.itemId),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.collectionId],
      foreignColumns: [collections.vaultId, collections.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.itemId],
      foreignColumns: [items.vaultId, items.id],
    }),
  ],
);

export const proposals = sqliteTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    ownerId: text("owner_id").notNull(),
    tokenId: text("token_id").notNull(),
    actorName: text("actor_name").notNull(),
    tool: text("tool", {
      enum: ["capture_note", "update_content", "update_item", "restore_revision"],
    }).notNull(),
    targetItemId: text("target_item_id"),
    payloadJson: text("payload_json").notNull(),
    baseRevisionId: text("base_revision_id"),
    status: text("status", {
      enum: ["proposed", "applied", "rejected", "conflict", "expired"],
    })
      .notNull()
      .default("proposed"),
    resultItemId: text("result_item_id"),
    resultRevisionId: text("result_revision_id"),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    decisionNote: text("decision_note"),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    unique("proposals_vault_id_unique").on(table.vaultId, table.id),
    index("idx_proposals_status").on(table.vaultId, table.status, table.createdAt),
    index("idx_proposals_owner").on(table.vaultId, table.ownerId, table.createdAt),
    index("idx_proposals_item").on(table.vaultId, table.targetItemId, table.createdAt),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.targetItemId],
      foreignColumns: [items.vaultId, items.id],
    }),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    name: text("name").notNull(),
    color: text("color"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    unique("tags_vault_id_unique").on(table.vaultId, table.id),
    unique("tags_vault_name_unique").on(table.vaultId, table.name),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
  ],
);

export const itemTags = sqliteTable(
  "item_tags",
  {
    vaultId: text("vault_id").notNull(),
    itemId: text("item_id").notNull(),
    tagId: text("tag_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.vaultId, table.itemId, table.tagId] }),
    index("idx_item_tags_tag").on(table.vaultId, table.tagId),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.itemId],
      foreignColumns: [items.vaultId, items.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.tagId],
      foreignColumns: [tags.vaultId, tags.id],
    }),
  ],
);

export const activities = sqliteTable(
  "activities",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_activities_target").on(
      table.vaultId,
      table.targetType,
      table.targetId,
      table.createdAt,
    ),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
  ],
);

export const processingJobs = sqliteTable(
  "processing_jobs",
  {
    id: text("id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    itemId: text("item_id"),
    kind: text("kind").notNull(),
    status: text("status", {
      enum: ["queued", "processing", "succeeded", "failed", "cancelled"],
    })
      .notNull()
      .default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAfter: integer("run_after"),
    lockedAt: integer("locked_at"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    payloadJson: text("payload_json").notNull().default("{}"),
    resultJson: text("result_json").notNull().default("{}"),
    idempotencyKey: text("idempotency_key"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (table) => [
    unique("jobs_vault_idempotency_unique").on(table.vaultId, table.idempotencyKey),
    index("idx_jobs_status").on(table.vaultId, table.status, table.runAfter),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
    foreignKey({
      columns: [table.vaultId, table.itemId],
      foreignColumns: [items.vaultId, items.id],
    }),
  ],
);

export const searchDocuments = sqliteTable(
  "search_documents",
  {
    itemId: text("item_id").primaryKey(),
    vaultId: text("vault_id").notNull(),
    title: text("title").notNull().default(""),
    content: text("content").notNull().default(""),
    tags: text("tags").notNull().default(""),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_search_documents_vault").on(table.vaultId, table.updatedAt),
    foreignKey({
      columns: [table.vaultId],
      foreignColumns: [vaults.id],
    }),
  ],
);

export const schema = {
  vaults,
  sources,
  items,
  revisions,
  blobs,
  relations,
  collections,
  collectionItems,
  tags,
  itemTags,
  activities,
  proposals,
  processingJobs,
  searchDocuments,
};
