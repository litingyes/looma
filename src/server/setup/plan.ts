import type { SetupStep, SetupStepStatus, WorkspaceReadiness } from "@/lib/types";
import { SETUP_BUCKET_NAME, SETUP_DATABASE_NAME, SETUP_VAULT_ID } from "./constants";

type ResourceStatus = "ready" | "missing" | "blocked" | "unknown";

export interface SetupPlanInput {
  connection: { ready: boolean; message?: string };
  account: {
    selected: { id: string; name?: string } | null;
    accountsAvailable: boolean;
    accountsError?: string;
    mismatch: boolean;
    pinnedAccountId?: string;
  };
  database: {
    status: ResourceStatus;
    resource: string;
    pinned: boolean;
    message?: string;
  };
  schema: { status: ResourceStatus; message?: string };
  bucket: { status: ResourceStatus; resource: string; message?: string };
  vault: { status: ResourceStatus; resource: string; message?: string };
  agentStore: { kind: "kv" | "memory" | "none" };
}

function step(
  id: SetupStep["id"],
  status: SetupStepStatus,
  blocking: boolean,
  extra: Omit<Partial<SetupStep>, "id" | "status" | "blocking"> = {},
): SetupStep {
  return { id, status, blocking, ...extra };
}

function pending(id: SetupStep["id"], blocking = true) {
  return step(id, "pending", blocking);
}

function blocked(id: SetupStep["id"], message: string, blocking = true, resource?: string) {
  return step(id, "blocked", blocking, { message, ...(resource ? { resource } : {}) });
}

function accountStep(input: SetupPlanInput): SetupStep {
  if (!input.connection.ready) return pending("account");
  if (input.account.mismatch) {
    return blocked(
      "account",
      `The selected Cloudflare account does not match CLOUDFLARE_ACCOUNT_ID${
        input.account.pinnedAccountId ? ` (${input.account.pinnedAccountId})` : ""
      }. Select the configured account or update the environment.`,
    );
  }
  if (!input.account.selected) {
    if (input.account.accountsError) {
      return blocked("account", input.account.accountsError);
    }
    if (!input.account.accountsAvailable) {
      return blocked("account", "No Cloudflare accounts were returned for this token.");
    }
    return step("account", "action_required", true, {
      message: "Choose the Cloudflare account that should hold this workspace.",
    });
  }
  const selected = input.account.selected;
  return step("account", "ready", true, {
    message: selected.name ? `${selected.name} · ${selected.id.slice(0, 8)}…` : selected.id,
  });
}

function databaseStep(input: SetupPlanInput): SetupStep {
  if (!input.connection.ready || !input.account.selected || input.account.mismatch) {
    return pending("database");
  }
  const database = input.database;
  if (database.pinned && database.status === "missing") {
    return blocked("database", database.message ?? "The pinned D1 database was not found.");
  }
  if (database.status === "blocked") {
    return blocked("database", database.message ?? "Could not read D1 databases.");
  }
  if (database.status === "missing") {
    return step("database", "action_required", true, {
      action: "create-database",
      resource: database.resource,
      message: "No D1 database yet.",
    });
  }
  return step(
    "database",
    database.status === "ready" ? "ready" : "pending",
    true,
    database.status === "ready"
      ? { resource: database.resource, ...(database.message ? { message: database.message } : {}) }
      : {},
  );
}

function schemaStep(input: SetupPlanInput): SetupStep {
  const database = databaseStep(input);
  if (database.status !== "ready") return pending("schema");
  const schema = input.schema;
  if (schema.status === "blocked") {
    return blocked("schema", schema.message ?? "Could not read the D1 schema.");
  }
  if (schema.status === "missing") {
    return step("schema", "action_required", true, {
      action: "apply-schema",
      resource: input.database.resource,
      message: "The Looma schema is missing from this database.",
    });
  }
  return step("schema", schema.status === "ready" ? "ready" : "pending", true);
}

function bucketStep(input: SetupPlanInput): SetupStep {
  if (!input.connection.ready || !input.account.selected || input.account.mismatch) {
    return pending("bucket");
  }
  const bucket = input.bucket;
  if (bucket.status === "blocked") {
    return blocked("bucket", bucket.message ?? "Could not read R2 buckets.");
  }
  if (bucket.status === "missing") {
    return step("bucket", "action_required", true, {
      action: "create-bucket",
      resource: bucket.resource,
      message: "No R2 bucket yet.",
    });
  }
  return step(
    "bucket",
    bucket.status === "ready" ? "ready" : "pending",
    true,
    bucket.status === "ready"
      ? { resource: bucket.resource, ...(bucket.message ? { message: bucket.message } : {}) }
      : {},
  );
}

function vaultStep(input: SetupPlanInput): SetupStep {
  const schema = schemaStep(input);
  if (schema.status !== "ready") return pending("vault");
  const vault = input.vault;
  if (vault.status === "blocked") {
    return blocked("vault", vault.message ?? "Could not read the default vault.");
  }
  if (vault.status === "missing") {
    return step("vault", "action_required", true, {
      action: "initialize-vault",
      resource: vault.resource,
      message: "The default vault is not initialized.",
    });
  }
  return step(
    "vault",
    vault.status === "ready" ? "ready" : "pending",
    true,
    vault.status === "ready" ? { resource: vault.resource } : {},
  );
}

function agentStoreStep(input: SetupPlanInput): SetupStep {
  if (input.agentStore.kind === "kv") {
    return step("agentStore", "ready", false, {
      resource: "looma-kv",
      message: "Agent tokens and MCP OAuth persist in your KV namespace.",
    });
  }
  if (input.agentStore.kind === "memory") {
    return step("agentStore", "ready", false, {
      message:
        "Local in-memory store. Agent tokens and MCP OAuth reset when the dev server restarts.",
    });
  }
  return step("agentStore", "action_required", false, {
    resource: "looma-kv",
    message:
      "The LOOMA_KV binding is missing. Agent tokens and MCP OAuth are unavailable until it is added.",
  });
}

export function planSetup(input: SetupPlanInput): WorkspaceReadiness {
  const steps: SetupStep[] = [
    step(
      "connection",
      input.connection.ready ? "ready" : "blocked",
      true,
      input.connection.message ? { message: input.connection.message } : {},
    ),
    accountStep(input),
    databaseStep(input),
    schemaStep(input),
    bucketStep(input),
    vaultStep(input),
    agentStoreStep(input),
  ];

  const blocking = steps.filter((item) => item.blocking);
  const ready = blocking.filter((item) => item.status === "ready").length;

  return {
    ready: ready === blocking.length,
    progress: { ready, total: blocking.length },
    steps,
  };
}

export function emptyPlan(
  connection: { ready: boolean; message?: string },
  account: SetupPlanInput["account"],
  agentStore: SetupPlanInput["agentStore"] = { kind: "none" },
): WorkspaceReadiness {
  return planSetup({
    connection,
    account,
    database: { status: "unknown", resource: SETUP_DATABASE_NAME, pinned: false },
    schema: { status: "unknown" },
    bucket: { status: "unknown", resource: SETUP_BUCKET_NAME },
    vault: { status: "unknown", resource: SETUP_VAULT_ID },
    agentStore,
  });
}
