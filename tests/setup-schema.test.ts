import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  REQUIRED_TABLES,
  SETUP_BUCKET_NAME,
  SETUP_DATABASE_NAME,
  SETUP_VAULT_ID,
} from "../src/server/setup/constants.ts";

const root = resolve(import.meta.dirname, "..");
const migrationsDir = resolve(root, "migrations");
const migrationFiles = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const migration = migrationFiles
  .map((file) => readFileSync(resolve(migrationsDir, file), "utf8"))
  .join("\n");

test("every required setup table exists in the deployed migrations", () => {
  for (const table of REQUIRED_TABLES) {
    const ddl = new RegExp(`CREATE (VIRTUAL )?TABLE IF NOT EXISTS ${table}\\b`, "i");
    assert.match(migration, ddl, `${table} is missing from migrations/*.sql`);
  }
});

test("every deployed migration is safe to replay", () => {
  assert.equal(
    (migration.match(/CREATE (?:VIRTUAL )?TABLE (?!IF NOT EXISTS)/gi) ?? []).length,
    0,
    "every CREATE TABLE must use IF NOT EXISTS",
  );
  assert.equal(
    (migration.match(/CREATE TRIGGER (?!IF NOT EXISTS)/gi) ?? []).length,
    0,
    "every CREATE TRIGGER must use IF NOT EXISTS",
  );
  assert.equal(
    (migration.match(/CREATE INDEX (?!IF NOT EXISTS)/gi) ?? []).length,
    0,
    "every CREATE INDEX must use IF NOT EXISTS",
  );
});

test("setup resources use the documented fixed names", () => {
  assert.equal(SETUP_DATABASE_NAME, "looma-db");
  assert.equal(SETUP_BUCKET_NAME, "looma-blobs");
  assert.equal(SETUP_VAULT_ID, "vault_default");
});
