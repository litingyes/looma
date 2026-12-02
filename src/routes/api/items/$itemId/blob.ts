import { createFileRoute } from "@tanstack/react-router";
import { serverRequestContext } from "@/server/context";
import { toErrorResponse } from "@/server/http";
import { getBlob } from "@/server/services/blobs";

export const Route = createFileRoute("/api/items/$itemId/blob")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          return await getBlob(serverRequestContext(), params.itemId);
        } catch (error) {
          return toErrorResponse(error);
        }
      },
    },
  },
});
