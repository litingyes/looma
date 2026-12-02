import { createFileRoute } from "@tanstack/react-router";
import { serverRequestContext } from "@/server/context";
import { toErrorResponse } from "@/server/http";
import { uploadFile } from "@/server/services/uploads";

export const Route = createFileRoute("/api/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const form = await request.formData();
          const file = form.get("file");
          if (!(file instanceof File)) {
            return Response.json(
              { error: { code: "missing_file", message: "Missing file." } },
              { status: 400 },
            );
          }

          const result = await uploadFile(serverRequestContext(), file);
          return Response.json({ ok: true, ...result });
        } catch (error) {
          return toErrorResponse(error);
        }
      },
    },
  },
});
