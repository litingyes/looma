import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { schema } from "../src/server/db/schema.ts";

const migrationsDir = "migrations";
const migrationFiles = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort();

function migrationColumns() {
  const tables = new Map<string, string[]>();
  const tableRegex = /CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g;

  for (const file of migrationFiles) {
    const sql = readFileSync(`${migrationsDir}/${file}`, "utf8");
    for (const match of sql.matchAll(tableRegex)) {
      const [, name, body] = match;
      const columns = body
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .filter((line) => !/^(UNIQUE|PRIMARY|FOREIGN|CHECK)\b/.test(line))
        .map((line) => line.split(/\s+/, 1)[0])
        .filter((column): column is string => Boolean(column));

      tables.set(name, columns);
    }
  }

  return tables;
}

test("drizzle tables match the deployed migrations", () => {
  const migration = migrationColumns();
  assert.ok(migration.size > 0);

  for (const [name, table] of Object.entries(schema)) {
    const config = getTableConfig(table);
    const drizzleColumns = config.columns.map((column) => column.name).sort();
    const expected = migration.get(config.name);

    assert.ok(expected, `missing table in migration: ${name}`);
    assert.deepEqual(drizzleColumns, [...expected].sort(), `column drift in table ${config.name}`);
  }
});

test("virtual FTS table is intentionally not part of the Drizzle schema", () => {
  assert.equal(
    Object.values(schema).some((table) => getTableConfig(table).name === "search_fts"),
    false,
  );
});
