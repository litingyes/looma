import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import type { CloudflareSelection } from "../src/server/cloudflare.ts";
import { REQUIRED_TABLES, type SetupConfig } from "../src/server/setup/constants.ts";
import {
  applySetupStep,
  inspectWorkspace,
  selectionForAccount,
} from "../src/server/setup/service.ts";

const originalFetch = globalThis.fetch;

interface RecordedCall {
  url: URL;
  method: string;
  body: unknown;
}

const calls: RecordedCall[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function ok(result: unknown) {
  return json({ success: true, result });
}

function page(result: unknown[]) {
  return json({
    success: true,
    result,
    result_info: {
      page: 1,
      per_page: 50,
      count: result.length,
      total_count: result.length,
      total_pages: 1,
    },
  });
}

function failure(status: number, message: string) {
  return json({ success: false, errors: [{ code: 1000, message }] }, status);
}

function queryOk(rows: unknown[]) {
  return json({
    success: true,
    result: [{ success: true, results: rows, meta: {} }],
  });
}

function installFetch(
  handler: (url: URL, init: RequestInit, call: RecordedCall) => Response | Promise<Response>,
) {
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const raw =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const body = init.body == null ? undefined : JSON.parse(String(init.body));
    const call: RecordedCall = {
      url: new URL(raw),
      method: (init.method ?? "GET").toUpperCase(),
      body,
    };
    calls.push(call);
    return handler(call.url, init, call);
  }) as typeof fetch;
}

function sqlOf(call: RecordedCall): string {
  return typeof call.body === "object" && call.body && "sql" in call.body
    ? String((call.body as { sql: unknown }).sql)
    : "";
}

function isQuery(call: RecordedCall) {
  return call.url.pathname.endsWith("/query");
}

function isDatabaseList(call: RecordedCall) {
  return call.method === "GET" && call.url.pathname.endsWith("/d1/database");
}

function isDatabaseCreate(call: RecordedCall) {
  return call.method === "POST" && call.url.pathname.endsWith("/d1/database");
}

function isDatabaseGet(call: RecordedCall) {
  return call.method === "GET" && /\/d1\/database\/[^/]+$/.test(call.url.pathname);
}

function isBucketGet(call: RecordedCall, name: string) {
  return call.method === "GET" && call.url.pathname.endsWith(`/r2/buckets/${name}`);
}

function isBucketCreate(call: RecordedCall) {
  return call.method === "POST" && call.url.pathname.endsWith("/r2/buckets");
}

test("account selection only accepts a listed account and starts from a clean selection", () => {
  const selected = selectionForAccount([{ id: "acct_1", name: "Main" }], "acct_1");
  assert.deepEqual(selected, {
    cloudflareAccountId: "acct_1",
    accountName: "Main",
    vaultId: "vault_default",
  });

  assert.throws(() => selectionForAccount([{ id: "acct_1", name: "Main" }], "acct_2"));
});

const config: SetupConfig = {
  databaseName: "looma-db",
  bucketName: "looma-blobs",
  vaultId: "vault_default",
};

const selection: CloudflareSelection = {
  cloudflareAccountId: "acct_1",
  accountName: "Main",
  vaultId: "vault_default",
};

function schemaRows() {
  return REQUIRED_TABLES.map((name) => ({ name }));
}

function inspectInput(overrides: Partial<Parameters<typeof inspectWorkspace>[0]> = {}) {
  return {
    token: "token_1",
    selection,
    config,
    accountsCount: 1,
    ...overrides,
  };
}

function stepInput(
  step: Parameters<typeof applySetupStep>[0]["step"],
  overrides: Partial<Parameters<typeof applySetupStep>[0]> = {},
) {
  return {
    token: "token_1",
    selection,
    config,
    accountsCount: 1,
    step,
    consent: true,
    migrations: [],
    retryDelays: [] as number[],
    ...overrides,
  };
}

beforeEach(() => {
  calls.length = 0;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("inspect issues reads only and reports missing database and bucket", async () => {
  installFetch((_url, _init, call) => {
    if (isDatabaseList(call)) return page([]);
    if (isBucketGet(call, "looma-blobs")) return failure(404, "bucket not found");
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await inspectWorkspace(inspectInput());

  assert.equal(result.readiness.ready, false);
  assert.deepEqual(result.readiness.progress, { ready: 2, total: 6 });
  const steps = new Map(result.readiness.steps.map((step) => [step.id, step]));
  assert.equal(steps.get("database")?.status, "action_required");
  assert.equal(steps.get("database")?.action, "create-database");
  assert.equal(steps.get("schema")?.status, "pending");
  assert.equal(steps.get("bucket")?.status, "action_required");
  assert.equal(steps.get("vault")?.status, "pending");
  assert.equal(steps.get("agentStore")?.blocking, false);
  assert.ok(calls.every((call) => call.method === "GET"));
});

test("inspect adopts an existing database, schema and vault", async () => {
  installFetch((_url, _init, call) => {
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk([{ id: "vault_default" }]);
    }
    if (isDatabaseList(call)) return page([{ uuid: "db_1", name: "looma-db" }]);
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await inspectWorkspace(inspectInput());

  assert.equal(result.readiness.ready, true);
  assert.deepEqual(result.readiness.progress, { ready: 6, total: 6 });
  assert.equal(result.resolved.database?.id, "db_1");
  assert.equal(result.resolved.bucketName, "looma-blobs");
  assert.ok(calls.every((call) => call.method === "GET" || isQuery(call)));
});

test("inspect verifies a remembered database id before listing by name", async () => {
  installFetch((_url, _init, call) => {
    if (isDatabaseGet(call)) return ok({ uuid: "db_1", name: "looma-db" });
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk([{ id: "vault_default" }]);
    }
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await inspectWorkspace(
    inspectInput({ selection: { ...selection, databaseId: "db_1" } }),
  );

  assert.equal(result.readiness.ready, true);
  assert.equal(calls.some(isDatabaseList), false);
  assert.ok(calls.some(isDatabaseGet));
});

test("a pinned database that is missing blocks setup without creating one", async () => {
  installFetch((_url, _init, call) => {
    if (isDatabaseGet(call)) return failure(404, "database not found");
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await inspectWorkspace(
    inspectInput({ config: { ...config, pinnedDatabaseId: "db_pinned" } }),
  );

  const database = result.readiness.steps.find((step) => step.id === "database");
  assert.equal(database?.status, "blocked");
  assert.equal(database?.action, undefined);
  assert.match(database?.message ?? "", /D1_DATABASE_ID/);
  assert.equal(calls.some(isDatabaseCreate), false);
});

test("an account mismatch makes no resource calls", async () => {
  installFetch((_url, _init, call) => {
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await inspectWorkspace(
    inspectInput({ config: { ...config, pinnedAccountId: "acct_other" } }),
  );

  const account = result.readiness.steps.find((step) => step.id === "account");
  assert.equal(account?.status, "blocked");
  assert.equal(result.readiness.progress.ready, 1);
  assert.equal(calls.length, 0);
});

test("provisioning without consent never calls Cloudflare", async () => {
  installFetch(() => failure(500, "should not be called"));

  await assert.rejects(
    () => applySetupStep(stepInput("create-database", { consent: false })),
    (error: unknown) => {
      assert.match(String(error), /consent/i);
      return true;
    },
  );
  assert.equal(calls.length, 0);
});

test("a truthy non-boolean consent is rejected before any call", async () => {
  installFetch(() => failure(500, "should not be called"));

  await assert.rejects(
    () => applySetupStep(stepInput("create-database", { consent: "yes" as unknown as boolean })),
    /consent/i,
  );
  assert.equal(calls.length, 0);
});

test("provisioning refuses a selection that conflicts with the pinned account", async () => {
  installFetch(() => failure(500, "should not be called"));

  await assert.rejects(
    () =>
      applySetupStep(
        stepInput("create-database", {
          config: { ...config, pinnedAccountId: "acct_other" },
        }),
      ),
    /CLOUDFLARE_ACCOUNT_ID/,
  );
  assert.equal(calls.length, 0);
});

test("create-database creates the fixed name and remembers the id", async () => {
  installFetch((_url, _init, call) => {
    if (isDatabaseList(call)) return page([]);
    if (isDatabaseCreate(call)) return ok({ uuid: "db_new", name: "looma-db" });
    if (isDatabaseGet(call)) return ok({ uuid: "db_new", name: "looma-db" });
    if (isQuery(call) && sqlOf(call).includes("sqlite_master")) return queryOk([]);
    if (isBucketGet(call, "looma-blobs")) return failure(404, "bucket not found");
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await applySetupStep(stepInput("create-database"));

  assert.equal(result.selection.databaseId, "db_new");
  assert.equal(result.selection.readyAt, undefined);
  const database = result.readiness.steps.find((step) => step.id === "database");
  assert.equal(database?.status, "ready");

  const create = calls.find(isDatabaseCreate);
  assert.ok(create);
  assert.deepEqual(create.body, { name: "looma-db" });
});

test("create-database adopts an existing database after a conflict", async () => {
  let listCalls = 0;
  installFetch((_url, _init, call) => {
    if (isDatabaseList(call)) {
      listCalls += 1;
      return listCalls === 1 ? page([]) : page([{ uuid: "db_existing", name: "looma-db" }]);
    }
    if (isDatabaseCreate(call)) return failure(409, "database already exists");
    if (isDatabaseGet(call)) return ok({ uuid: "db_existing", name: "looma-db" });
    if (isQuery(call) && sqlOf(call).includes("sqlite_master")) return queryOk([]);
    if (isBucketGet(call, "looma-blobs")) return failure(404, "bucket not found");
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await applySetupStep(stepInput("create-database"));

  assert.equal(result.selection.databaseId, "db_existing");
  assert.ok(calls.some(isDatabaseCreate));
});

test("apply-schema sends the migration and marks the workspace ready", async () => {
  const migrationSql = "CREATE TABLE IF NOT EXISTS vaults (id TEXT PRIMARY KEY);";
  installFetch((_url, _init, call) => {
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql === migrationSql) return queryOk([]);
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk([{ id: "vault_default" }]);
    }
    if (isDatabaseGet(call)) return ok({ uuid: "db_1", name: "looma-db" });
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname} ${sqlOf(call)}`);
  });

  const result = await applySetupStep(
    stepInput("apply-schema", {
      selection: { ...selection, databaseId: "db_1" },
      migrations: [{ id: "0001_data", sql: migrationSql }],
    }),
  );

  assert.equal(result.readiness.ready, true);
  assert.equal(typeof result.selection.readyAt, "number");
  assert.ok(calls.some((call) => isQuery(call) && sqlOf(call) === migrationSql));
});

test("apply-schema surfaces a failed migration on the schema step", async () => {
  installFetch((_url, _init, call) => {
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql === "BAD SQL") return failure(400, "SQL syntax error");
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk([{ id: "vault_default" }]);
    }
    if (isDatabaseGet(call)) return ok({ uuid: "db_1", name: "looma-db" });
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await applySetupStep(
    stepInput("apply-schema", {
      selection: { ...selection, databaseId: "db_1" },
      migrations: [{ id: "0001_data", sql: "BAD SQL" }],
    }),
  );

  const schema = result.readiness.steps.find((step) => step.id === "schema");
  assert.equal(schema?.status, "blocked");
  assert.match(schema?.message ?? "", /SQL syntax error/);
  assert.equal(result.selection.readyAt, undefined);
});

test("create-bucket creates the fixed name and marks the workspace ready", async () => {
  let bucketExists = false;
  installFetch((_url, _init, call) => {
    if (isBucketGet(call, "looma-blobs")) {
      return bucketExists ? ok({ name: "looma-blobs" }) : failure(404, "bucket not found");
    }
    if (isBucketCreate(call)) {
      bucketExists = true;
      return ok({ name: "looma-blobs" });
    }
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk([{ id: "vault_default" }]);
    }
    if (isDatabaseGet(call)) return ok({ uuid: "db_1", name: "looma-db" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname}`);
  });

  const result = await applySetupStep(
    stepInput("create-bucket", { selection: { ...selection, databaseId: "db_1" } }),
  );

  assert.equal(result.selection.bucketName, "looma-blobs");
  assert.equal(result.readiness.ready, true);
  assert.equal(typeof result.selection.readyAt, "number");
  const create = calls.find(isBucketCreate);
  assert.ok(create);
  assert.deepEqual(create.body, { name: "looma-blobs" });
});

test("initialize-vault inserts the default vault and marks the workspace ready", async () => {
  let vault = false;
  installFetch((_url, _init, call) => {
    if (isQuery(call)) {
      const sql = sqlOf(call);
      if (sql.toLowerCase().startsWith("insert") && sql.toLowerCase().includes("vaults")) {
        vault = true;
        return queryOk([]);
      }
      if (sql.includes("sqlite_master")) return queryOk(schemaRows());
      if (sql.includes("FROM vaults")) return queryOk(vault ? [{ id: "vault_default" }] : []);
    }
    if (isDatabaseGet(call)) return ok({ uuid: "db_1", name: "looma-db" });
    if (isBucketGet(call, "looma-blobs")) return ok({ name: "looma-blobs" });
    return failure(500, `unexpected ${call.method} ${call.url.pathname} ${sqlOf(call)}`);
  });

  const result = await applySetupStep(
    stepInput("initialize-vault", { selection: { ...selection, databaseId: "db_1" } }),
  );

  assert.equal(vault, true);
  assert.equal(result.readiness.ready, true);
  assert.equal(typeof result.selection.readyAt, "number");
});

test("create-database refuses to create when the env pins a database", async () => {
  installFetch(() => failure(500, "should not be called"));

  await assert.rejects(
    () =>
      applySetupStep(
        stepInput("create-database", {
          config: { ...config, pinnedDatabaseId: "db_pinned" },
        }),
      ),
    /pinned/i,
  );
  assert.equal(calls.some(isDatabaseCreate), false);
});
