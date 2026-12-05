-- Reviewable agent writes. A proposal is a pending change to the vault that a
-- human approves or rejects from the Looma inbox. Revisions stay immutable;
-- approving a proposal always appends a revision (or creates an item for a
-- capture proposal) through the same services the UI uses.

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  tool TEXT NOT NULL CHECK (tool IN ('capture_note', 'update_content', 'update_item', 'restore_revision')),
  target_item_id TEXT,
  payload_json TEXT NOT NULL,
  base_revision_id TEXT,
  status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'applied', 'rejected', 'conflict', 'expired')),
  result_item_id TEXT,
  result_revision_id TEXT,
  decided_by TEXT,
  decided_at INTEGER,
  decision_note TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE (vault_id, id),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, target_item_id) REFERENCES items(vault_id, id)
);

CREATE INDEX IF NOT EXISTS idx_proposals_status
  ON proposals(vault_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_owner
  ON proposals(vault_id, owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_item
  ON proposals(vault_id, target_item_id, created_at DESC);
