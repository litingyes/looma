import {
  getDataPlane,
  readSelection,
  type CloudflareDataPlane,
  type CloudflareSelection,
} from "./cloudflare";
import { createDb, type Db } from "./db/client";
import { ensureVault } from "./db/vaults";
import type { RequestContext } from "./context";
import { ApiError } from "./errors";

export type Workspace =
  | { mode: "demo" }
  | {
      mode: "live";
      plane: CloudflareDataPlane;
      db: Db;
      selection: CloudflareSelection;
    };

export async function getWorkspace(ctx: RequestContext): Promise<Workspace> {
  if (process.env.DEMO_MODE === "1") return { mode: "demo" };

  const selection = await readSelection(ctx);
  const plane = await getDataPlane(ctx);
  if (!plane || !selection) {
    throw new ApiError(
      409,
      "workspace_not_connected",
      "Cloudflare workspace is not connected. Open /setup/cloudflare first.",
    );
  }

  const vaultId = selection.vaultId || "vault_default";
  const db = createDb(plane);
  try {
    await ensureVault(db, vaultId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("no such table")) {
      throw new ApiError(
        500,
        "d1_schema_missing",
        "D1 schema is missing. Run `wrangler d1 migrations apply looma-db --remote` (or --local) first.",
      );
    }
    throw error;
  }

  return { mode: "live", plane, db, selection: { ...selection, vaultId } };
}

export async function getWorkspaceStatus(ctx: RequestContext) {
  if (process.env.DEMO_MODE === "1") return { demo: true, connected: true };
  const selection = await readSelection(ctx);
  const databaseId = process.env.D1_DATABASE_ID || selection?.databaseId;
  return {
    demo: false,
    connected: Boolean(selection?.readyAt && databaseId),
  };
}
