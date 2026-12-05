import { and, count, eq, inArray, max, sql } from "drizzle-orm";
import type { CloudflareDataPlane } from "./cloudflare";
import { createDb, type Db } from "./db/client";
import { items as itemsTable, processingJobs as processingJobsTable } from "./db/schema";
import { ensureCollection, normalizeTagNames, resolveTags } from "./db/taxonomy";
import { ApiError } from "./errors";
import type {
  InboxJob,
  ItemDetail,
  ItemKind,
  ItemRelation,
  ItemSummary,
  ProcessingState,
  RevisionSummary,
  SourceRef,
  VaultStats,
  Zone,
} from "@/lib/types";

interface ItemRow {
  id: string;
  kind: string;
  zone: string;
  status: string;
  processing_state: string;
  title: string;
  description: string | null;
  current_revision_id: string | null;
  source_id: string | null;
  source_type: string | null;
  source_uri: string | null;
  source_domain: string | null;
  source_metadata: string | null;
  tags: string | null;
  collection: string | null;
  collection_id: string | null;
  excerpt: string | null;
  created_at: number;
  updated_at: number;
}

interface RevisionRow {
  id: string;
  content_format: string;
  content_text: string | null;
  content_ref: string | null;
  content_hash: string;
  change_type: string;
  change_summary: string;
  author_id: string;
  created_at: number;
}

interface RelationRow {
  id: string;
  title: string;
  kind: string;
  relation_type: string;
  direction?: "incoming" | "outgoing";
}

export interface LiveRevisionContent {
  itemId: string;
  title: string;
  kind: ItemKind;
  zone: Zone;
  updatedAt: number;
  currentRevisionId: string | null;
  revisionId: string;
  contentFormat: string;
  content: string;
  contentHash: string;
  sourceUri?: string;
}

interface JobRow {
  id: string;
  item_id: string | null;
  status: string;
  error_message: string | null;
  created_at: number;
  title: string | null;
}

const ITEM_SELECT = `
  SELECT i.id, i.kind, i.zone, i.status, i.processing_state, i.title, i.description,
         i.current_revision_id, i.created_at, i.updated_at, i.source_id,
         s.source_type, s.origin_uri AS source_uri, s.domain AS source_domain,
         s.metadata_json AS source_metadata,
         (SELECT group_concat(t.name, '|')
            FROM item_tags it
            JOIN tags t ON t.vault_id = it.vault_id AND t.id = it.tag_id
           WHERE it.vault_id = i.vault_id AND it.item_id = i.id) AS tags,
         (SELECT c.name
            FROM collection_items ci
            JOIN collections c ON c.vault_id = ci.vault_id AND c.id = ci.collection_id
           WHERE ci.vault_id = i.vault_id AND ci.item_id = i.id
           LIMIT 1) AS collection,
         (SELECT ci.collection_id
            FROM collection_items ci
           WHERE ci.vault_id = i.vault_id AND ci.item_id = i.id
           LIMIT 1) AS collection_id,
         COALESCE(NULLIF(i.description, ''), substr(sd.content, 1, 180), '') AS excerpt
    FROM items i
    LEFT JOIN sources s ON s.vault_id = i.vault_id AND s.id = i.source_id
    LEFT JOIN search_documents sd ON sd.item_id = i.id AND sd.vault_id = i.vault_id
`;

function zoneSqlFilter(zones?: Zone[]) {
  if (!zones?.length) return sql``;
  return sql` AND i.zone IN (${sql.join(
    zones.map((zone) => sql`${zone}`),
    sql`, `,
  )})`;
}

function workspaceSqlFilter(allowWorkspace?: boolean) {
  return allowWorkspace === false ? sql` AND i.zone != 'workspace'` : sql``;
}

function collectionSqlFilter(vaultId: string, collectionId?: string) {
  if (!collectionId) return sql``;
  return sql` AND i.id IN (
    SELECT ci.item_id FROM collection_items ci
     WHERE ci.vault_id = ${vaultId} AND ci.collection_id = ${collectionId}
  )`;
}

function safeJson(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sourceFromRow(row: ItemRow): SourceRef {
  const metadata = safeJson(row.source_metadata);
  const type = (row.source_type ?? "manual") as SourceRef["type"];
  const label =
    (typeof metadata.label === "string" && metadata.label) ||
    row.source_domain ||
    type.replace("_", " ");
  return {
    type: ["manual", "browser_capture", "file_upload", "api"].includes(type) ? type : "manual",
    label,
    uri: row.source_uri ?? undefined,
  };
}

function summaryFromRow(row: ItemRow): ItemSummary {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind as ItemKind,
    zone: (row.zone || "library") as Zone,
    status: row.status as ItemSummary["status"],
    processingState: (row.processing_state || "ready") as ProcessingState,
    source: sourceFromRow(row),
    collection: row.collection ?? undefined,
    collectionId: row.collection_id ?? undefined,
    tags: row.tags ? row.tags.split("|").filter(Boolean) : [],
    excerpt: row.excerpt || row.description || "",
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function excerpt(content: string) {
  return content.replace(/\s+/g, " ").trim().slice(0, 180);
}

export interface LiveListOptions {
  zones?: Zone[];
  collectionId?: string;
  kind?: string;
  updatedSince?: number;
  cursor?: { updatedAt: number; id: string };
}

export async function listLiveItems(
  db: Db,
  vaultId: string,
  limit = 200,
  zones?: Zone[],
  collectionId?: string,
  options: LiveListOptions = {},
): Promise<ItemSummary[]> {
  const cursor = options.cursor;
  const rows = await db.all<ItemRow>(
    sql`${sql.raw(ITEM_SELECT)}
        WHERE i.vault_id = ${vaultId} AND i.status = 'active'
        ${zoneSqlFilter(zones ?? options.zones)}
        ${collectionSqlFilter(vaultId, collectionId ?? options.collectionId)}
        ${options.kind ? sql` AND i.kind = ${options.kind}` : sql``}
        ${options.updatedSince !== undefined ? sql` AND i.updated_at >= ${options.updatedSince}` : sql``}
        ${cursor ? sql` AND (i.updated_at < ${cursor.updatedAt} OR (i.updated_at = ${cursor.updatedAt} AND i.id < ${cursor.id}))` : sql``}
        ORDER BY i.updated_at DESC, i.id DESC
        LIMIT ${limit}`,
  );
  return rows.map(summaryFromRow);
}

export async function getLiveItem(
  db: Db,
  plane: CloudflareDataPlane,
  vaultId: string,
  itemId: string,
  options: { allowWorkspace?: boolean } = {},
): Promise<ItemDetail | null> {
  const [row] = await db.all<ItemRow>(
    sql`${sql.raw(ITEM_SELECT)}
        WHERE i.vault_id = ${vaultId} AND i.id = ${itemId} AND i.status != 'deleted'
        ${workspaceSqlFilter(options.allowWorkspace)}
        LIMIT 1`,
  );
  if (!row) return null;

  const revisionRows = await db.all<RevisionRow>(
    sql`SELECT id, content_format, content_text, content_ref, content_hash, change_type,
               change_summary, author_id, created_at
          FROM revisions
         WHERE vault_id = ${vaultId} AND item_id = ${itemId}
         ORDER BY created_at DESC`,
  );

  const current =
    revisionRows.find((revision) => revision.id === row.current_revision_id) ?? revisionRows[0];
  let content = current?.content_text ?? "";
  if (
    current?.content_ref &&
    /^(text\/|application\/(json|xml|csv|javascript))/.test(current.content_format)
  ) {
    try {
      const object = await plane.getObject(current.content_ref);
      if (object.ok) content = await object.text();
    } catch {
      content = "";
    }
  }

  const relationRows = await db.all<RelationRow>(
    sql`SELECT r.to_item_id AS id, i.title, i.kind, r.relation_type
          FROM relations r
          JOIN items i ON i.vault_id = r.vault_id AND i.id = r.to_item_id
         WHERE r.vault_id = ${vaultId} AND r.from_item_id = ${itemId} AND r.status = 'accepted'
         ORDER BY r.created_at DESC
         LIMIT 20`,
  );

  return {
    ...summaryFromRow(row),
    currentRevisionId: row.current_revision_id ?? undefined,
    currentContentHash: current?.content_hash,
    content,
    revisions: revisionRows.map((revision): RevisionSummary => ({
      id: revision.id,
      createdAt: Number(revision.created_at),
      changeType: revision.change_type as RevisionSummary["changeType"],
      summary: revision.change_summary,
      author: revision.author_id,
      format: (revision.content_format || "text/markdown") as RevisionSummary["format"],
    })),
    relations: relationRows.map((relations) => ({
      id: relations.id,
      title: relations.title,
      kind: relations.kind as ItemKind,
      relation: relations.relation_type,
    })),
    excerpt: row.excerpt || excerpt(content),
  };
}

export async function getLiveRevisionContent(
  db: Db,
  plane: CloudflareDataPlane,
  vaultId: string,
  itemId: string,
  revisionId?: string,
): Promise<LiveRevisionContent | null> {
  const revisionClause = revisionId
    ? sql` AND r.id = ${revisionId}`
    : sql` AND r.id = i.current_revision_id`;

  const [row] = await db.all<{
    item_id: string;
    title: string;
    kind: string;
    zone: string;
    updated_at: number;
    current_revision_id: string | null;
    source_uri: string | null;
    revision_id: string;
    content_format: string;
    content_text: string | null;
    content_ref: string | null;
    content_hash: string;
  }>(
    sql`SELECT i.id AS item_id, i.title, i.kind, i.zone, i.updated_at, i.current_revision_id,
               s.origin_uri AS source_uri,
               r.id AS revision_id, r.content_format, r.content_text, r.content_ref, r.content_hash
          FROM items i
          LEFT JOIN sources s ON s.vault_id = i.vault_id AND s.id = i.source_id
          JOIN revisions r ON r.vault_id = i.vault_id AND r.item_id = i.id
         WHERE i.vault_id = ${vaultId} AND i.id = ${itemId}
           AND i.status != 'deleted' AND i.zone != 'workspace'
           ${revisionClause}
         LIMIT 1`,
  );
  if (!row) return null;

  let content = row.content_text ?? "";
  if (
    row.content_ref &&
    /^(text\/|application\/(json|xml|csv|javascript))/.test(row.content_format)
  ) {
    try {
      const object = await plane.getObject(row.content_ref);
      if (object.ok) content = await object.text();
    } catch {
      content = "";
    }
  }

  return {
    itemId: row.item_id,
    title: row.title,
    kind: row.kind as ItemKind,
    zone: row.zone as Zone,
    updatedAt: Number(row.updated_at),
    currentRevisionId: row.current_revision_id,
    revisionId: row.revision_id,
    contentFormat: row.content_format,
    content,
    contentHash: row.content_hash,
    sourceUri: row.source_uri ?? undefined,
  };
}

export async function getLiveRelations(
  db: Db,
  vaultId: string,
  itemId: string,
  direction: "incoming" | "outgoing" | "both" = "both",
): Promise<ItemRelation[]> {
  const outgoing =
    direction !== "incoming"
      ? db.all<RelationRow>(
          sql`SELECT r.to_item_id AS id, i.title, i.kind, r.relation_type, 'outgoing' AS direction
                FROM relations r
                JOIN items i ON i.vault_id = r.vault_id AND i.id = r.to_item_id
               WHERE r.vault_id = ${vaultId} AND r.from_item_id = ${itemId}
                 AND r.status = 'accepted'
                 AND i.status != 'deleted' AND i.zone != 'workspace'
               ORDER BY r.created_at DESC
               LIMIT 50`,
        )
      : Promise.resolve([] as RelationRow[]);

  const incoming =
    direction !== "outgoing"
      ? db.all<RelationRow>(
          sql`SELECT r.from_item_id AS id, i.title, i.kind, r.relation_type, 'incoming' AS direction
                FROM relations r
                JOIN items i ON i.vault_id = r.vault_id AND i.id = r.from_item_id
               WHERE r.vault_id = ${vaultId} AND r.to_item_id = ${itemId}
                 AND r.status = 'accepted'
                 AND i.status != 'deleted' AND i.zone != 'workspace'
               ORDER BY r.created_at DESC
               LIMIT 50`,
        )
      : Promise.resolve([] as RelationRow[]);

  const [outgoingRows, incomingRows] = await Promise.all([outgoing, incoming]);

  return [...outgoingRows, ...incomingRows].slice(0, 50).map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind as ItemKind,
    relation: row.relation_type,
    direction: row.direction ?? "outgoing",
  }));
}

async function searchIds(db: Db, vaultId: string, query: string, limit: number): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (trimmed.length >= 3) {
    try {
      const match = `"${trimmed.replace(/"/g, '""')}"`;
      const rows = await db.all<{ item_id: string }>(
        sql`SELECT sd.item_id
               FROM search_fts
               JOIN search_documents sd ON sd.rowid = search_fts.rowid
              WHERE search_fts MATCH ${match} AND sd.vault_id = ${vaultId}
              LIMIT ${limit}`,
      );
      if (rows.length > 0) return rows.map((row) => row.item_id);
    } catch {
      // Fall through to LIKE for CJK / FTS syntax edge cases.
    }
  }

  const like = `%${trimmed}%`;
  const rows = await db.all<{ item_id: string }>(
    sql`SELECT item_id
           FROM search_documents
          WHERE vault_id = ${vaultId} AND (title LIKE ${like} OR content LIKE ${like} OR tags LIKE ${like})
          LIMIT ${limit}`,
  );
  return rows.map((row) => row.item_id);
}

export async function searchLiveItems(
  db: Db,
  vaultId: string,
  query: string,
  limit = 50,
  zones?: Zone[],
): Promise<{ query: string; items: ItemSummary[] }> {
  const trimmed = query.trim();
  if (!trimmed) return { query, items: await listLiveItems(db, vaultId, limit, zones) };

  const ids = await searchIds(db, vaultId, trimmed, limit);
  if (ids.length === 0) return { query, items: [] };

  const rows = await db.all<ItemRow>(
    sql`${sql.raw(ITEM_SELECT)}
        WHERE i.vault_id = ${vaultId} AND i.status = 'active'
          ${zoneSqlFilter(zones)}
          AND i.id IN (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )})
        ORDER BY i.updated_at DESC`,
  );
  return { query, items: rows.map(summaryFromRow) };
}

export async function getLiveInbox(
  db: Db,
  vaultId: string,
  zones?: Zone[],
): Promise<{ jobs: InboxJob[]; recent: ItemSummary[] }> {
  const jobZoneFilter = zones?.length
    ? sql` AND (i.zone IS NULL OR i.zone IN (${sql.join(
        zones.map((zone) => sql`${zone}`),
        sql`, `,
      )}))`
    : sql``;

  const [jobs, recent] = await Promise.all([
    db.all<JobRow>(
      sql`SELECT j.id, j.item_id, j.status, j.error_message, j.created_at, i.title
            FROM processing_jobs j
            LEFT JOIN items i ON i.vault_id = j.vault_id AND i.id = j.item_id
           WHERE j.vault_id = ${vaultId} AND j.status IN ('queued', 'processing', 'failed')
             ${jobZoneFilter}
           ORDER BY j.created_at DESC
           LIMIT 20`,
    ),
    listLiveItems(db, vaultId, 5, zones),
  ]);

  return {
    jobs: jobs.map((job) => ({
      id: job.id,
      itemId: job.item_id ?? "",
      title: job.title ?? "",
      status: (job.status === "succeeded" ? "processing" : job.status) as InboxJob["status"],
      message: job.error_message ?? undefined,
      createdAt: Number(job.created_at),
    })),
    recent,
  };
}

export async function getLiveStats(db: Db, vaultId: string, zones?: Zone[]): Promise<VaultStats> {
  const itemConditions = [eq(itemsTable.vaultId, vaultId), eq(itemsTable.status, "active")];
  if (zones?.length) itemConditions.push(inArray(itemsTable.zone, zones));

  const [rows, failed] = await Promise.all([
    db
      .select({
        kind: itemsTable.kind,
        count: count(),
        last: max(itemsTable.updatedAt),
      })
      .from(itemsTable)
      .where(and(...itemConditions))
      .groupBy(itemsTable.kind),
    db
      .select({ count: count() })
      .from(processingJobsTable)
      .where(
        and(eq(processingJobsTable.vaultId, vaultId), eq(processingJobsTable.status, "failed")),
      ),
  ]);

  const countKind = (kind: string) => Number(rows.find((row) => row.kind === kind)?.count ?? 0);
  const lastUpdatedAt = Math.max(...rows.map((row) => Number(row.last ?? 0)), 0) || Date.now();

  return {
    total: rows.reduce((total, row) => total + Number(row.count), 0),
    notes: countKind("note"),
    webpages: countKind("webpage"),
    documents: countKind("document"),
    images: countKind("image"),
    datasets: countKind("dataset"),
    failed: Number(failed[0]?.count ?? 0),
    lastUpdatedAt,
  };
}

export async function sha256Hex(value: string) {
  return sha256HexBytes(new TextEncoder().encode(value).buffer as ArrayBuffer);
}

export async function sha256HexBytes(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface LiveCaptureOptions {
  sourceType?: string;
  sourceLabel?: string;
  changeSummary?: string;
  action?: string;
  metadata?: Record<string, unknown>;
}

export interface LiveWriteOptions {
  expectedRevisionId?: string;
  changeSummary?: string;
  metadata?: Record<string, unknown>;
}

interface RevisionCommitInput {
  revisionId: string;
  vaultId: string;
  itemId: string;
  parentRevisionId: string | null;
  contentFormat: string;
  contentText: string | null;
  contentRef: string | null;
  contentHash: string;
  revisionMetadataJson: string;
  changeType: "update" | "restore";
  changeSummary: string;
  authorId: string;
  now: number;
  title: string;
  description: string;
  searchContent: string;
  activityAction: string;
  activityMetadataJson: string;
  expectedRevisionId?: string;
}

function revisionCommitStatements(input: RevisionCommitInput) {
  const guard = input.expectedRevisionId !== undefined;
  const revisionColumns = `(id, vault_id, item_id, parent_revision_id, content_format, content_text, content_ref, content_hash, metadata_json, change_type, change_summary, author_id, created_at)`;
  const revisionValues = [
    input.revisionId,
    input.vaultId,
    input.itemId,
    input.parentRevisionId,
    input.contentFormat,
    input.contentText,
    input.contentRef,
    input.contentHash,
    input.revisionMetadataJson,
    input.changeType,
    input.changeSummary,
    input.authorId,
    input.now,
  ];

  const revisionStatement = guard
    ? {
        sql: `INSERT INTO revisions ${revisionColumns}
              SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
              WHERE EXISTS (
                SELECT 1 FROM items
                 WHERE vault_id = ? AND id = ? AND current_revision_id IS ?
              )`,
        params: [...revisionValues, input.vaultId, input.itemId, input.expectedRevisionId],
      }
    : {
        sql: `INSERT INTO revisions ${revisionColumns} VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: revisionValues,
      };

  const itemStatement = guard
    ? {
        sql: `UPDATE items
                 SET current_revision_id = ?, description = ?, updated_by = ?, updated_at = ?
               WHERE vault_id = ? AND id = ? AND current_revision_id IS ?`,
        params: [
          input.revisionId,
          input.description,
          input.authorId,
          input.now,
          input.vaultId,
          input.itemId,
          input.expectedRevisionId,
        ],
      }
    : {
        sql: `UPDATE items
                 SET current_revision_id = ?, description = ?, updated_by = ?, updated_at = ?
               WHERE vault_id = ? AND id = ?`,
        params: [
          input.revisionId,
          input.description,
          input.authorId,
          input.now,
          input.vaultId,
          input.itemId,
        ],
      };

  return [
    revisionStatement,
    itemStatement,
    {
      sql: `UPDATE search_documents
               SET title = ?, content = ?, updated_at = ?
             WHERE item_id = ? AND vault_id = ?
               AND EXISTS (
                 SELECT 1 FROM items
                  WHERE vault_id = ? AND id = ? AND current_revision_id = ?
               )`,
      params: [
        input.title,
        input.searchContent,
        input.now,
        input.itemId,
        input.vaultId,
        input.vaultId,
        input.itemId,
        input.revisionId,
      ],
    },
    {
      sql: `INSERT OR IGNORE INTO search_documents (item_id, vault_id, title, content, tags, updated_at)
            SELECT ?, ?, ?, ?, '', ?
             WHERE EXISTS (
               SELECT 1 FROM items
                WHERE vault_id = ? AND id = ? AND current_revision_id = ?
             )`,
      params: [
        input.itemId,
        input.vaultId,
        input.title,
        input.searchContent,
        input.now,
        input.vaultId,
        input.itemId,
        input.revisionId,
      ],
    },
    {
      sql: `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
            SELECT ?, ?, ?, ?, 'item', ?, ?, ?
             WHERE EXISTS (
               SELECT 1 FROM revisions
                WHERE vault_id = ? AND item_id = ? AND id = ?
             )`,
      params: [
        `act_${crypto.randomUUID().replace(/-/g, "")}`,
        input.vaultId,
        input.authorId,
        input.activityAction,
        input.itemId,
        input.activityMetadataJson,
        input.now,
        input.vaultId,
        input.itemId,
        input.revisionId,
      ],
    },
  ];
}

export async function captureLiveNote(
  plane: CloudflareDataPlane,
  vaultId: string,
  authorId: string,
  input: { title: string; content: string; tags?: string[]; collection?: string | null },
  options: LiveCaptureOptions = {},
): Promise<ItemDetail> {
  const now = Date.now();
  const title = input.title.trim() || "Untitled note";
  const content = input.content;
  const contentHash = await sha256Hex(content);
  const id = `itm_${crypto.randomUUID().replace(/-/g, "")}`;
  const sourceId = `src_${crypto.randomUUID().replace(/-/g, "")}`;
  const revisionId = `rev_${crypto.randomUUID().replace(/-/g, "")}`;
  const activityId = `act_${crypto.randomUUID().replace(/-/g, "")}`;
  const tags = normalizeTagNames(input.tags);
  const finalTags = tags.length > 0 ? tags : ["capture"];
  const description = excerpt(content);
  const collectionName = input.collection?.trim() || "Inbox";
  const collection = await ensureCollection(plane, vaultId, collectionName, authorId);
  const tagRows = await resolveTags(plane, vaultId, finalTags);
  const sourceType = options.sourceType ?? "manual";
  const sourceLabel = options.sourceLabel ?? "Quick Capture";
  const revisionMetadataJson = JSON.stringify(options.metadata ?? {});
  const activityMetadataJson = JSON.stringify(options.metadata ?? {});

  const statements = [
    {
      sql: `INSERT OR IGNORE INTO vaults (id, name, description, settings_json, status, created_at, updated_at)
            VALUES (?, 'My Vault', NULL, '{}', 'active', ?, ?)`,
      params: [vaultId, now, now],
    },
    {
      sql: `INSERT INTO sources
              (id, vault_id, source_type, origin_uri, domain, captured_at, captured_by, metadata_json, content_hash, parent_source_id, created_at)
            VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, NULL, ?)`,
      params: [
        sourceId,
        vaultId,
        sourceType,
        now,
        authorId,
        JSON.stringify({ label: sourceLabel }),
        contentHash,
        now,
      ],
    },
    {
      sql: `INSERT INTO items
              (id, vault_id, kind, schema_id, zone, title, description, current_revision_id, source_id, status, processing_state, created_by, updated_by, created_at, updated_at, deleted_at)
            VALUES (?, ?, 'note', NULL, 'library', ?, ?, NULL, ?, 'active', 'ready', ?, ?, ?, ?, NULL)`,
      params: [id, vaultId, title, description, sourceId, authorId, authorId, now, now],
    },
    {
      sql: `INSERT INTO revisions
              (id, vault_id, item_id, parent_revision_id, content_format, content_text, content_ref, content_hash, metadata_json, change_type, change_summary, author_id, created_at)
            VALUES (?, ?, ?, NULL, 'text/markdown', ?, NULL, ?, ?, 'create', ?, ?, ?)`,
      params: [
        revisionId,
        vaultId,
        id,
        content,
        contentHash,
        revisionMetadataJson,
        options.changeSummary ?? "Quick capture",
        authorId,
        now,
      ],
    },
    {
      sql: `UPDATE items SET current_revision_id = ?, updated_at = ? WHERE vault_id = ? AND id = ?`,
      params: [revisionId, now, vaultId, id],
    },
    {
      sql: `INSERT INTO search_documents (item_id, vault_id, title, content, tags, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(item_id) DO UPDATE SET
              title = excluded.title,
              content = excluded.content,
              tags = excluded.tags,
              updated_at = excluded.updated_at`,
      params: [id, vaultId, title, content, finalTags.join(" "), now],
    },
    {
      sql: `INSERT OR IGNORE INTO collection_items (vault_id, collection_id, item_id, added_at)
            VALUES (?, ?, ?, ?)`,
      params: [vaultId, collection.id, id, now],
    },
    {
      sql: `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
            VALUES (?, ?, ?, ?, 'item', ?, ?, ?)`,
      params: [
        activityId,
        vaultId,
        authorId,
        options.action ?? "item.capture",
        id,
        activityMetadataJson,
        now,
      ],
    },
    ...tagRows.map((tag) => ({
      sql: `INSERT OR IGNORE INTO item_tags (vault_id, item_id, tag_id) VALUES (?, ?, ?)`,
      params: [vaultId, id, tag.id],
    })),
  ];

  await plane.batch(statements);
  const item = await getLiveItem(createDb(plane), plane, vaultId, id);
  if (!item) throw new Error("Item was written but could not be read back from D1.");
  return item;
}

export async function getLiveBlobRef(
  db: Db,
  vaultId: string,
  itemId: string,
  options: { allowWorkspace?: boolean } = {},
): Promise<{ key: string; mimeType: string; title: string } | null> {
  const [row] = await db.all<{ key: string; mimeType: string; title: string }>(
    sql`SELECT r.content_ref AS key, r.content_format AS mimeType, i.title
           FROM items i
           JOIN revisions r ON r.vault_id = i.vault_id AND r.id = i.current_revision_id
          WHERE i.vault_id = ${vaultId} AND i.id = ${itemId} AND r.content_ref IS NOT NULL
            ${workspaceSqlFilter(options.allowWorkspace)}
          LIMIT 1`,
  );
  return row ?? null;
}

export async function updateLiveItem(
  plane: CloudflareDataPlane,
  vaultId: string,
  itemId: string,
  authorId: string,
  content: string,
  options: LiveWriteOptions = {},
): Promise<ItemDetail> {
  const [current] = await plane.query<{
    current_revision_id: string | null;
    title: string;
  }>(
    `SELECT current_revision_id, title
       FROM items
      WHERE vault_id = ? AND id = ? AND status != 'deleted'
      LIMIT 1`,
    [vaultId, itemId],
  );
  if (!current) throw new ApiError(404, "item_not_found", "Item not found.");
  if (
    options.expectedRevisionId !== undefined &&
    current.current_revision_id !== options.expectedRevisionId
  ) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: current.current_revision_id,
    });
  }

  const now = Date.now();
  const revisionId = `rev_${crypto.randomUUID().replace(/-/g, "")}`;
  const contentHash = await sha256Hex(content);
  const description = excerpt(content);

  await plane.batch(
    revisionCommitStatements({
      revisionId,
      vaultId,
      itemId,
      parentRevisionId: current.current_revision_id,
      contentFormat: "text/markdown",
      contentText: content,
      contentRef: null,
      contentHash,
      revisionMetadataJson: JSON.stringify(options.metadata ?? {}),
      changeType: "update",
      changeSummary: options.changeSummary ?? "Edited in Looma",
      authorId,
      now,
      title: current.title,
      description,
      searchContent: content,
      activityAction: "item.update",
      activityMetadataJson: JSON.stringify(options.metadata ?? {}),
      expectedRevisionId: options.expectedRevisionId,
    }),
  );

  const item = await getLiveItem(createDb(plane), plane, vaultId, itemId);
  if (!item) throw new Error("Item was updated but could not be read back from D1.");
  if (options.expectedRevisionId !== undefined) {
    const currentRevisionId = item.currentRevisionId ?? item.revisions[0]?.id;
    if (currentRevisionId !== revisionId) {
      throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
        currentRevisionId,
      });
    }
  }
  return item;
}

export async function restoreLiveRevision(
  plane: CloudflareDataPlane,
  vaultId: string,
  itemId: string,
  revisionId: string,
  authorId: string,
  options: LiveWriteOptions = {},
): Promise<ItemDetail> {
  const [source] = await plane.query<{
    content_format: string;
    content_text: string | null;
    content_ref: string | null;
    content_hash: string;
  }>(
    `SELECT content_format, content_text, content_ref, content_hash
       FROM revisions
      WHERE vault_id = ? AND item_id = ? AND id = ?
      LIMIT 1`,
    [vaultId, itemId, revisionId],
  );
  if (!source) throw new ApiError(404, "revision_not_found", "Revision not found.");

  const [current] = await plane.query<{
    current_revision_id: string | null;
    title: string;
    description: string | null;
  }>(
    `SELECT current_revision_id, title, description
       FROM items
      WHERE vault_id = ? AND id = ? AND status != 'deleted'
      LIMIT 1`,
    [vaultId, itemId],
  );
  if (!current) throw new ApiError(404, "item_not_found", "Item not found.");
  if (
    options.expectedRevisionId !== undefined &&
    current.current_revision_id !== options.expectedRevisionId
  ) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: current.current_revision_id,
    });
  }

  const now = Date.now();
  const nextRevisionId = `rev_${crypto.randomUUID().replace(/-/g, "")}`;
  const searchContent = source.content_text ?? current.title;
  const description = source.content_text ? excerpt(source.content_text) : current.description;
  const metadata = {
    restoredFrom: revisionId,
    ...options.metadata,
  };

  await plane.batch(
    revisionCommitStatements({
      revisionId: nextRevisionId,
      vaultId,
      itemId,
      parentRevisionId: current.current_revision_id,
      contentFormat: source.content_format,
      contentText: source.content_text,
      contentRef: source.content_ref,
      contentHash: source.content_hash,
      revisionMetadataJson: JSON.stringify(metadata),
      changeType: "restore",
      changeSummary: options.changeSummary ?? `Restored ${revisionId.slice(0, 12)}`,
      authorId,
      now,
      title: current.title,
      description: description ?? "",
      searchContent,
      activityAction: "item.restore",
      activityMetadataJson: JSON.stringify({ revisionId, ...options.metadata }),
      expectedRevisionId: options.expectedRevisionId,
    }),
  );

  const item = await getLiveItem(createDb(plane), plane, vaultId, itemId);
  if (!item) throw new Error("Item was restored but could not be read back from D1.");
  if (options.expectedRevisionId !== undefined) {
    const currentRevisionId = item.currentRevisionId ?? item.revisions[0]?.id;
    if (currentRevisionId !== nextRevisionId) {
      throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
        currentRevisionId,
      });
    }
  }
  return item;
}

export async function updateLiveMetadata(
  plane: CloudflareDataPlane,
  vaultId: string,
  itemId: string,
  authorId: string,
  input: { title: string; tags: string[]; collection: string | null },
  options: LiveWriteOptions = {},
): Promise<ItemDetail> {
  const [current] = await plane.query<{
    title: string;
    current_revision_id: string | null;
  }>(
    `SELECT title, current_revision_id FROM items WHERE vault_id = ? AND id = ? AND status != 'deleted' LIMIT 1`,
    [vaultId, itemId],
  );
  if (!current) throw new ApiError(404, "item_not_found", "Item not found.");
  if (
    options.expectedRevisionId !== undefined &&
    current.current_revision_id !== options.expectedRevisionId
  ) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: current.current_revision_id,
    });
  }

  const now = Date.now();
  const title = input.title.trim() || current.title;
  const tags = normalizeTagNames(input.tags);
  const collectionName = input.collection?.trim() || null;
  const tagRows = await resolveTags(plane, vaultId, tags);
  const collection = collectionName
    ? await ensureCollection(plane, vaultId, collectionName, authorId)
    : null;
  const guard = options.expectedRevisionId !== undefined;
  const guardSql = guard
    ? ` AND EXISTS (SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?)`
    : ``;
  const guardParams = guard ? [vaultId, itemId, now] : [];
  const activityId = `act_${crypto.randomUUID().replace(/-/g, "")}`;

  await plane.batch([
    {
      sql: guard
        ? `UPDATE items SET title = ?, updated_by = ?, updated_at = ?
             WHERE vault_id = ? AND id = ? AND current_revision_id IS ?`
        : `UPDATE items SET title = ?, updated_by = ?, updated_at = ?
             WHERE vault_id = ? AND id = ?`,
      params: guard
        ? [title, authorId, now, vaultId, itemId, options.expectedRevisionId]
        : [title, authorId, now, vaultId, itemId],
    },
    {
      sql: `DELETE FROM item_tags WHERE vault_id = ? AND item_id = ?${guardSql}`,
      params: [vaultId, itemId, ...guardParams],
    },
    ...tagRows.map((tag) => ({
      sql: guard
        ? `INSERT INTO item_tags (vault_id, item_id, tag_id)
             SELECT ?, ?, ? WHERE EXISTS (
               SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?
             )`
        : `INSERT INTO item_tags (vault_id, item_id, tag_id) VALUES (?, ?, ?)`,
      params: guard ? [vaultId, itemId, tag.id, vaultId, itemId, now] : [vaultId, itemId, tag.id],
    })),
    {
      sql: `DELETE FROM collection_items WHERE vault_id = ? AND item_id = ?${guardSql}`,
      params: [vaultId, itemId, ...guardParams],
    },
    ...(collection
      ? [
          {
            sql: guard
              ? `INSERT INTO collection_items (vault_id, collection_id, item_id, added_at)
                   SELECT ?, ?, ?, ? WHERE EXISTS (
                     SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?
                   )`
              : `INSERT INTO collection_items (vault_id, collection_id, item_id, added_at)
                   VALUES (?, ?, ?, ?)`,
            params: guard
              ? [vaultId, collection.id, itemId, now, vaultId, itemId, now]
              : [vaultId, collection.id, itemId, now],
          },
        ]
      : []),
    {
      sql: guard
        ? `UPDATE search_documents SET title = ?, tags = ?, updated_at = ?
             WHERE item_id = ? AND vault_id = ?
               AND EXISTS (
                 SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?
               )`
        : `UPDATE search_documents SET title = ?, tags = ?, updated_at = ?
             WHERE item_id = ? AND vault_id = ?`,
      params: guard
        ? [title, tags.join(" "), now, itemId, vaultId, vaultId, itemId, now]
        : [title, tags.join(" "), now, itemId, vaultId],
    },
    {
      sql: guard
        ? `INSERT OR IGNORE INTO search_documents (item_id, vault_id, title, content, tags, updated_at)
             SELECT ?, ?, ?, '', ?, ? WHERE EXISTS (
               SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?
             )`
        : `INSERT OR IGNORE INTO search_documents (item_id, vault_id, title, content, tags, updated_at)
             VALUES (?, ?, ?, '', ?, ?)`,
      params: guard
        ? [itemId, vaultId, title, tags.join(" "), now, vaultId, itemId, now]
        : [itemId, vaultId, title, tags.join(" "), now],
    },
    {
      sql: guard
        ? `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
             SELECT ?, ?, ?, 'item.metadata', 'item', ?, ?, ? WHERE EXISTS (
               SELECT 1 FROM items WHERE vault_id = ? AND id = ? AND updated_at = ?
             )`
        : `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
             VALUES (?, ?, ?, 'item.metadata', 'item', ?, ?, ?)`,
      params: guard
        ? [
            activityId,
            vaultId,
            authorId,
            itemId,
            JSON.stringify(options.metadata ?? {}),
            now,
            vaultId,
            itemId,
            now,
          ]
        : [activityId, vaultId, authorId, itemId, JSON.stringify(options.metadata ?? {}), now],
    },
  ]);

  const item = await getLiveItem(createDb(plane), plane, vaultId, itemId);
  if (!item) throw new Error("Item was updated but could not be read back from D1.");
  if (guard && item.updatedAt !== now) {
    throw new ApiError(409, "revision_conflict", "The item changed since this revision.", {
      currentRevisionId: item.currentRevisionId,
    });
  }
  return item;
}
