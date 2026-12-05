import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { openLibsqlDatabase } from './http-sql.mjs';
import { openPostgresDatabase } from './postgres-db.mjs';

const migration = new URL('./schema.sql', import.meta.url);

export async function openDatabase({ driver, databaseUrl, databaseAuthToken, sqlitePath }) {
  const ddl = await readFile(migration, 'utf8');
  const schemaStatements = ddl.split(';').map((part) => part.trim()).filter(Boolean);
  if (driver === 'postgres') {
    return openPostgresDatabase({ databaseUrl, schemaStatements });
  }
  if (driver === 'libsql') {
    return openLibsqlDatabase({ databaseUrl, authToken: databaseAuthToken, schemaStatements });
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
        try { sqlite.exec('ROLLBACK'); } catch {}
        throw error;
      }
    }),
    close: () => enqueue(() => {
      statements.clear();
      sqlite.close();
    }),
  };
}