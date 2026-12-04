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

export async function openDatabase({ driver, databaseUrl, sqlitePath }) {
  const ddl = await readFile(migration, 'utf8');
  if (driver === 'postgres') {
    if (!databaseUrl) throw Error('缺少 PostgreSQL 连接地址');
    const sql = postgres(databaseUrl, { max: 3, prepare: false, connect_timeout: 5, idle_timeout: 20 });
    const db = postgresQuery(sql);
    try {
      await sql.begin(async (transaction) => {
        await transaction.unsafe('SELECT pg_advisory_xact_lock(718782341)');
        for (const statement of ddl.split(';').filter((part) => part.trim())) await transaction.unsafe(statement);
        await transaction.unsafe('ALTER TABLE subgraft_publication ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_workspace ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_workspace_publication ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_cleanup ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_lock ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_source_snapshot ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_source_snapshot_part ENABLE ROW LEVEL SECURITY');
        await transaction.unsafe('ALTER TABLE subgraft_publication_source ENABLE ROW LEVEL SECURITY');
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
  sqlite.exec(ddl);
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
