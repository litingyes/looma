import { createServerFn } from "@tanstack/react-start";
import {
  getCloudflareAccessToken,
  listCloudflareAccounts,
  readSelection,
  writeSelection,
  type CloudflareAccount,
} from "./cloudflare";

export const getCloudflareConnection = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    configured: boolean;
    selection: Awaited<ReturnType<typeof readSelection>>;
    accounts: CloudflareAccount[];
    error?: string;
  }> => {
    const selection = await readSelection();
    const configured = Boolean(
      process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET,
    );
    if (!configured) {
      return { configured: false, selection, accounts: [] };
    }

    try {
      const token = await getCloudflareAccessToken();
      if (!token)
        return {
          configured: true,
          selection,
          accounts: [],
          error: "No Cloudflare token in account cookie.",
        };
      const accounts = await listCloudflareAccounts(token);
      return { configured: true, selection, accounts };
    } catch (error) {
      return {
        configured: true,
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
    await writeSelection({
      cloudflareAccountId: data.accountId,
      accountName: data.accountName,
      vaultId: "vault_default",
    });
    return { ok: true };
  });
