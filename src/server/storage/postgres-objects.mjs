import { createConnection } from 'node:net';
import { once } from 'node:events';
import postgres from 'postgres';
import { publicAddress } from '../upstream.mjs';

export function createPostgresObjectRequest(options) {
  return async function requestPostgresObject(binding, method, key, body) {
    const connectionOptions = { prepare: false, max: 1, connect_timeout: 5 };
    const sql = binding.databaseUrl ? postgres(binding.databaseUrl, connectionOptions) : postgres({
      ...connectionOptions,
      host: binding.host, port: binding.port, database: binding.database || 'postgres', user: binding.user, password: binding.password,
      ssl: { rejectUnauthorized: true, servername: binding.host },
      socket: async () => {
        const signal = AbortSignal.timeout(5000);
        const pinned = await (options.resolvePublicAddress
          ? options.resolvePublicAddress(binding.host, signal)
          : publicAddress(binding.host, false, signal));
        const socket = createConnection({ host: pinned.address, port: binding.port });
        try {
          await once(socket, 'connect', { signal });
          socket.host = binding.host;
          return socket;
        } catch (error) {
          socket.destroy();
          throw error;
        }
      },
    });
    try {
      if (method === 'PUT') {
        await sql`INSERT INTO public.subgraft_objects (object_key, payload) VALUES (${key}, ${body}) ON CONFLICT (object_key) DO UPDATE SET payload = EXCLUDED.payload`;
      } else if (method === 'DELETE') {
        await sql`DELETE FROM public.subgraft_objects WHERE object_key = ${key}`;
      } else {
        const maxBytes = Math.max(options.maxConfigBytes, options.maxArtifactBytes) * 3;
        const [row] = await sql`SELECT payload FROM public.subgraft_objects WHERE object_key = ${key} AND octet_length(payload) <= ${maxBytes}`;
        if (!row) throw Error();
        return row.payload;
      }
    } catch {
      throw Error('PostgreSQL 发布存储操作失败');
    } finally { await sql.end({ timeout: 1 }); }
  };
}
