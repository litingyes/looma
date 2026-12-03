import type { RequestContext } from "../context";
import { ApiError } from "../errors";
import { getLiveBlobRef } from "../live";
import { requireViewer } from "../session";
import { getWorkspace } from "../workspace";

export async function getBlob(ctx: RequestContext, itemId: string): Promise<Response> {
  await requireViewer(ctx);
  const workspace = await getWorkspace(ctx);
  if (workspace.mode === "demo") {
    throw new ApiError(404, "blob_not_found", "No blob in demo mode.");
  }

  const ref = await getLiveBlobRef(workspace.db, workspace.selection.vaultId, itemId, {
    allowWorkspace: !ctx.actor,
  });
  if (!ref) throw new ApiError(404, "blob_not_found", "Blob not found.");

  const object = await workspace.plane.getObject(ref.key);
  if (!object.ok) {
    throw new ApiError(object.status || 404, "r2_object_not_found", "R2 object not found.");
  }

  const headers = new Headers();
  headers.set("content-type", ref.mimeType || "application/octet-stream");
  headers.set("cache-control", "private, max-age=60");
  headers.set(
    "content-disposition",
    `${ref.mimeType.startsWith("image/") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(ref.title)}`,
  );

  return new Response(object.body, { headers });
}
