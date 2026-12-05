import assert from "node:assert/strict";
import test from "node:test";
import type { SetupStep } from "../src/lib/types.ts";
import type { SetupPlanInput } from "../src/server/setup/plan.ts";
import { planSetup } from "../src/server/setup/plan.ts";

function input(overrides: Partial<SetupPlanInput> = {}): SetupPlanInput {
  return {
    connection: { ready: true },
    account: {
      selected: { id: "acct_1", name: "Main" },
      accountsAvailable: true,
      mismatch: false,
    },
    database: { status: "ready", resource: "looma-db", pinned: false, message: "db_1" },
    schema: { status: "ready" },
    bucket: { status: "ready", resource: "looma-blobs" },
    vault: { status: "ready", resource: "vault_default" },
    agentStore: { kind: "kv" },
    ...overrides,
  };
}

function byId(steps: SetupStep[], id: SetupStep["id"]) {
  const found = steps.find((step) => step.id === id);
  assert.ok(found, `missing step ${id}`);
  return found;
}

test("a fully provisioned account is ready and counts six blocking steps", () => {
  const readiness = planSetup(input());
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.progress, { ready: 6, total: 6 });
  assert.equal(byId(readiness.steps, "agentStore").status, "ready");
});

test("a missing optional agent store never blocks readiness", () => {
  const readiness = planSetup(input({ agentStore: { kind: "none" } }));
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.progress, { ready: 6, total: 6 });

  const agentStore = byId(readiness.steps, "agentStore");
  assert.equal(agentStore.blocking, false);
  assert.equal(agentStore.status, "action_required");
});

test("an empty account asks for authorization on database and bucket", () => {
  const readiness = planSetup(
    input({
      database: { status: "missing", resource: "looma-db", pinned: false },
      schema: { status: "unknown" },
      bucket: { status: "missing", resource: "looma-blobs" },
      vault: { status: "unknown", resource: "vault_default" },
    }),
  );

  assert.equal(readiness.ready, false);
  assert.deepEqual(readiness.progress, { ready: 2, total: 6 });
  assert.equal(byId(readiness.steps, "database").action, "create-database");
  assert.equal(byId(readiness.steps, "schema").status, "pending");
  assert.equal(byId(readiness.steps, "bucket").action, "create-bucket");
  assert.equal(byId(readiness.steps, "vault").status, "pending");
});

test("an existing database without the schema asks to apply it", () => {
  const readiness = planSetup(
    input({
      schema: { status: "missing" },
      vault: { status: "unknown", resource: "vault_default" },
    }),
  );

  assert.equal(readiness.ready, false);
  assert.equal(byId(readiness.steps, "database").status, "ready");
  assert.equal(byId(readiness.steps, "schema").action, "apply-schema");
  assert.equal(byId(readiness.steps, "vault").status, "pending");
});

test("a ready schema without a vault asks to initialize it", () => {
  const readiness = planSetup(input({ vault: { status: "missing", resource: "vault_default" } }));

  assert.equal(readiness.ready, false);
  assert.equal(byId(readiness.steps, "vault").action, "initialize-vault");
});

test("a pinned database that disappeared is blocked, not recreated", () => {
  const readiness = planSetup(
    input({
      database: {
        status: "missing",
        resource: "looma-db",
        pinned: true,
        message: "D1_DATABASE_ID was not found",
      },
    }),
  );

  const database = byId(readiness.steps, "database");
  assert.equal(database.status, "blocked");
  assert.equal(database.action, undefined);
  assert.match(database.message ?? "", /D1_DATABASE_ID/);
});

test("an account that does not match CLOUDFLARE_ACCOUNT_ID blocks later checks", () => {
  const readiness = planSetup(
    input({
      account: {
        selected: { id: "acct_2", name: "Other" },
        accountsAvailable: true,
        mismatch: true,
        pinnedAccountId: "acct_1",
      },
    }),
  );

  assert.equal(byId(readiness.steps, "account").status, "blocked");
  assert.equal(byId(readiness.steps, "database").status, "pending");
  assert.equal(byId(readiness.steps, "bucket").status, "pending");
});

test("choosing an account is an action with no write attached", () => {
  const readiness = planSetup(
    input({
      account: { selected: null, accountsAvailable: true, mismatch: false },
      database: { status: "unknown", resource: "looma-db", pinned: false },
      schema: { status: "unknown" },
      bucket: { status: "unknown", resource: "looma-blobs" },
      vault: { status: "unknown", resource: "vault_default" },
    }),
  );

  const account = byId(readiness.steps, "account");
  assert.equal(account.status, "action_required");
  assert.equal(account.action, undefined);
  assert.deepEqual(readiness.progress, { ready: 1, total: 6 });
});

test("a blocked connection keeps every later step pending", () => {
  const readiness = planSetup(
    input({
      connection: { ready: false, message: "token missing" },
      database: { status: "unknown", resource: "looma-db", pinned: false },
      schema: { status: "unknown" },
      bucket: { status: "unknown", resource: "looma-blobs" },
      vault: { status: "unknown", resource: "vault_default" },
    }),
  );

  assert.equal(byId(readiness.steps, "connection").status, "blocked");
  for (const id of ["account", "database", "schema", "bucket", "vault"] as const) {
    assert.equal(byId(readiness.steps, id).status, "pending");
  }
  assert.deepEqual(readiness.progress, { ready: 0, total: 6 });
});

test("account listing errors show up as a blocked account step", () => {
  const readiness = planSetup(
    input({
      account: {
        selected: null,
        accountsAvailable: false,
        accountsError: "invalid_scope",
        mismatch: false,
      },
      database: { status: "unknown", resource: "looma-db", pinned: false },
      schema: { status: "unknown" },
      bucket: { status: "unknown", resource: "looma-blobs" },
      vault: { status: "unknown", resource: "vault_default" },
    }),
  );

  assert.equal(byId(readiness.steps, "account").status, "blocked");
  assert.equal(byId(readiness.steps, "account").message, "invalid_scope");
});
