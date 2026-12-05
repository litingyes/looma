import baseline from "../../../migrations/0001_data.sql?raw";
import type { SetupMigration } from "./constants";

// Keep the deployed migration file as the single source of truth. The Worker
// applies these statements through the D1 HTTP query endpoint, which accepts
// semicolon-separated statements and batches them. Every baseline statement is
// idempotent (IF NOT EXISTS), so re-running is safe.
export const LOOMA_MIGRATIONS: readonly SetupMigration[] = [{ id: "0001_data", sql: baseline }];
