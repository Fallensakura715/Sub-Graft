CREATE TABLE IF NOT EXISTS subgraft_blob (
  object_key TEXT NOT NULL,
  part INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (object_key, part)
);
