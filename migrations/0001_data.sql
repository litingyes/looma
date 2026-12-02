-- Looma data schema (D1 / SQLite)
-- Auth tables are intentionally absent: Better Auth runs stateless.

CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  settings_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  schema_id TEXT,
  zone TEXT NOT NULL DEFAULT 'library' CHECK (zone IN ('archive', 'library', 'workspace')),
  title TEXT NOT NULL,
  description TEXT,
  current_revision_id TEXT,
  source_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'deleted')),
  processing_state TEXT NOT NULL DEFAULT 'ready' CHECK (processing_state IN ('ready', 'processing', 'failed')),
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE (vault_id, id),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, source_id) REFERENCES sources(vault_id, id)
);

CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  parent_revision_id TEXT,
  content_format TEXT NOT NULL,
  content_text TEXT,
  content_ref TEXT,
  content_hash TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  change_type TEXT NOT NULL CHECK (change_type IN ('create', 'update', 'append', 'import', 'restore')),
  change_summary TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (vault_id, item_id, id),
  CHECK ((content_text IS NULL) <> (content_ref IS NULL)),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, item_id) REFERENCES items(vault_id, id),
  FOREIGN KEY (vault_id, item_id, parent_revision_id) REFERENCES revisions(vault_id, item_id, id)
);

CREATE TABLE IF NOT EXISTS blobs (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  encryption_mode TEXT NOT NULL DEFAULT 'standard' CHECK (encryption_mode IN ('standard', 'client')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('staging', 'active', 'deleted')),
  created_at INTEGER NOT NULL,
  UNIQUE (vault_id, content_hash),
  UNIQUE (vault_id, storage_key),
  FOREIGN KEY (vault_id) REFERENCES vaults(id)
);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  origin_uri TEXT,
  domain TEXT,
  captured_at INTEGER NOT NULL,
  captured_by TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT,
  parent_source_id TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (vault_id, id),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, parent_source_id) REFERENCES sources(vault_id, id)
);

CREATE TABLE IF NOT EXISTS relations (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  from_item_id TEXT NOT NULL,
  to_item_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('proposed', 'accepted', 'rejected')),
  confidence REAL NOT NULL DEFAULT 1.0,
  created_by TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  CHECK (from_item_id <> to_item_id),
  UNIQUE (vault_id, from_item_id, to_item_id, relation_type),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, from_item_id) REFERENCES items(vault_id, id),
  FOREIGN KEY (vault_id, to_item_id) REFERENCES items(vault_id, id)
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (vault_id, id),
  UNIQUE (vault_id, name),
  FOREIGN KEY (vault_id) REFERENCES vaults(id)
);

CREATE TABLE IF NOT EXISTS collection_items (
  vault_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (vault_id, collection_id, item_id),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, collection_id) REFERENCES collections(vault_id, id),
  FOREIGN KEY (vault_id, item_id) REFERENCES items(vault_id, id)
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (vault_id, id),
  UNIQUE (vault_id, name),
  FOREIGN KEY (vault_id) REFERENCES vaults(id)
);

CREATE TABLE IF NOT EXISTS item_tags (
  vault_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (vault_id, item_id, tag_id),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, item_id) REFERENCES items(vault_id, id),
  FOREIGN KEY (vault_id, tag_id) REFERENCES tags(vault_id, id)
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (vault_id) REFERENCES vaults(id)
);

CREATE TABLE IF NOT EXISTS processing_jobs (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  item_id TEXT,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'succeeded', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_after INTEGER,
  locked_at INTEGER,
  error_code TEXT,
  error_message TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  idempotency_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE (vault_id, idempotency_key),
  FOREIGN KEY (vault_id) REFERENCES vaults(id),
  FOREIGN KEY (vault_id, item_id) REFERENCES items(vault_id, id)
);

CREATE TABLE IF NOT EXISTS search_documents (
  item_id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (vault_id) REFERENCES vaults(id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
  title,
  content,
  tags,
  content='search_documents',
  content_rowid='rowid',
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS search_documents_ai AFTER INSERT ON search_documents BEGIN
  INSERT INTO search_fts(rowid, title, content, tags)
  VALUES (new.rowid, new.title, new.content, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS search_documents_ad AFTER DELETE ON search_documents BEGIN
  INSERT INTO search_fts(search_fts, rowid, title, content, tags)
  VALUES ('delete', old.rowid, old.title, old.content, old.tags);
END;

CREATE TRIGGER IF NOT EXISTS search_documents_au AFTER UPDATE ON search_documents BEGIN
  INSERT INTO search_fts(search_fts, rowid, title, content, tags)
  VALUES ('delete', old.rowid, old.title, old.content, old.tags);
  INSERT INTO search_fts(rowid, title, content, tags)
  VALUES (new.rowid, new.title, new.content, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS revisions_no_update BEFORE UPDATE ON revisions
BEGIN
  SELECT RAISE(ABORT, 'revisions are immutable');
END;

CREATE TRIGGER IF NOT EXISTS revisions_no_delete BEFORE DELETE ON revisions
BEGIN
  SELECT RAISE(ABORT, 'revisions are immutable');
END;

CREATE TRIGGER IF NOT EXISTS items_revision_fk AFTER UPDATE OF current_revision_id ON items
WHEN NEW.current_revision_id IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM revisions
      WHERE vault_id = NEW.vault_id AND item_id = NEW.id AND id = NEW.current_revision_id
    )
    THEN RAISE(ABORT, 'current revision does not exist for this item')
  END;
END;

CREATE INDEX IF NOT EXISTS idx_items_updated ON items(vault_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_kind ON items(vault_id, kind, status);
CREATE INDEX IF NOT EXISTS idx_items_zone ON items(vault_id, zone, status);
CREATE INDEX IF NOT EXISTS idx_items_processing ON items(vault_id, processing_state);
CREATE INDEX IF NOT EXISTS idx_revisions_item ON revisions(vault_id, item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sources_type ON sources(vault_id, source_type);
CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(vault_id, from_item_id, relation_type);
CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(vault_id, to_item_id, relation_type);
CREATE INDEX IF NOT EXISTS idx_collection_items_item ON collection_items(vault_id, item_id);
CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags(vault_id, tag_id);
CREATE INDEX IF NOT EXISTS idx_activities_target ON activities(vault_id, target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON processing_jobs(vault_id, status, run_after);
CREATE INDEX IF NOT EXISTS idx_search_documents_vault ON search_documents(vault_id, updated_at DESC);
