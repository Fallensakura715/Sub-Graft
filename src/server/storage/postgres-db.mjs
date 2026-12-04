import postgres from 'postgres';
import { toPostgresPlaceholders } from './http-sql.mjs';

const rlsStatements = [
  'ALTER TABLE subgraft_lock ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE subgraft_workspace ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE subgraft_publication ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE subgraft_source_snapshot ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE subgraft_cleanup ENABLE ROW LEVEL SECURITY',
];

function postgresQuery(connection) {
  return {
    all(sql, ...params) {
      return connection.unsafe(toPostgresPlaceholders(sql), params);
    },
  };
}

async function initializeSchema(sql, schemaStatements) {
  if (!Array.isArray(schemaStatements) || !schemaStatements.length) return;
  await sql.begin(async (transaction) => {
    await transaction.unsafe('SELECT pg_advisory_xact_lock(718782341)');
    for (const statement of schemaStatements) {
      if (statement.trim()) await transaction.unsafe(statement);
    }
    for (const rls of rlsStatements) {
      await transaction.unsafe(rls);
    }
  });
}

export async function openPostgresDatabase({
  databaseUrl,
  schemaStatements = [],
  stateless = false,
  postgresFactory,
}) {
  if (!databaseUrl) throw Error('缺少 PostgreSQL 连接地址');
  const createSql = postgresFactory || postgres;

  if (stateless) {
    let initPromise;
    async function withConnection(run) {
      const sql = createSql(databaseUrl, { max: 1, prepare: false, connect_timeout: 5, idle_timeout: 1 });
      try {
        return await run(sql);
      } finally {
        await sql.end({ timeout: 1 }).catch(() => {});
      }
    }
    async function ensureReady() {
      if (!Array.isArray(schemaStatements) || !schemaStatements.length) return;
      if (!initPromise) {
        initPromise = withConnection((sql) => initializeSchema(sql, schemaStatements)).catch((error) => {
          initPromise = undefined;
          throw error;
        });
      }
      await initPromise;
    }
    return {
      async all(sqlText, ...params) {
        await ensureReady();
        return withConnection((sql) => postgresQuery(sql).all(sqlText, ...params));
      },
      async transaction(run) {
        await ensureReady();
        return withConnection((sql) => sql.begin(async (transaction) => {
          const tx = postgresQuery(transaction);
          await tx.all('SELECT id FROM subgraft_lock WHERE id = 1 FOR UPDATE');
          return run(tx);
        }));
      },
      close() {},
    };
  }

  const sql = createSql(databaseUrl, { max: 3, prepare: false, connect_timeout: 5, idle_timeout: 20 });
  const db = postgresQuery(sql);
  try {
    await initializeSchema(sql, schemaStatements);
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
