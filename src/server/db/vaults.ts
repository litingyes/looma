import type { Db } from "./client";
import { vaults } from "./schema";

export async function ensureVault(db: Db, vaultId: string) {
  const now = Date.now();
  await db
    .insert(vaults)
    .values({
      id: vaultId,
      name: "My Vault",
      description: null,
      settingsJson: "{}",
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}
