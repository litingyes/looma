import type { SetupAction } from "@/lib/types";

export const SETUP_DATABASE_NAME = "looma-db";
export const SETUP_BUCKET_NAME = "looma-blobs";
export const SETUP_VAULT_ID = "vault_default";

// Must stay in sync with migrations/*.sql. tests/setup-schema.test.ts reads
// every migration file and fails if a table here has no DDL.
export const REQUIRED_TABLES = [
  "vaults",
  "items",
  "revisions",
  "blobs",
  "sources",
  "relations",
  "collections",
  "collection_items",
  "tags",
  "item_tags",
  "activities",
  "proposals",
  "processing_jobs",
  "search_documents",
  "search_fts",
] as const;

export const SETUP_ACTIONS: readonly SetupAction[] = [
  "create-database",
  "apply-schema",
  "create-bucket",
  "initialize-vault",
];

export interface SetupMigration {
  id: string;
  sql: string;
}

export interface SetupConfig {
  databaseName: string;
  bucketName: string;
  vaultId: string;
  /** D1_DATABASE_ID. When set the database is pinned: never create a new one. */
  pinnedDatabaseId?: string;
  /** CLOUDFLARE_ACCOUNT_ID. When set the selection must match it. */
  pinnedAccountId?: string;
}

export function readSetupConfig(): SetupConfig {
  return {
    databaseName: SETUP_DATABASE_NAME,
    bucketName: process.env.R2_BUCKET_NAME || SETUP_BUCKET_NAME,
    vaultId: SETUP_VAULT_ID,
    pinnedDatabaseId: process.env.D1_DATABASE_ID || undefined,
    pinnedAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || undefined,
  };
}

export function isSetupAction(value: unknown): value is SetupAction {
  return typeof value === "string" && SETUP_ACTIONS.includes(value as SetupAction);
}
