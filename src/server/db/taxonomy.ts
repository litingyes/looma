import type { CloudflareDataPlane } from "../cloudflare";

export interface CollectionRef {
  id: string;
  name: string;
}

export interface TagRef {
  id: string;
  name: string;
}

const COLLECTION_NAME_MAX = 80;
const TAG_NAME_MAX = 40;

export function normalizeCollectionName(value: string) {
  return value.trim().slice(0, COLLECTION_NAME_MAX);
}

export async function findCollectionByName(
  plane: CloudflareDataPlane,
  vaultId: string,
  name: string,
): Promise<CollectionRef | null> {
  const [row] = await plane.query<CollectionRef>(
    `SELECT id, name FROM collections WHERE vault_id = ? AND name = ? LIMIT 1`,
    [vaultId, name],
  );
  return row ?? null;
}

export async function ensureCollection(
  plane: CloudflareDataPlane,
  vaultId: string,
  name: string,
  authorId: string,
): Promise<CollectionRef> {
  const normalized = normalizeCollectionName(name) || "Inbox";
  const existing = await findCollectionByName(plane, vaultId, normalized);
  if (existing) return existing;

  const now = Date.now();
  const id = `col_${crypto.randomUUID().replace(/-/g, "")}`;
  await plane.query(
    `INSERT OR IGNORE INTO collections (id, vault_id, name, description, created_by, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?)`,
    [id, vaultId, normalized, authorId, now, now],
  );

  const created = await findCollectionByName(plane, vaultId, normalized);
  if (!created) throw new Error(`Could not create the "${normalized}" collection.`);
  return created;
}

export function normalizeTagNames(values: string[] | undefined) {
  return Array.from(
    new Set((values ?? []).map((tag) => tag.trim().slice(0, TAG_NAME_MAX)).filter(Boolean)),
  ).slice(0, 20);
}

export async function resolveTags(
  plane: CloudflareDataPlane,
  vaultId: string,
  names: string[],
): Promise<TagRef[]> {
  const tags: TagRef[] = [];
  const now = Date.now();

  for (const name of names) {
    const [existing] = await plane.query<TagRef>(
      `SELECT id, name FROM tags WHERE vault_id = ? AND name = ? LIMIT 1`,
      [vaultId, name],
    );
    if (existing) {
      tags.push(existing);
      continue;
    }

    const id = `tag_${crypto.randomUUID().replace(/-/g, "")}`;
    await plane.query(
      `INSERT OR IGNORE INTO tags (id, vault_id, name, color, created_at) VALUES (?, ?, ?, NULL, ?)`,
      [id, vaultId, name, now],
    );
    const [created] = await plane.query<TagRef>(
      `SELECT id, name FROM tags WHERE vault_id = ? AND name = ? LIMIT 1`,
      [vaultId, name],
    );
    if (created) tags.push(created);
  }

  return tags;
}

export { COLLECTION_NAME_MAX, TAG_NAME_MAX };
