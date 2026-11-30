CREATE TABLE IF NOT EXISTS studio_lock (id INTEGER PRIMARY KEY, flag INTEGER NOT NULL);
INSERT INTO studio_lock (id, flag) VALUES (1, 0) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS studio_publication (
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
CREATE INDEX IF NOT EXISTS studio_publication_owner ON studio_publication (owner);
CREATE INDEX IF NOT EXISTS studio_publication_activity ON studio_publication (last_used, created);

CREATE TABLE IF NOT EXISTS studio_quota (
  id TEXT PRIMARY KEY,
  expires BIGINT NOT NULL,
  count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_quota_expiry ON studio_quota (expires);

CREATE TABLE IF NOT EXISTS studio_cleanup (
  id TEXT PRIMARY KEY,
  binding TEXT NOT NULL,
  object_key TEXT NOT NULL,
  due BIGINT NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_cleanup_due ON studio_cleanup (due);
