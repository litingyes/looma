import assert from "node:assert/strict";
import test from "node:test";
import { sql } from "drizzle-orm";
import type { CloudflareDataPlane } from "../src/server/cloudflare.ts";
import { createDb } from "../src/server/db/client.ts";
import { vaults } from "../src/server/db/schema.ts";

function mockPlane() {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const batchCalls: Array<Array<{ sql: string; params?: unknown[] }>> = [];

  const plane = {
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return [
        {
          id: "vault_default",
          name: "My Vault",
          description: null,
          settings_json: "{}",
          status: "active",
          created_at: 1,
          updated_at: 1,
        },
      ];
    },
    async batch(statements: Array<{ sql: string; params?: unknown[] }>) {
      batchCalls.push(statements);
      return statements.map(() => ({ results: [], success: true }));
    },
  } as unknown as CloudflareDataPlane;

  return { plane, calls, batchCalls };
}

test("drizzle reads through the Cloudflare D1 adapter", async () => {
  const { plane, calls } = mockPlane();
  const db = createDb(plane);

  const rows = await db.select().from(vaults);

  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.id, "vault_default");
  assert.equal(rows[0]?.name, "My Vault");
  assert.ok(calls.length > 0);
  assert.match(calls[0]!.sql, /select/i);
});

test("drizzle writes through the D1 adapter", async () => {
  const { plane, calls } = mockPlane();
  const db = createDb(plane);

  await db
    .insert(vaults)
    .values({
      id: "vault_default",
      name: "My Vault",
      description: null,
      settingsJson: "{}",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    })
    .onConflictDoNothing();

  assert.ok(calls.some((call) => /insert into/i.test(call.sql)));
});

test("drizzle raw reads keep bound parameters", async () => {
  const { plane, calls } = mockPlane();
  const db = createDb(plane);

  await db.all<{ id: string }>(sql`select id from vaults where id = ${"vault_default"}`);

  assert.match(calls[0]!.sql, /select id from vaults/i);
  assert.deepEqual(calls[0]!.params, ["vault_default"]);
});
