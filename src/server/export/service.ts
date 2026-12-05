import type { ItemDetail } from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore } from "../demo/store";
import { ApiError } from "../errors";
import { requireViewer } from "../session";
import { getWorkspace, type Workspace } from "../workspace";
import { createZip, type ZipEntry } from "./zip";

export const MAX_EXPORT_BYTES = 25 * 1024 * 1024;

const README = `# Looma vault export

This archive contains a portable snapshot of one Looma vault.

- manifest.json      format version, counts, scope and missing objects
- items.jsonl        item metadata, one JSON object per line
- sources.jsonl      source provenance, including capture snapshots
- revisions.jsonl    revisions; contentText is inline for text revisions
- collections.jsonl  collections and their item ids
- blobs.jsonl        binary objects and their archive paths
- blobs/<id>         original R2 objects
- checksums.sha256   sha256 checksums for every other file

Items in the workspace zone and deleted items are intentionally excluded.
`;

interface ExportItem {
  id: string;
  title: string;
  kind: string;
  zone: string;
  status: string;
  description: string | null;
  currentRevisionId: string | null;
  sourceId: string | null;
  collectionId: string | null;
  collection: string | null;
  createdAt: number;
  updatedAt: number;
}

interface ExportSource {
  id: string;
  sourceType: string;
  originUri: string | null;
  domain: string | null;
  capturedAt: number;
  capturedBy: string;
  metadata: Record<string, unknown>;
  contentHash: string | null;
  createdAt: number;
}

interface ExportRevision {
  id: string;
  itemId: string;
  parentRevisionId: string | null;
  contentFormat: string;
  contentText: string | null;
  contentRef: string | null;
  contentHash: string;
  metadata: Record<string, unknown>;
  changeType: string;
  changeSummary: string;
  authorId: string;
  createdAt: number;
}

interface ExportCollection {
  id: string;
  name: string;
  description: string | null;
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}

interface ExportBlob {
  id: string;
  contentHash: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  role: "revision" | "source" | "unknown";
}

interface ArchiveInput {
  vaultId: string;
  items: ExportItem[];
  sources: ExportSource[];
  revisions: ExportRevision[];
  collections: ExportCollection[];
  blobs: ExportBlob[];
  blobBodies: Map<string, Uint8Array>;
  missingBlobs: string[];
}

interface Archive {
  zip: Uint8Array;
  filename: string;
}

function encoder() {
  return new TextEncoder();
}

function byteLength(value: string) {
  return encoder().encode(value).byteLength;
}

function jsonl(values: unknown[]): Uint8Array {
  return encoder().encode(
    values.map((value) => JSON.stringify(value)).join("\n") + (values.length ? "\n" : ""),
  );
}

function safeJson(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function safeSegment(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function exportFilename(vaultId: string, now: number) {
  const date = new Date(now).toISOString().slice(0, 10);
  return `looma-export-${safeSegment(vaultId) || "vault"}-${date}.zip`;
}

export function assertExportSize(estimatedBytes: number) {
  if (estimatedBytes > MAX_EXPORT_BYTES) {
    throw new ApiError(
      413,
      "export_too_large",
      "This vault is larger than the 25MB export limit. Export individual items instead.",
      { limitBytes: MAX_EXPORT_BYTES, estimatedBytes },
    );
  }
}

function estimateBytes(
  items: Uint8Array,
  sources: Uint8Array,
  revisions: Uint8Array,
  collections: Uint8Array,
  blobs: Uint8Array,
  blobBytes: number,
) {
  const textAndMetadata =
    items.byteLength +
    sources.byteLength +
    revisions.byteLength +
    collections.byteLength +
    blobs.byteLength +
    byteLength(README) +
    4096;
  // 180 bytes per entry is a generous allowance for local + central headers.
  const entryOverhead = 6 * 180 + 512 + (blobBytes > 0 ? 6 * 180 : 0);
  return textAndMetadata + blobBytes + entryOverhead;
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const buffer = data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function assembleArchive(input: ArchiveInput): Promise<Archive> {
  const now = Date.now();
  const items = jsonl(input.items);
  const sources = jsonl(input.sources);
  const revisions = jsonl(input.revisions);
  const collections = jsonl(input.collections);
  const blobs = jsonl(input.blobs);
  const blobBytes = input.blobs.reduce(
    (total, blob) => total + (input.blobBodies.get(blob.id)?.byteLength ?? 0),
    0,
  );

  assertExportSize(estimateBytes(items, sources, revisions, collections, blobs, blobBytes));

  const manifest = encoder().encode(
    `${JSON.stringify(
      {
        formatVersion: 1,
        generator: "looma",
        vaultId: input.vaultId,
        exportedAt: now,
        scope: { zones: ["library", "archive"], excludes: ["workspace", "deleted"] },
        counts: {
          items: input.items.length,
          revisions: input.revisions.length,
          sources: input.sources.length,
          collections: input.collections.length,
          blobs: input.blobs.length,
        },
        missingBlobs: input.missingBlobs,
        limits: { bytes: MAX_EXPORT_BYTES },
      },
      null,
      2,
    )}\n`,
  );

  const dataEntries: ZipEntry[] = [
    { path: "README.md", data: encoder().encode(README) },
    { path: "items.jsonl", data: items },
    { path: "sources.jsonl", data: sources },
    { path: "revisions.jsonl", data: revisions },
    { path: "collections.jsonl", data: collections },
    { path: "blobs.jsonl", data: blobs },
  ];

  for (const blob of input.blobs) {
    const body = input.blobBodies.get(blob.id);
    if (!body) continue;
    dataEntries.push({ path: `blobs/${blob.id}`, data: body });
  }

  const manifestEntry: ZipEntry = { path: "manifest.json", data: manifest };
  const checksumLines: string[] = [];
  for (const entry of [manifestEntry, ...dataEntries]) {
    checksumLines.push(`${await sha256Hex(entry.data)}  ${entry.path}`);
  }
  const checksums = encoder().encode(`${checksumLines.join("\n")}\n`);

  const zip = createZip([
    manifestEntry,
    ...dataEntries,
    { path: "checksums.sha256", data: checksums },
  ]);

  return { zip, filename: exportFilename(input.vaultId, now) };
}

function collectionMap(collections: ExportCollection[]) {
  const byItem = new Map<string, ExportCollection>();
  for (const collection of collections) {
    for (const itemId of collection.itemIds) {
      if (!byItem.has(itemId)) byItem.set(itemId, collection);
    }
  }
  return byItem;
}

async function collectLive(workspace: Extract<Workspace, { mode: "live" }>): Promise<Archive> {
  const vaultId = workspace.selection.vaultId;
  const plane = workspace.plane;

  const [itemRows, sourceRows, revisionRows, collectionRows, blobRows] = await Promise.all([
    plane.query<{
      id: string;
      title: string;
      kind: string;
      zone: string;
      status: string;
      description: string | null;
      current_revision_id: string | null;
      source_id: string | null;
      created_at: number;
      updated_at: number;
    }>(
      `SELECT id, title, kind, zone, status, description, current_revision_id, source_id, created_at, updated_at
         FROM items
        WHERE vault_id = ? AND status != 'deleted' AND zone != 'workspace'
        ORDER BY updated_at DESC`,
      [vaultId],
    ),
    plane.query<{
      id: string;
      source_type: string;
      origin_uri: string | null;
      domain: string | null;
      captured_at: number;
      captured_by: string;
      metadata_json: string;
      content_hash: string | null;
      created_at: number;
    }>(
      `SELECT id, source_type, origin_uri, domain, captured_at, captured_by, metadata_json, content_hash, created_at
         FROM sources WHERE vault_id = ? ORDER BY created_at ASC`,
      [vaultId],
    ),
    plane.query<{
      id: string;
      item_id: string;
      parent_revision_id: string | null;
      content_format: string;
      content_text: string | null;
      content_ref: string | null;
      content_hash: string;
      metadata_json: string;
      change_type: string;
      change_summary: string;
      author_id: string;
      created_at: number;
    }>(
      `SELECT id, item_id, parent_revision_id, content_format, content_text, content_ref, content_hash,
              metadata_json, change_type, change_summary, author_id, created_at
         FROM revisions
        WHERE vault_id = ?
          AND item_id IN (SELECT id FROM items WHERE vault_id = ? AND status != 'deleted' AND zone != 'workspace')
        ORDER BY item_id ASC, created_at ASC`,
      [vaultId, vaultId],
    ),
    plane.query<{
      id: string;
      name: string;
      description: string | null;
      created_at: number;
      updated_at: number;
      item_ids: string | null;
    }>(
      `SELECT c.id, c.name, c.description, c.created_at, c.updated_at,
              (SELECT group_concat(ci.item_id, '|')
                 FROM collection_items ci
                WHERE ci.vault_id = c.vault_id AND ci.collection_id = c.id) AS item_ids
         FROM collections c WHERE c.vault_id = ? ORDER BY c.name COLLATE NOCASE ASC`,
      [vaultId],
    ),
    plane.query<{
      id: string;
      content_hash: string;
      storage_key: string;
      mime_type: string;
      size_bytes: number;
      created_at: number;
    }>(
      `SELECT id, content_hash, storage_key, mime_type, size_bytes, created_at
         FROM blobs WHERE vault_id = ? AND status = 'active' ORDER BY created_at ASC`,
      [vaultId],
    ),
  ]);

  const includedItemIds = new Set(itemRows.map((item) => item.id));
  const collections: ExportCollection[] = collectionRows.map((collection) => ({
    id: collection.id,
    name: collection.name,
    description: collection.description,
    itemIds: (collection.item_ids ? collection.item_ids.split("|") : []).filter((id) =>
      includedItemIds.has(id),
    ),
    createdAt: Number(collection.created_at),
    updatedAt: Number(collection.updated_at),
  }));
  const byItem = collectionMap(collections);

  const items: ExportItem[] = itemRows.map((item) => {
    const collection = byItem.get(item.id);
    return {
      id: item.id,
      title: item.title,
      kind: item.kind,
      zone: item.zone,
      status: item.status,
      description: item.description,
      currentRevisionId: item.current_revision_id,
      sourceId: item.source_id,
      collectionId: collection?.id ?? null,
      collection: collection?.name ?? null,
      createdAt: Number(item.created_at),
      updatedAt: Number(item.updated_at),
    };
  });

  const includedSourceIds = new Set(items.map((item) => item.sourceId).filter(Boolean));
  const sources: ExportSource[] = sourceRows
    .filter((source) => includedSourceIds.size === 0 || includedSourceIds.has(source.id))
    .map((source) => ({
      id: source.id,
      sourceType: source.source_type,
      originUri: source.origin_uri,
      domain: source.domain,
      capturedAt: Number(source.captured_at),
      capturedBy: source.captured_by,
      metadata: safeJson(source.metadata_json),
      contentHash: source.content_hash,
      createdAt: Number(source.created_at),
    }));

  const revisions: ExportRevision[] = revisionRows.map((revision) => ({
    id: revision.id,
    itemId: revision.item_id,
    parentRevisionId: revision.parent_revision_id,
    contentFormat: revision.content_format,
    contentText: revision.content_text,
    contentRef: revision.content_ref,
    contentHash: revision.content_hash,
    metadata: safeJson(revision.metadata_json),
    changeType: revision.change_type,
    changeSummary: revision.change_summary,
    authorId: revision.author_id,
    createdAt: Number(revision.created_at),
  }));

  const sourceBlobIds = new Set(
    sources
      .map((source) =>
        typeof source.metadata.snapshotBlobId === "string" ? source.metadata.snapshotBlobId : null,
      )
      .filter((id): id is string => Boolean(id)),
  );

  const referencedStorageKeys = new Set(
    revisions.map((revision) => revision.contentRef).filter((key): key is string => Boolean(key)),
  );

  // Only export blobs that belong to an included revision or source. This keeps
  // workspace/deleted blobs out of agent exports.
  const blobs: ExportBlob[] = blobRows
    .filter((blob) => referencedStorageKeys.has(blob.storage_key) || sourceBlobIds.has(blob.id))
    .map((blob) => ({
      id: blob.id,
      contentHash: blob.content_hash,
      storageKey: blob.storage_key,
      mimeType: blob.mime_type,
      sizeBytes: Number(blob.size_bytes),
      createdAt: Number(blob.created_at),
      role: sourceBlobIds.has(blob.id) ? "source" : "revision",
    }));

  const estimatedBlobBytes = blobs.reduce((total, blob) => total + blob.sizeBytes, 0);
  const textEstimate =
    jsonl(items).byteLength +
    jsonl(sources).byteLength +
    jsonl(revisions).byteLength +
    jsonl(collections).byteLength +
    jsonl(blobs).byteLength +
    byteLength(README) +
    8192;
  assertExportSize(textEstimate + estimatedBlobBytes);

  const blobBodies = new Map<string, Uint8Array>();
  const missingBlobs: string[] = [];
  let runningBytes = textEstimate;

  for (const blob of blobs) {
    try {
      const object = await plane.getObject(blob.storageKey);
      if (!object.ok) {
        missingBlobs.push(blob.id);
        continue;
      }
      const body = new Uint8Array(await object.arrayBuffer());
      runningBytes += body.byteLength;
      assertExportSize(runningBytes);
      blobBodies.set(blob.id, body);
    } catch (error) {
      console.error("Could not read an exported blob", error);
      missingBlobs.push(blob.id);
    }
  }

  return assembleArchive({
    vaultId,
    items,
    sources,
    revisions,
    collections,
    blobs,
    blobBodies,
    missingBlobs,
  });
}

async function collectDemo(): Promise<Archive> {
  const store = demoStore();
  const items: ExportItem[] = store.items
    .filter((item) => item.status !== "deleted" && item.zone !== "workspace")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((item) => ({
      id: item.id,
      title: item.title,
      kind: item.kind,
      zone: item.zone,
      status: item.status,
      description: item.excerpt,
      currentRevisionId: item.currentRevisionId ?? item.revisions[0]?.id ?? null,
      sourceId: `src_${item.id}`,
      collectionId: item.collectionId ?? null,
      collection: item.collection ?? null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }));

  const collections: ExportCollection[] = store.collections
    .map((collection) => ({
      id: collection.id,
      name: collection.name,
      description: collection.description,
      itemIds: items.filter((item) => item.collectionId === collection.id).map((item) => item.id),
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const byItem = collectionMap(collections);
  for (const item of items) {
    const collection = byItem.get(item.id);
    if (collection) {
      item.collectionId = collection.id;
      item.collection = collection.name;
    }
  }

  const sources: ExportSource[] = store.items
    .filter((item) => item.status !== "deleted" && item.zone !== "workspace")
    .map((item) => ({
      id: `src_${item.id}`,
      sourceType: item.source.type,
      originUri: item.source.uri ?? null,
      domain: (() => {
        if (!item.source.uri) return null;
        try {
          return new URL(item.source.uri).hostname;
        } catch {
          return null;
        }
      })(),
      capturedAt: item.createdAt,
      capturedBy: "demo_user",
      metadata: { label: item.source.label },
      contentHash: item.currentContentHash ?? null,
      createdAt: item.createdAt,
    }));

  const revisions: ExportRevision[] = store.items
    .filter((item) => item.status !== "deleted" && item.zone !== "workspace")
    .flatMap((item) =>
      item.revisions.map((revision) => ({
        id: revision.id,
        itemId: item.id,
        parentRevisionId: null,
        contentFormat: revision.format,
        contentText: revision.id === item.currentRevisionId ? item.content : null,
        contentRef: null,
        contentHash: item.currentContentHash ?? "",
        metadata: {},
        changeType: revision.changeType,
        changeSummary: revision.summary,
        authorId: revision.author,
        createdAt: revision.createdAt,
      })),
    );

  return assembleArchive({
    vaultId: "vault_default",
    items,
    sources,
    revisions,
    collections,
    blobs: [],
    blobBodies: new Map(),
    missingBlobs: [],
  });
}

export async function exportVault(ctx: RequestContext): Promise<Archive> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);

  if (workspace.mode === "demo") {
    return collectDemo();
  }

  const archive = await collectLive(workspace);

  try {
    await workspace.plane.query(
      `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, 'vault.export', 'vault', NULL, '{}', ?)`,
      [
        `act_${crypto.randomUUID().replace(/-/g, "")}`,
        workspace.selection.vaultId,
        viewer.id,
        Date.now(),
      ],
    );
  } catch (error) {
    console.error("Could not record the vault export activity", error);
  }

  return archive;
}

export function isExportableItem(item: ItemDetail) {
  if (!item.content) return false;
  const current = item.revisions.find((revision) => revision.id === item.currentRevisionId);
  const format = current?.format ?? item.revisions[0]?.format ?? "text/markdown";
  return /^(text\/|application\/json)/.test(format);
}

export function formatItemMarkdown(item: ItemDetail) {
  const current = item.revisions.find((revision) => revision.id === item.currentRevisionId);
  const frontMatter = [
    "---",
    `id: ${JSON.stringify(item.id)}`,
    `title: ${JSON.stringify(item.title)}`,
    `kind: ${JSON.stringify(item.kind)}`,
    `zone: ${JSON.stringify(item.zone)}`,
    `status: ${JSON.stringify(item.status)}`,
    `collection: ${item.collection ? JSON.stringify(item.collection) : "null"}`,
    `collection_id: ${item.collectionId ? JSON.stringify(item.collectionId) : "null"}`,
    `tags: ${JSON.stringify(item.tags)}`,
    `source_type: ${JSON.stringify(item.source.type)}`,
    `source_label: ${JSON.stringify(item.source.label)}`,
    `source_uri: ${item.source.uri ? JSON.stringify(item.source.uri) : "null"}`,
    `created_at: ${item.createdAt}`,
    `updated_at: ${item.updatedAt}`,
    `current_revision_id: ${item.currentRevisionId ? JSON.stringify(item.currentRevisionId) : "null"}`,
    `current_revision_format: ${JSON.stringify(current?.format ?? "text/markdown")}`,
    `content_hash: ${item.currentContentHash ? JSON.stringify(item.currentContentHash) : "null"}`,
    "---",
  ].join("\n");

  return `${frontMatter}\n\n${item.content}\n`;
}

export function itemExportFilename(item: ItemDetail) {
  const slug = item.title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `looma-${slug || "item"}-${safeSegment(item.id) || "item"}.md`;
}
