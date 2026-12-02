CREATE TABLE IF NOT EXISTS subgraft_lock (id INTEGER PRIMARY KEY, flag INTEGER NOT NULL);
INSERT INTO subgraft_lock (id, flag) VALUES (1, 0) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS subgraft_publication (
  id TEXT PRIMARY KEY,
  read_digest TEXT UNIQUE NOT NULL,
  manage_digest TEXT UNIQUE NOT NULL,
  owner TEXT NOT NULL,
  client TEXT NOT NULL,
  version INTEGER NOT NULL,
  created BIGINT NOT NULL,
  last_used BIGINT NOT NULL,
  built BIGINT NOT NULL,
  built_version INTEGER NOT NULL,
  lease_until BIGINT NOT NULL,
  lease TEXT NOT NULL,
  binding TEXT NOT NULL,
  config TEXT NOT NULL,
  artifact TEXT NOT NULL,
  bytes BIGINT NOT NULL,
  source_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subgraft_publication_owner ON subgraft_publication (owner);
CREATE INDEX IF NOT EXISTS subgraft_publication_activity ON subgraft_publication (last_used, created);

CREATE TABLE IF NOT EXISTS subgraft_workspace (
  id TEXT PRIMARY KEY,
  manage_digest TEXT UNIQUE NOT NULL,
  owner TEXT NOT NULL,
  touched BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS subgraft_workspace_publication (
  workspace_id TEXT NOT NULL REFERENCES subgraft_workspace (id) ON DELETE CASCADE,
  client TEXT NOT NULL,
  publication_id TEXT UNIQUE NOT NULL REFERENCES subgraft_publication (id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, client)
);

CREATE TABLE IF NOT EXISTS subgraft_source_snapshot (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  updated BIGINT NOT NULL,
  lease TEXT NOT NULL,
  lease_until BIGINT NOT NULL,
  bytes BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS subgraft_source_snapshot_expiry ON subgraft_source_snapshot (updated, lease_until);

CREATE TABLE IF NOT EXISTS subgraft_source_snapshot_part (
  id TEXT NOT NULL REFERENCES subgraft_source_snapshot (id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (id, part)
);

CREATE TABLE IF NOT EXISTS subgraft_publication_source (
  publication_id TEXT NOT NULL REFERENCES subgraft_publication (id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (publication_id, source_id)
);

CREATE TABLE IF NOT EXISTS subgraft_cleanup (
  id TEXT PRIMARY KEY,
  binding TEXT NOT NULL,
  object_key TEXT NOT NULL,
  due BIGINT NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subgraft_cleanup_due ON subgraft_cleanup (due);
