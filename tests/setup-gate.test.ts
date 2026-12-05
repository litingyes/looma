import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { encodeSelection, type CloudflareSelection } from "../src/server/cloudflare.ts";
import { getWorkspaceStatus } from "../src/server/workspace.ts";

const env = process.env as Record<string, string | undefined>;

const saved = {
  DEMO_MODE: env.DEMO_MODE,
  D1_DATABASE_ID: env.D1_DATABASE_ID,
  BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
  APP_COOKIE_SECRET: env.APP_COOKIE_SECRET,
};

function restore(key: string, value: string | undefined) {
  if (value === undefined) delete env[key];
  else env[key] = value;
}

function context(cookie?: string): RequestContext {
  return {
    headers: new Headers(cookie ? { cookie } : {}),
    appendSetCookie() {},
  };
}

async function statusFor(selection: CloudflareSelection) {
  const value = await encodeSelection(selection);
  return getWorkspaceStatus(context(`looma_cf=${value}`));
}

beforeEach(() => {
  env.DEMO_MODE = "0";
  env.D1_DATABASE_ID = "";
  env.BETTER_AUTH_SECRET = "{{SECRET_gate-test-secret}}";
  env.APP_COOKIE_SECRET = "";
});

afterEach(() => {
  restore("DEMO_MODE", saved.DEMO_MODE);
  restore("D1_DATABASE_ID", saved.D1_DATABASE_ID);
  restore("BETTER_AUTH_SECRET", saved.BETTER_AUTH_SECRET);
  restore("APP_COOKIE_SECRET", saved.APP_COOKIE_SECRET);
});

test("a missing selection cookie is not connected", async () => {
  const status = await getWorkspaceStatus(context());
  assert.deepEqual(status, { demo: false, connected: false });
});

test("a selection without readyAt is not connected", async () => {
  const status = await statusFor({
    cloudflareAccountId: "acct_1",
    vaultId: "vault_default",
    databaseId: "db_1",
  });
  assert.equal(status.connected, false);
});

test("a ready selection with a remembered database is connected", async () => {
  const status = await statusFor({
    cloudflareAccountId: "acct_1",
    vaultId: "vault_default",
    databaseId: "db_1",
    readyAt: 1,
  });
  assert.deepEqual(status, { demo: false, connected: true });
});

test("a ready selection falls back to the pinned env database", async () => {
  env.D1_DATABASE_ID = "db_env";
  const status = await statusFor({
    cloudflareAccountId: "acct_1",
    vaultId: "vault_default",
    readyAt: 1,
  });
  assert.equal(status.connected, true);
});

test("readyAt without any database is not connected", async () => {
  const status = await statusFor({
    cloudflareAccountId: "acct_1",
    vaultId: "vault_default",
    readyAt: 1,
  });
  assert.equal(status.connected, false);
});

test("demo mode is always connected", async () => {
  env.DEMO_MODE = "1";
  const status = await getWorkspaceStatus(context());
  assert.deepEqual(status, { demo: true, connected: true });
});
