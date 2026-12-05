import { createServerFn } from "@tanstack/react-start";
import type { SetupAction, WorkspaceReadiness, WorkspaceSetup } from "@/lib/types";
import { getAgentStoreKind } from "./agent/store";
import {
  getCloudflareAccessToken,
  listCloudflareAccounts,
  readSelection,
  writeSelection,
  type CloudflareAccount,
  type CloudflareSelection,
} from "./cloudflare";
import { serverRequestContext } from "./context";
import { ApiError } from "./errors";
import { assertSameOrigin } from "./origin";
import { requireViewer } from "./session";
import { SETUP_VAULT_ID, isSetupAction, readSetupConfig } from "./setup/constants";
import { emptyPlan } from "./setup/plan";
import { LOOMA_MIGRATIONS } from "./setup/schema";
import { applySetupStep, inspectWorkspace, selectionForAccount } from "./setup/service";

function oauthConfigured() {
  return Boolean(process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Cloudflare API request failed.";
}

async function loadAccounts(token: string): Promise<{
  accounts: CloudflareAccount[];
  error?: string;
}> {
  try {
    return { accounts: await listCloudflareAccounts(token) };
  } catch (error) {
    return { accounts: [], error: errorText(error) };
  }
}

function normalizeSelection(selection: CloudflareSelection): CloudflareSelection {
  return { ...selection, vaultId: selection.vaultId || SETUP_VAULT_ID };
}

export const getWorkspaceSetup = createServerFn({ method: "GET" }).handler(
  async (): Promise<WorkspaceSetup> => {
    const ctx = serverRequestContext();
    const viewer = await requireViewer(ctx);
    const agentStore = { kind: await getAgentStoreKind() };

    if (process.env.DEMO_MODE === "1") {
      return {
        demo: true,
        configured: false,
        viewer,
        account: null,
        accounts: [],
        selectionReady: false,
        readiness: null,
      };
    }

    const configured = oauthConfigured();
    const rawSelection = await readSelection(ctx);
    const selection = rawSelection ? normalizeSelection(rawSelection) : null;
    const account = selection
      ? { id: selection.cloudflareAccountId, name: selection.accountName ?? "" }
      : null;
    const base = {
      demo: false,
      configured,
      viewer,
      account,
      selectionReady: Boolean(selection?.readyAt),
    };

    if (!configured) {
      return {
        ...base,
        accounts: [],
        readiness: emptyPlan(
          {
            ready: false,
            message:
              "Cloudflare OAuth is not configured. Set CLOUDFLARE_OAUTH_CLIENT_SECRET and BETTER_AUTH_SECRET.",
          },
          {
            selected: account,
            accountsAvailable: false,
            mismatch: false,
          },
          agentStore,
        ),
      };
    }

    const token = await getCloudflareAccessToken(ctx);
    if (!token) {
      return {
        ...base,
        accounts: [],
        readiness: emptyPlan(
          {
            ready: false,
            message: "The Cloudflare access token is missing or expired. Sign in again.",
          },
          {
            selected: account,
            accountsAvailable: false,
            mismatch: false,
          },
          agentStore,
        ),
      };
    }

    const { accounts, error } = await loadAccounts(token);
    if (!selection) {
      return {
        ...base,
        accounts,
        error,
        readiness: emptyPlan(
          { ready: true },
          {
            selected: null,
            accountsAvailable: accounts.length > 0,
            accountsError: error,
            mismatch: false,
          },
          agentStore,
        ),
      };
    }

    const inspection = await inspectWorkspace({
      token,
      selection,
      config: readSetupConfig(),
      accountsCount: accounts.length,
      accountsError: error,
    });

    return { ...base, accounts, error, readiness: inspection.readiness };
  },
);

export const selectCloudflareAccount = createServerFn({ method: "POST" })
  .validator((data: { accountId: string }) => data)
  .handler(async ({ data }) => {
    assertSameOrigin();
    const ctx = serverRequestContext();
    await requireViewer(ctx);

    const token = await getCloudflareAccessToken(ctx);
    if (!token) {
      throw new ApiError(
        409,
        "cloudflare_connection_missing",
        "Cloudflare access token is missing. Sign in again.",
      );
    }

    const accounts = await listCloudflareAccounts(token);
    const selection = selectionForAccount(accounts, data.accountId);
    await writeSelection(selection);
    return { ok: true as const };
  });

export const provisionWorkspaceStep = createServerFn({ method: "POST" })
  .validator((data: { step: SetupAction; consent: boolean }) => data)
  .handler(async ({ data }): Promise<WorkspaceReadiness> => {
    assertSameOrigin();
    const ctx = serverRequestContext();
    await requireViewer(ctx);

    if (!isSetupAction(data.step)) {
      throw new ApiError(400, "setup_step_invalid", "Unknown setup step.");
    }

    const rawSelection = await readSelection(ctx);
    if (!rawSelection) {
      throw new ApiError(
        409,
        "workspace_not_connected",
        "Select a Cloudflare account before provisioning resources.",
      );
    }

    const token = await getCloudflareAccessToken(ctx);
    if (!token) {
      throw new ApiError(
        409,
        "cloudflare_connection_missing",
        "Cloudflare access token is missing. Sign in again.",
      );
    }

    const result = await applySetupStep({
      token,
      selection: normalizeSelection(rawSelection),
      config: readSetupConfig(),
      accountsCount: 1,
      step: data.step,
      consent: data.consent,
      migrations: LOOMA_MIGRATIONS,
    });

    await writeSelection(result.selection);
    return result.readiness;
  });

export const finalizeWorkspace = createServerFn({ method: "POST" }).handler(
  async (): Promise<WorkspaceReadiness> => {
    assertSameOrigin();
    const ctx = serverRequestContext();
    await requireViewer(ctx);

    const rawSelection = await readSelection(ctx);
    if (!rawSelection) {
      throw new ApiError(
        409,
        "workspace_not_connected",
        "Select a Cloudflare account before entering the workspace.",
      );
    }

    const token = await getCloudflareAccessToken(ctx);
    if (!token) {
      throw new ApiError(
        409,
        "cloudflare_connection_missing",
        "Cloudflare access token is missing. Sign in again.",
      );
    }

    const selection = normalizeSelection(rawSelection);
    const inspection = await inspectWorkspace({
      token,
      selection,
      config: readSetupConfig(),
      accountsCount: 1,
    });

    const next: CloudflareSelection = { ...selection };
    if (inspection.resolved.database) next.databaseId = inspection.resolved.database.id;
    next.bucketName = inspection.resolved.bucketName;
    if (inspection.readiness.ready) {
      next.readyAt = Date.now();
    } else {
      delete next.readyAt;
    }

    await writeSelection(next);
    return inspection.readiness;
  },
);
