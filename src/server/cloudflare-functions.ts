import { createServerFn } from "@tanstack/react-start";
import { serverRequestContext } from "./context";
import { createDb } from "./db/client";
import { ensureVault } from "./db/vaults";
import {
  getCloudflareAccessToken,
  listCloudflareAccounts,
  prepareDataPlane,
  readSelection,
  writeSelection,
  type CloudflareAccount,
} from "./cloudflare";

export const getCloudflareConnection = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    configured: boolean;
    dataConfigured: boolean;
    d1Configured: boolean;
    r2Bucket: string;
    selection: Awaited<ReturnType<typeof readSelection>>;
    accounts: CloudflareAccount[];
    error?: string;
  }> => {
    const ctx = serverRequestContext();
    const selection = await readSelection(ctx);
    const configured = Boolean(
      process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET,
    );
    const d1Configured = Boolean(process.env.D1_DATABASE_ID);
    const r2Bucket = process.env.R2_BUCKET_NAME ?? "looma-blobs";
    if (!configured) {
      return {
        configured: false,
        dataConfigured: d1Configured,
        d1Configured,
        r2Bucket,
        selection,
        accounts: [],
      };
    }

    try {
      const token = await getCloudflareAccessToken(ctx);
      if (!token) {
        return {
          configured: true,
          dataConfigured: d1Configured,
          d1Configured,
          r2Bucket,
          selection,
          accounts: [],
          error: "No Cloudflare token in account cookie.",
        };
      }
      const accounts = await listCloudflareAccounts(token);
      return {
        configured: true,
        dataConfigured: d1Configured,
        d1Configured,
        r2Bucket,
        selection,
        accounts,
      };
    } catch (error) {
      return {
        configured: true,
        dataConfigured: d1Configured,
        d1Configured,
        r2Bucket,
        selection,
        accounts: [],
        error: error instanceof Error ? error.message : "Cloudflare API failed",
      };
    }
  },
);

export const selectCloudflareAccount = createServerFn({ method: "POST" })
  .validator((data: { accountId: string; accountName?: string }) => data)
  .handler(async ({ data }) => {
    const ctx = serverRequestContext();
    const plane = await prepareDataPlane(ctx, data.accountId);
    try {
      await ensureVault(createDb(plane), "vault_default");
    } catch (error) {
      const message = error instanceof Error ? error.message : "D1 bootstrap failed";
      if (message.toLowerCase().includes("no such table")) {
        throw new Error(
          "D1 schema is missing. Run `wrangler d1 migrations apply looma-db --remote` (or --local) first.",
        );
      }
      throw error;
    }
    await writeSelection({
      cloudflareAccountId: data.accountId,
      accountName: data.accountName,
      vaultId: "vault_default",
    });
    return { ok: true };
  });
