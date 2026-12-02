import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/server/auth";
import { ensureVault, getDataPlane, readSelection } from "@/server/cloudflare";
import { sha256HexBytes } from "@/server/live";

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindFor(mimeType: string, name: string) {
  if (mimeType.startsWith("image/")) return "image" as const;
  if (mimeType === "text/csv" || name.toLowerCase().endsWith(".csv")) return "dataset" as const;
  return "document" as const;
}

export const Route = createFileRoute("/api/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await getSessionUser();
        if (!session) {
          return Response.json({ error: "Sign in first." }, { status: 401 });
        }
        if (process.env.DEMO_MODE === "1") {
          return Response.json(
            { error: "File upload requires a live D1/R2 workspace. Set DEMO_MODE=0." },
            { status: 400 },
          );
        }

        const selection = await readSelection();
        const plane = await getDataPlane();
        if (!selection || !plane) {
          return Response.json(
            { error: "Connect Cloudflare and select an account first." },
            { status: 409 },
          );
        }

        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "Missing file." }, { status: 400 });
        }
        if (file.size === 0) {
          return Response.json({ error: "Empty file." }, { status: 400 });
        }

        const mimeType = file.type || "application/octet-stream";
        const limit = mimeType === "application/pdf" ? MAX_PDF_BYTES : MAX_BYTES;
        if (file.size > limit) {
          return Response.json(
            { error: `File is too large. Limit is ${formatBytes(limit)}.` },
            { status: 413 },
          );
        }

        const vaultId = selection.vaultId || "vault_default";
        const now = Date.now();
        const buffer = await file.arrayBuffer();
        const contentHash = await sha256HexBytes(buffer);
        const blobId = `blb_${crypto.randomUUID().replace(/-/g, "")}`;
        const [existingBlob] = await plane.query<{ storage_key: string }>(
          `SELECT storage_key FROM blobs WHERE vault_id = ? AND content_hash = ? LIMIT 1`,
          [vaultId, contentHash],
        );
        const objectKey = existingBlob?.storage_key ?? `vaults/${vaultId}/blobs/${blobId}`;
        const sourceId = `src_${crypto.randomUUID().replace(/-/g, "")}`;
        const itemId = `itm_${crypto.randomUUID().replace(/-/g, "")}`;
        const revisionId = `rev_${crypto.randomUUID().replace(/-/g, "")}`;
        const activityId = `act_${crypto.randomUUID().replace(/-/g, "")}`;
        const kind = kindFor(mimeType, file.name);
        const description = `${mimeType} · ${formatBytes(file.size)}`;

        await ensureVault(plane, vaultId);
        if (!existingBlob) await plane.putObject(objectKey, buffer, mimeType);

        const [existingCollection] = await plane.query<{ id: string }>(
          `SELECT id FROM collections WHERE vault_id = ? AND name = 'Inbox' LIMIT 1`,
          [vaultId],
        );
        const inboxCollectionId = existingCollection?.id ?? "col_inbox";

        try {
          await plane.batch([
            ...(existingCollection
              ? []
              : [
                  {
                    sql: `INSERT OR IGNORE INTO collections (id, vault_id, name, description, created_by, created_at, updated_at)
                          VALUES ('col_inbox', ?, 'Inbox', NULL, ?, ?, ?)`,
                    params: [vaultId, session.user.id, now, now],
                  },
                ]),
            {
              sql: `INSERT INTO sources
                      (id, vault_id, source_type, origin_uri, domain, captured_at, captured_by, metadata_json, content_hash, parent_source_id, created_at)
                    VALUES (?, ?, 'file_upload', ?, NULL, ?, ?, ?, ?, NULL, ?)`,
              params: [
                sourceId,
                vaultId,
                `r2://${process.env.R2_BUCKET_NAME ?? "looma-blobs"}/${objectKey}`,
                now,
                session.user.id,
                JSON.stringify({ label: file.name }),
                contentHash,
                now,
              ],
            },
            ...(existingBlob
              ? []
              : [
                  {
                    sql: `INSERT INTO blobs
                            (id, vault_id, content_hash, storage_key, mime_type, size_bytes, encryption_mode, status, created_at)
                          VALUES (?, ?, ?, ?, ?, ?, 'standard', 'active', ?)`,
                    params: [blobId, vaultId, contentHash, objectKey, mimeType, file.size, now],
                  },
                ]),
            {
              sql: `INSERT INTO items
                      (id, vault_id, kind, schema_id, zone, title, description, current_revision_id, source_id, status, processing_state, created_by, updated_by, created_at, updated_at, deleted_at)
                    VALUES (?, ?, ?, NULL, 'library', ?, ?, NULL, ?, 'active', 'ready', ?, ?, ?, ?, NULL)`,
              params: [
                itemId,
                vaultId,
                kind,
                file.name,
                description,
                sourceId,
                session.user.id,
                session.user.id,
                now,
                now,
              ],
            },
            {
              sql: `INSERT INTO revisions
                      (id, vault_id, item_id, parent_revision_id, content_format, content_text, content_ref, content_hash, metadata_json, change_type, change_summary, author_id, created_at)
                    VALUES (?, ?, ?, NULL, ?, NULL, ?, ?, ?, 'import', 'Uploaded file', ?, ?)`,
              params: [
                revisionId,
                vaultId,
                itemId,
                mimeType,
                objectKey,
                contentHash,
                JSON.stringify({ fileName: file.name, size: file.size }),
                session.user.id,
                now,
              ],
            },
            {
              sql: `UPDATE items SET current_revision_id = ?, updated_at = ? WHERE vault_id = ? AND id = ?`,
              params: [revisionId, now, vaultId, itemId],
            },
            {
              sql: `INSERT INTO search_documents (item_id, vault_id, title, content, tags, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(item_id) DO UPDATE SET
                      title = excluded.title,
                      content = excluded.content,
                      tags = excluded.tags,
                      updated_at = excluded.updated_at`,
              params: [itemId, vaultId, file.name, `${file.name} ${mimeType}`, kind, now],
            },
            {
              sql: `INSERT OR IGNORE INTO collection_items (vault_id, collection_id, item_id, added_at)
                    VALUES (?, ?, ?, ?)`,
              params: [vaultId, inboxCollectionId, itemId, now],
            },
            {
              sql: `INSERT INTO activities (id, vault_id, actor_id, action, target_type, target_id, metadata_json, created_at)
                    VALUES (?, ?, ?, 'item.upload', 'item', ?, '{}', ?)`,
              params: [activityId, vaultId, session.user.id, itemId, now],
            },
          ]);
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Uploaded to R2 but failed to write D1 metadata.",
            },
            { status: 500 },
          );
        }

        return Response.json({ ok: true, itemId });
      },
    },
  },
});
