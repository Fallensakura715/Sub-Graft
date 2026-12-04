import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

const migration = new URL('./schema.sql', import.meta.url);

function postgresQuery(connection) {
  return {
    all(sql, ...params) {
      let index = 0;
      return connection.unsafe(sql.replaceAll('?', () => '$' + ++index), params);
    },
  };
}

function groupSourceVersions(rows) {
  const byPublication = new Map();
  for (const row of rows) {
    let versions = byPublication.get(row.publication_id);
    if (!versions) {
      versions = {};
      byPublication.set(row.publication_id, versions);
    }
    versions[row.source_id] = String(row.version || '');
  }
  return byPublication;
}

function joinSnapshotParts(rows) {
  const bySnapshot = new Map();
  for (const row of rows) {
    let parts = bySnapshot.get(row.id);
    if (!parts) {
      parts = [];
      bySnapshot.set(row.id, parts);
    }
    parts.push(row.payload);
  }
  return bySnapshot;
}

export async function openDatabase({ driver, databaseUrl, sqlitePath }) {
  const ddl = await readFile(migration, 'utf8');
  if (driver === 'postgres') {
    if (!databaseUrl) throw Error('缺少 PostgreSQL 连接地址');
    const sql = postgres(databaseUrl, { max: 3, prepare: false, connect_timeout: 5, idle_timeout: 20 });
    const db = postgresQuery(sql);
    try {
      await sql.begin(async (transaction) => {
        await transaction.unsafe('SELECT pg_advisory_xact_lock(718782341)');
        const existingRows = await transaction.unsafe(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'subgraft_%'",
        );
        const existingTables = new Set(existingRows.map((row) => row.table_name));
        if (existingTables.has('subgraft_publication')) {
          if (!existingTables.has('subgraft_workspace')) {
            await transaction.unsafe(`CREATE TABLE IF NOT EXISTS subgraft_workspace (
              id TEXT PRIMARY KEY,
              manage_digest TEXT UNIQUE NOT NULL,
              owner TEXT NOT NULL,
              touched BIGINT NOT NULL
            )`);
          }
          await transaction.unsafe('ALTER TABLE subgraft_publication ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES subgraft_workspace (id) ON DELETE CASCADE');
          await transaction.unsafe("ALTER TABLE subgraft_publication ADD COLUMN IF NOT EXISTS source_versions TEXT NOT NULL DEFAULT '{}'");
        }
        if (existingTables.has('subgraft_source_snapshot')) {
          await transaction.unsafe("ALTER TABLE subgraft_source_snapshot ADD COLUMN IF NOT EXISTS payload TEXT NOT NULL DEFAULT ''");
        }
        for (const statement of ddl.split(';').filter((part) => part.trim())) await transaction.unsafe(statement);
        await transaction.unsafe('ALTER TABLE subgraft_lock ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_workspace ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_publication ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_source_snapshot ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_cleanup ENABLE ROW LEVEL SECURITY');
        if (existingTables.has('subgraft_workspace_publication')) {
          await transaction.unsafe(`UPDATE subgraft_publication AS p
            SET workspace_id = w.workspace_id
            FROM subgraft_workspace_publication AS w
            WHERE w.publication_id = p.id AND p.workspace_id IS NULL`);
          await transaction.unsafe('DROP TABLE subgraft_workspace_publication');
        }
        if (existingTables.has('subgraft_publication_source')) {
          const rows = await transaction.unsafe('SELECT publication_id, source_id, version FROM subgraft_publication_source');
          for (const [publicationId, versions] of groupSourceVersions(rows)) {
            await transaction.unsafe(
              "UPDATE subgraft_publication SET source_versions = $1 WHERE id = $2 AND source_versions = '{}'",
              [JSON.stringify(versions), publicationId],
            );
          }
          await transaction.unsafe('DROP TABLE subgraft_publication_source');
        }
        if (existingTables.has('subgraft_source_snapshot_part')) {
          const rows = await transaction.unsafe('SELECT id, payload FROM subgraft_source_snapshot_part ORDER BY id, part');
          for (const [id, parts] of joinSnapshotParts(rows)) {
            await transaction.unsafe(
              "UPDATE subgraft_source_snapshot SET payload = $1 WHERE id = $2 AND payload = ''",
              [parts.join(''), id],
            );
          }
          await transaction.unsafe('DROP TABLE subgraft_source_snapshot_part');
        }
      });
    } catch (error) {
      await sql.end({ timeout: 1 });
      throw error;
    }
    return {
      ...db,
      transaction: (run) => sql.begin(async (transaction) => {
        const tx = postgresQuery(transaction);
        await tx.all('SELECT id FROM subgraft_lock WHERE id = 1 FOR UPDATE');
        return run(tx);
      }),
      close: () => sql.end({ timeout: 1 }),
    };
  }
  if (sqlitePath !== ':memory:') await mkdir(path.dirname(sqlitePath), { recursive: true });
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(sqlitePath);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const existingRows = sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name LIKE 'subgraft_%'").all();
    const existingTables = new Map(existingRows.map((row) => [row.name, String(row.sql || '')]));
    if (existingTables.has('subgraft_publication')) {
      if (!existingTables.has('subgraft_workspace')) {
        sqlite.exec(`CREATE TABLE IF NOT EXISTS subgraft_workspace (
          id TEXT PRIMARY KEY,
          manage_digest TEXT UNIQUE NOT NULL,
          owner TEXT NOT NULL,
          touched BIGINT NOT NULL
        )`);
      }
      const pubSql = existingTables.get('subgraft_publication');
      if (!/\bworkspace_id\b/i.test(pubSql)) {
        sqlite.exec('ALTER TABLE subgraft_publication ADD COLUMN workspace_id TEXT REFERENCES subgraft_workspace (id) ON DELETE CASCADE');
      }
      if (!/\bsource_versions\b/i.test(pubSql)) {
        sqlite.exec("ALTER TABLE subgraft_publication ADD COLUMN source_versions TEXT NOT NULL DEFAULT '{}'");
      }
    }
    if (existingTables.has('subgraft_source_snapshot') && !/\bpayload\b/i.test(existingTables.get('subgraft_source_snapshot'))) {
      sqlite.exec("ALTER TABLE subgraft_source_snapshot ADD COLUMN payload TEXT NOT NULL DEFAULT ''");
    }
    sqlite.exec(ddl);
    if (existingTables.has('subgraft_workspace_publication')) {
      sqlite.exec(`UPDATE subgraft_publication
        SET workspace_id = (
          SELECT workspace_id FROM subgraft_workspace_publication WHERE publication_id = subgraft_publication.id
        )
        WHERE workspace_id IS NULL
          AND EXISTS (SELECT 1 FROM subgraft_workspace_publication WHERE publication_id = subgraft_publication.id)`);
      sqlite.exec('DROP TABLE subgraft_workspace_publication');
    }
    if (existingTables.has('subgraft_publication_source')) {
      const rows = sqlite.prepare('SELECT publication_id, source_id, version FROM subgraft_publication_source').all();
      const update = sqlite.prepare("UPDATE subgraft_publication SET source_versions = ? WHERE id = ? AND source_versions = '{}'");
      for (const [publicationId, versions] of groupSourceVersions(rows)) {
        update.run(JSON.stringify(versions), publicationId);
      }
      sqlite.exec('DROP TABLE subgraft_publication_source');
    }
    if (existingTables.has('subgraft_source_snapshot_part')) {
      const rows = sqlite.prepare('SELECT id, payload FROM subgraft_source_snapshot_part ORDER BY id, part').all();
      const update = sqlite.prepare("UPDATE subgraft_source_snapshot SET payload = ? WHERE id = ? AND payload = ''");
      for (const [id, parts] of joinSnapshotParts(rows)) {
        update.run(parts.join(''), id);
      }
      sqlite.exec('DROP TABLE subgraft_source_snapshot_part');
    }
    sqlite.exec('COMMIT');
  } catch (error) {
    try { sqlite.exec('ROLLBACK'); } catch {}
    sqlite.close();
    throw error;
  }
  const statements = new Map();
  const prepare = (sql) => {
    let stmt = statements.get(sql);
    if (!stmt) {
      stmt = sqlite.prepare(sql);
      if (statements.size >= 128) statements.clear();
      statements.set(sql, stmt);
    }
    return stmt;
  };
  const tx = { all: (sql, ...params) => prepare(sql).all(...params) };
  let queue = Promise.resolve();
  function enqueue(run) {
    const next = queue.then(run);
    queue = next.catch(() => {});
    return next;
  }
  return {
    all: (sql, ...params) => enqueue(() => tx.all(sql, ...params)),
    transaction: (run) => enqueue(async () => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await run(tx);
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }),
    close: () => enqueue(() => {
      statements.clear();
      sqlite.close();
    }),
  };
}
