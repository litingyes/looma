import type { SetupAction, SetupStep, WorkspaceReadiness } from "@/lib/types";
import type { CloudflareAccount, CloudflareSelection } from "../cloudflare";
import {
  CloudflareAccountAdmin,
  CloudflareApiError,
  CloudflareDataPlane,
  isCloudflareConflict,
} from "../cloudflare";
import { createDb } from "../db/client";
import { ensureVault } from "../db/vaults";
import { ApiError } from "../errors";
import { getAgentStoreKind } from "../agent/store";
import {
  REQUIRED_TABLES,
  SETUP_VAULT_ID,
  type SetupConfig,
  type SetupMigration,
} from "./constants";
import { planSetup, type SetupPlanInput } from "./plan";

export interface InspectWorkspaceInput {
  token: string;
  selection: CloudflareSelection;
  config: SetupConfig;
  accountsCount: number;
  accountsError?: string;
}

export interface InspectWorkspaceResult {
  readiness: WorkspaceReadiness;
  resolved: {
    database?: { id: string; name: string };
    bucketName: string;
  };
}

type ResourceStatus = "ready" | "missing" | "blocked" | "unknown";

function errorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Cloudflare API request failed.";
}

function isAuthError(error: unknown) {
  if (error instanceof CloudflareApiError) {
    return error.status === 401 || error.status === 403;
  }
  return error instanceof Error && /authentication|authoriz|permission|scope/i.test(error.message);
}

function blockedMessage(error: unknown) {
  const message = errorMessage(error);
  if (isAuthError(error)) {
    return `${message} Re-authorize Cloudflare with d1.read, d1.write, workers-r2.read and workers-r2.write.`;
  }
  return message;
}

async function probeSchema(plane: CloudflareDataPlane): Promise<string[]> {
  const rows = await plane.query<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')",
  );
  const present = new Set(rows.map((row) => row.name));
  return REQUIRED_TABLES.filter((table) => !present.has(table));
}

function isRetryableSchemaError(error: unknown) {
  return /not found|not available|unavailable|temporar|internal|timeout|timed out/i.test(
    errorMessage(error),
  );
}

async function probeSchemaWithRetry(
  plane: CloudflareDataPlane,
  retryDelays: readonly number[] = [300, 600, 1000],
): Promise<string[]> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await probeSchema(plane);
    } catch (error) {
      const delay = retryDelays[attempt];
      if (delay === undefined || !isRetryableSchemaError(error)) throw error;
      await sleep(delay);
    }
  }
}

export async function inspectWorkspace(
  input: InspectWorkspaceInput,
): Promise<InspectWorkspaceResult> {
  const { token, selection, config } = input;
  const mismatch = Boolean(
    config.pinnedAccountId && config.pinnedAccountId !== selection.cloudflareAccountId,
  );
  const admin = new CloudflareAccountAdmin(token, selection.cloudflareAccountId);

  const bucketResult = mismatch
    ? null
    : admin.getBucket(config.bucketName).then(
        (exists) => ({ status: exists ? ("ready" as const) : ("missing" as const) }),
        (error: unknown) => ({ status: "blocked" as const, message: blockedMessage(error) }),
      );

  let databaseStatus: ResourceStatus = "unknown";
  let databaseMessage: string | undefined;
  let database: { id: string; name: string } | null = null;

  if (!mismatch) {
    try {
      if (config.pinnedDatabaseId) {
        database = await admin.getDatabase(config.pinnedDatabaseId);
        if (database) {
          databaseStatus = "ready";
          databaseMessage = `${database.name || config.databaseName} · ${database.id.slice(0, 8)}…`;
        } else {
          databaseStatus = "missing";
          databaseMessage = `D1_DATABASE_ID (${config.pinnedDatabaseId}) was not found in this account.`;
        }
      } else {
        if (selection.databaseId) {
          database = await admin.getDatabase(selection.databaseId);
        }
        if (!database) {
          const databases = await admin.listDatabases(config.databaseName);
          database = databases.find((item) => item.name === config.databaseName) ?? null;
        }
        databaseStatus = database ? "ready" : "missing";
        if (database) {
          databaseMessage = `${database.name || config.databaseName} · ${database.id.slice(0, 8)}…`;
        }
      }
    } catch (error) {
      databaseStatus = "blocked";
      databaseMessage = blockedMessage(error);
    }
  }

  let schemaStatus: ResourceStatus = "unknown";
  let schemaMessage: string | undefined;
  let vaultStatus: ResourceStatus = "unknown";
  let vaultMessage: string | undefined;

  if (database) {
    const plane = new CloudflareDataPlane(
      token,
      selection.cloudflareAccountId,
      database.id,
      config.bucketName,
    );
    try {
      const missingTables = await probeSchemaWithRetry(plane);
      if (missingTables.length > 0) {
        schemaStatus = "missing";
      } else {
        schemaStatus = "ready";
        try {
          const vaults = await plane.query<{ id: string }>(
            "SELECT id FROM vaults WHERE id = ? LIMIT 1",
            [config.vaultId],
          );
          vaultStatus = vaults.length > 0 ? "ready" : "missing";
        } catch (error) {
          vaultStatus = "blocked";
          vaultMessage = blockedMessage(error);
        }
      }
    } catch (error) {
      schemaStatus = "blocked";
      schemaMessage = blockedMessage(error);
    }
  }

  let bucketStatus: ResourceStatus = "unknown";
  let bucketMessage: string | undefined;
  if (bucketResult) {
    const result = await bucketResult;
    bucketStatus = result.status;
    bucketMessage = "message" in result ? result.message : undefined;
  }

  const account: SetupPlanInput["account"] = {
    selected: {
      id: selection.cloudflareAccountId,
      name: selection.accountName,
    },
    accountsAvailable: input.accountsCount > 0,
    accountsError: input.accountsError,
    mismatch,
    pinnedAccountId: config.pinnedAccountId,
  };

  const agentStoreKind = await getAgentStoreKind();

  const readiness = planSetup({
    connection: { ready: true },
    account,
    database: {
      status: databaseStatus,
      resource: config.databaseName,
      pinned: Boolean(config.pinnedDatabaseId),
      message: databaseMessage,
    },
    schema: { status: schemaStatus, message: schemaMessage },
    bucket: {
      status: bucketStatus,
      resource: config.bucketName,
      message: bucketMessage,
    },
    vault: {
      status: vaultStatus,
      resource: config.vaultId,
      message: vaultMessage,
    },
    agentStore: { kind: agentStoreKind },
  });

  return {
    readiness,
    resolved: {
      database: database ?? undefined,
      bucketName: config.bucketName,
    },
  };
}

export interface ApplySetupStepInput extends InspectWorkspaceInput {
  step: SetupAction;
  consent: boolean;
  migrations: readonly SetupMigration[];
  retryDelays?: readonly number[];
}

export interface ApplySetupStepResult {
  readiness: WorkspaceReadiness;
  selection: CloudflareSelection;
}

const DEFAULT_RETRY_DELAYS = [400, 800, 1200, 1600];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const STEP_IDS: Record<SetupAction, SetupStep["id"]> = {
  "create-database": "database",
  "apply-schema": "schema",
  "create-bucket": "bucket",
  "initialize-vault": "vault",
};

function stepIdForAction(action: SetupAction): SetupStep["id"] {
  return STEP_IDS[action];
}

function withBlockedStep(
  readiness: WorkspaceReadiness,
  stepId: SetupStep["id"],
  message: string,
): WorkspaceReadiness {
  const steps = readiness.steps.map((step) =>
    step.id === stepId ? { ...step, status: "blocked" as const, message } : step,
  );
  const blocking = steps.filter((step) => step.blocking);
  const ready = blocking.filter((step) => step.status === "ready").length;
  return {
    ...readiness,
    ready: false,
    progress: { ready, total: blocking.length },
    steps,
  };
}

async function bucketExists(
  admin: CloudflareAccountAdmin,
  name: string,
  retryDelays: readonly number[] = [400, 800],
) {
  for (let attempt = 0; ; attempt += 1) {
    if (await admin.getBucket(name)) return true;
    const delay = retryDelays[attempt];
    if (delay === undefined) return false;
    await sleep(delay);
  }
}

function databaseIdFor(selection: CloudflareSelection, config: SetupConfig): string {
  const databaseId = config.pinnedDatabaseId ?? selection.databaseId;
  if (!databaseId) {
    throw new ApiError(409, "setup_database_missing", "Create the D1 database first.");
  }
  return databaseId;
}

async function applyMigrations(
  plane: CloudflareDataPlane,
  migrations: readonly SetupMigration[],
  retryDelays: readonly number[],
) {
  for (const migration of migrations) {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      try {
        await plane.query(migration.sql);
        lastError = undefined;
        break;
      } catch (error) {
        lastError = error;
        const delay = retryDelays[attempt];
        if (delay === undefined || !isRetryableSchemaError(error)) break;
        await sleep(delay);
      }
    }
    if (lastError) throw lastError;
  }

  const missingTables = await probeSchema(plane);
  if (missingTables.length > 0) {
    throw new Error(
      `Schema apply finished, but these tables are still missing: ${missingTables.join(", ")}.`,
    );
  }
}

export async function applySetupStep(input: ApplySetupStepInput): Promise<ApplySetupStepResult> {
  if (input.consent !== true) {
    throw new ApiError(
      400,
      "setup_consent_required",
      "Creating Cloudflare resources requires explicit user consent.",
    );
  }

  const { token, config, step } = input;
  if (config.pinnedAccountId && config.pinnedAccountId !== input.selection.cloudflareAccountId) {
    throw new ApiError(
      409,
      "setup_account_mismatch",
      "The selected Cloudflare account does not match CLOUDFLARE_ACCOUNT_ID.",
    );
  }

  const admin = new CloudflareAccountAdmin(token, input.selection.cloudflareAccountId);
  const next: CloudflareSelection = { ...input.selection };

  try {
    switch (step) {
      case "create-database": {
        if (config.pinnedDatabaseId) {
          throw new ApiError(
            409,
            "setup_database_pinned",
            "D1_DATABASE_ID is pinned; Looma will not create another database.",
          );
        }
        let database = (await admin.listDatabases(config.databaseName)).find(
          (item) => item.name === config.databaseName,
        );
        if (!database) {
          try {
            database = await admin.createDatabase(config.databaseName);
          } catch (error) {
            if (!isCloudflareConflict(error)) throw error;
            database =
              (await admin.listDatabases(config.databaseName)).find(
                (item) => item.name === config.databaseName,
              ) ?? undefined;
          }
        }
        if (!database) throw new Error("Could not create or find the D1 database.");
        next.databaseId = database.id;
        break;
      }

      case "apply-schema": {
        const databaseId = databaseIdFor(next, config);
        const plane = new CloudflareDataPlane(
          token,
          next.cloudflareAccountId,
          databaseId,
          config.bucketName,
        );
        await applyMigrations(plane, input.migrations, input.retryDelays ?? DEFAULT_RETRY_DELAYS);
        break;
      }

      case "create-bucket": {
        let exists = await admin.getBucket(config.bucketName);
        if (!exists) {
          try {
            await admin.createBucket(config.bucketName);
          } catch (error) {
            if (!isCloudflareConflict(error)) throw error;
          }
          exists = await bucketExists(admin, config.bucketName);
        }
        if (!exists)
          throw new Error(`Could not create or find the R2 bucket ${config.bucketName}.`);
        next.bucketName = config.bucketName;
        break;
      }

      case "initialize-vault": {
        const databaseId = databaseIdFor(next, config);
        const plane = new CloudflareDataPlane(
          token,
          next.cloudflareAccountId,
          databaseId,
          config.bucketName,
        );
        await ensureVault(createDb(plane), config.vaultId);
        break;
      }

      default:
        throw new ApiError(400, "setup_step_invalid", "Unknown setup step.");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;

    const message = blockedMessage(error);
    const inspection = await inspectWorkspace({ ...input, selection: next });
    return {
      readiness: withBlockedStep(inspection.readiness, stepIdForAction(step), message),
      selection: next,
    };
  }

  const inspection = await inspectWorkspace({ ...input, selection: next });
  if (inspection.resolved.database) next.databaseId = inspection.resolved.database.id;
  next.bucketName = inspection.resolved.bucketName;

  if (inspection.readiness.ready) {
    next.readyAt = Date.now();
  } else {
    delete next.readyAt;
  }

  return { readiness: inspection.readiness, selection: next };
}

export function selectionForAccount(
  accounts: CloudflareAccount[],
  accountId: string,
): CloudflareSelection {
  const account = accounts.find((item) => item.id === accountId);
  if (!account) {
    throw new ApiError(400, "account_not_found", "Select a Cloudflare account from the list.");
  }
  return {
    cloudflareAccountId: account.id,
    accountName: account.name,
    vaultId: SETUP_VAULT_ID,
  };
}
