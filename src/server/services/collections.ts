import type { Collection, Zone } from "@/lib/types";
import type { RequestContext } from "../context";
import { demoStore, ensureDemoCollection } from "../demo/store";
import { ApiError } from "../errors";
import { COLLECTION_NAME_MAX, findCollectionByName } from "../db/taxonomy";
import { requireViewer } from "../session";
import { getWorkspace, type Workspace } from "../workspace";

type LiveWorkspace = Extract<Workspace, { mode: "live" }>;

export interface CreateCollectionInput {
  name: string;
  description?: string | null;
}

export interface UpdateCollectionInput {
  name?: string;
  description?: string | null;
}

interface CollectionRow {
  id: string;
  name: string;
  description: string | null;
  item_count: number;
  created_at: number;
  updated_at: number;
}

function parseName(value: string): string {
  const name = value.trim();
  if (!name) throw new ApiError(400, "invalid_collection_name", "Give the collection a name.");
  if (name.length > COLLECTION_NAME_MAX) {
    throw new ApiError(
      400,
      "invalid_collection_name",
      `Collection names are limited to ${COLLECTION_NAME_MAX} characters.`,
    );
  }
  return name;
}

function parseDescription(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const description = value.trim();
  if (description.length > 500) {
    throw new ApiError(400, "invalid_collection_description", "Description is too long.");
  }
  return description || null;
}

function toCollection(row: CollectionRow): Collection {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    itemCount: Number(row.item_count ?? 0),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function demoCollection(
  collection: {
    id: string;
    name: string;
    description: string | null;
    createdAt: number;
    updatedAt: number;
  },
  itemCount: number,
): Collection {
  return {
    id: collection.id,
    name: collection.name,
    description: collection.description ?? undefined,
    itemCount,
    createdAt: collection.createdAt,
    updatedAt: collection.updatedAt,
  };
}

function demoCount(collectionId: string, zones?: Zone[]) {
  return demoStore().items.filter(
    (item) =>
      item.status === "active" &&
      item.collectionId === collectionId &&
      (!zones?.length || zones.includes(item.zone)),
  ).length;
}

async function loadLiveCollection(
  workspace: LiveWorkspace,
  collectionId: string,
): Promise<CollectionRow> {
  const [row] = await workspace.plane.query<CollectionRow>(
    `SELECT c.id, c.name, c.description, c.created_at, c.updated_at,
            (SELECT COUNT(*)
               FROM collection_items ci
               JOIN items i ON i.vault_id = ci.vault_id AND i.id = ci.item_id
              WHERE ci.vault_id = c.vault_id AND ci.collection_id = c.id AND i.status = 'active') AS item_count
       FROM collections c
      WHERE c.vault_id = ? AND c.id = ?
      LIMIT 1`,
    [workspace.selection.vaultId, collectionId],
  );
  if (!row) throw new ApiError(404, "collection_not_found", "Collection not found.");
  return row;
}

export async function listCollections(
  ctx: RequestContext,
  options: { zones?: Zone[] } = {},
): Promise<Collection[]> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);

  if (workspace.mode === "demo") {
    const store = demoStore();
    return store.collections
      .map((collection) => demoCollection(collection, demoCount(collection.id, options.zones)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Zones are a closed enum owned by this module, so interpolating them is safe
  // and keeps the correlated count subquery readable.
  const zoneFilter = options.zones?.length
    ? ` AND i.zone IN (${options.zones.map((zone) => `'${zone}'`).join(",")})`
    : "";
  const rows = await workspace.plane.query<CollectionRow>(
    `SELECT c.id, c.name, c.description, c.created_at, c.updated_at,
            (SELECT COUNT(*)
               FROM collection_items ci
               JOIN items i ON i.vault_id = ci.vault_id AND i.id = ci.item_id
              WHERE ci.vault_id = c.vault_id AND ci.collection_id = c.id AND i.status = 'active'${zoneFilter}) AS item_count
       FROM collections c
      WHERE c.vault_id = ?
      ORDER BY c.name COLLATE NOCASE ASC`,
    [workspace.selection.vaultId],
  );

  return rows.map(toCollection);
}

export async function createCollection(
  ctx: RequestContext,
  input: CreateCollectionInput,
): Promise<Collection> {
  const viewer = await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  const name = parseName(input.name);
  const description = parseDescription(input.description);

  if (workspace.mode === "demo") {
    const existing = demoStore().collections.find((collection) => collection.name === name);
    if (existing)
      throw new ApiError(409, "collection_name_taken", "That collection name is taken.");

    const now = Date.now();
    const collection = ensureDemoCollection(name);
    collection.description = description;
    collection.createdAt = now;
    collection.updatedAt = now;
    return demoCollection(collection, 0);
  }

  const existing = await findCollectionByName(workspace.plane, workspace.selection.vaultId, name);
  if (existing) throw new ApiError(409, "collection_name_taken", "That collection name is taken.");

  const now = Date.now();
  const id = `col_${crypto.randomUUID().replace(/-/g, "")}`;
  await workspace.plane.query(
    `INSERT INTO collections (id, vault_id, name, description, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, workspace.selection.vaultId, name, description, viewer.id, now, now],
  );

  return {
    id,
    name,
    description: description ?? undefined,
    itemCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateCollection(
  ctx: RequestContext,
  collectionId: string,
  input: UpdateCollectionInput,
): Promise<Collection> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);

  if (input.name === undefined && input.description === undefined) {
    throw new ApiError(400, "no_changes", "Provide a name or description to update.");
  }

  const nextName = input.name === undefined ? undefined : parseName(input.name);
  const nextDescription =
    input.description === undefined ? undefined : parseDescription(input.description);

  if (workspace.mode === "demo") {
    const store = demoStore();
    const collection = store.collections.find((candidate) => candidate.id === collectionId);
    if (!collection) throw new ApiError(404, "collection_not_found", "Collection not found.");

    if (nextName && nextName !== collection.name) {
      if (
        store.collections.some(
          (candidate) => candidate.id !== collectionId && candidate.name === nextName,
        )
      ) {
        throw new ApiError(409, "collection_name_taken", "That collection name is taken.");
      }
      store.items = store.items.map((item) =>
        item.collectionId === collectionId ? { ...item, collection: nextName } : item,
      );
      collection.name = nextName;
    }
    if (nextDescription !== undefined) collection.description = nextDescription;
    collection.updatedAt = Date.now();

    return demoCollection(collection, demoCount(collectionId));
  }

  const current = await loadLiveCollection(workspace, collectionId);
  if (nextName && nextName !== current.name) {
    const [conflict] = await workspace.plane.query<{ id: string }>(
      `SELECT id FROM collections WHERE vault_id = ? AND name = ? AND id != ? LIMIT 1`,
      [workspace.selection.vaultId, nextName, collectionId],
    );
    if (conflict) {
      throw new ApiError(409, "collection_name_taken", "That collection name is taken.");
    }
  }

  const now = Date.now();
  await workspace.plane.query(
    `UPDATE collections SET name = ?, description = ?, updated_at = ?
      WHERE vault_id = ? AND id = ?`,
    [
      nextName ?? current.name,
      nextDescription !== undefined ? nextDescription : current.description,
      now,
      workspace.selection.vaultId,
      collectionId,
    ],
  );

  const updated = await loadLiveCollection(workspace, collectionId);
  return toCollection(updated);
}

export async function deleteCollection(ctx: RequestContext, collectionId: string): Promise<void> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);

  if (workspace.mode === "demo") {
    const store = demoStore();
    const existing = store.collections.find((collection) => collection.id === collectionId);
    if (!existing) throw new ApiError(404, "collection_not_found", "Collection not found.");
    store.collections = store.collections.filter((collection) => collection.id !== collectionId);
    store.items = store.items.map((item) =>
      item.collectionId === collectionId
        ? { ...item, collection: undefined, collectionId: undefined }
        : item,
    );
    return;
  }

  await loadLiveCollection(workspace, collectionId);
  await workspace.plane.batch([
    {
      sql: `DELETE FROM collection_items WHERE vault_id = ? AND collection_id = ?`,
      params: [workspace.selection.vaultId, collectionId],
    },
    {
      sql: `DELETE FROM collections WHERE vault_id = ? AND id = ?`,
      params: [workspace.selection.vaultId, collectionId],
    },
  ]);
}
