import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/server/auth";
import { getDataPlane, readSelection } from "@/server/cloudflare";
import { getLiveBlobRef } from "@/server/live";

export const Route = createFileRoute("/api/items/$itemId/blob")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (process.env.DEMO_MODE === "1") {
          return Response.json({ error: "No blob in demo mode." }, { status: 404 });
        }
        const session = await getSessionUser();
        if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });

        try {
          const selection = await readSelection();
          const plane = await getDataPlane();
          if (!selection || !plane) {
            return Response.json({ error: "Connect Cloudflare first." }, { status: 409 });
          }

          const ref = await getLiveBlobRef(plane, selection.vaultId, params.itemId);
          if (!ref) return Response.json({ error: "Blob not found." }, { status: 404 });

          const object = await plane.getObject(ref.key);
          if (!object.ok) {
            return Response.json({ error: "R2 object not found." }, { status: object.status });
          }

          const headers = new Headers();
          headers.set("content-type", ref.mimeType || "application/octet-stream");
          headers.set("cache-control", "private, max-age=60");
          headers.set(
            "content-disposition",
            `${ref.mimeType.startsWith("image/") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(ref.title)}`,
          );
          return new Response(object.body, { headers });
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : "Blob download failed." },
            { status: 500 },
          );
        }
      },
    },
  },
});
