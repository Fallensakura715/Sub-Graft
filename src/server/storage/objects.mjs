import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { once } from 'node:events';
import path from 'node:path';
import aws4 from 'aws4';
import postgres from 'postgres';
import { upstreamRequest, upstreamUrl, publicAddress } from '../upstream.mjs';

export async function openVault({ key, sqlitePath, driver, publicMode }) {
  let material = key && Buffer.from(key, 'base64');
  if (!material && !publicMode && driver === 'sqlite') {
    if (sqlitePath === ':memory:') material = randomBytes(32);
    else {
      const filename = sqlitePath + '.key';
      await mkdir(path.dirname(filename), { recursive: true });
      try { await writeFile(filename, randomBytes(32), { flag: 'wx', mode: 0o600 }); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      material = await readFile(filename);
    }
  }
  if (material?.length !== 32) throw Error('SUBGRAFT_STORAGE_KEY 必须为 Base64 编码的 32 字节密钥');
  return {
    sourceKey(url) {
      return createHmac('sha256', material).update('subgraft-source\0').update(url).digest('hex');
    },
    seal(value, context) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', material, nonce);
      cipher.setAAD(Buffer.from(context));
      const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value))), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64');
    },
    read(blob, context) {
      const bytes = Buffer.from(blob, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', material, bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]));
    },
  };
}

function postgresBinding(input, options) {
  let host, port, user, password, database;
  try {
    if (input.mode === 'user' && !input.databaseUrl) {
      host = String(input.host || '').toLowerCase();
      port = Number(input.port || 5432);
      user = String(input.user || '');
      password = String(input.password || '');
      database = 'postgres';
    } else {
      if (typeof input.databaseUrl !== 'string' || input.databaseUrl.length > 4096) throw Error();
      const url = new URL(input.databaseUrl.trim());
      if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash || !/^\/[^/]+$/.test(url.pathname) ||
          [...url.searchParams].some(([key, value]) =>
            !(key === 'sslmode' && ['require', 'verify-ca', 'verify-full'].includes(value)))) {
        throw Error('数据库 URL 仅支持 sslmode 连接参数');
      }
      host = url.hostname.toLowerCase();
      port = Number(url.port || 5432);
      user = decodeURIComponent(url.username);
      password = decodeURIComponent(url.password);
      database = decodeURIComponent(url.pathname.slice(1));
    }
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) || host.length > 253 ||
        ![5432, 6543].includes(port) || !user || user.length > 100 || !password || password.length > 512 ||
        !database || database.length > 100 || [user, password, database].some((value) => /[\x00-\x1f\x7f]/.test(value))) throw Error();
  } catch {
    throw Error('请填写含数据库名、角色和密码的 PostgreSQL URL。端口须为 5432 或 6543，连接参数仅支持 sslmode');
  }
  const supportedHost = /^(?:db\.[a-z0-9-]+\.supabase\.co|[a-z0-9.-]+\.pooler\.supabase\.com|[a-z0-9.-]+\.neon\.tech)$/.test(host);
  if (!supportedHost && !options.postgresStorageHosts?.includes(host)) throw Error('此后端未允许该 PostgreSQL 主机');
  return { type: 'postgres', host, port, user, password, database };
}

export function storageMode(binding) {
  return binding.defaultStorage || binding.type === 'default' ? 'default' : binding.type;
}

export function normalizeBinding(input, options) {
  if (!input || input.mode === 'default') return options.defaultStorage;
  if (input.mode === 'environment' && options.environmentStorage) return options.environmentStorage;
  if (!options.allowUserStorage) throw Error('此后端未启用自带存储');
  const type = input.mode === 'user' ? input.type : input.mode;
  if (type === 'postgres') return postgresBinding(input, options);
  if (type !== 's3') throw Error('存储类型无效');
  const { url } = upstreamUrl(input.endpoint, { publicMode: options.publicMode, allowHosts: options.policy.allowHosts });
  const value = {
    type: 's3',
    endpoint: url.href.replace(/\/$/, ''),
    bucket: String(input.bucket || ''),
    region: String(input.region || 'auto'),
    accessKeyId: String(input.accessKeyId || ''),
    secretAccessKey: String(input.secretAccessKey || ''),
    sessionToken: String(input.sessionToken || ''),
  };
  if (url.search || (url.pathname !== '/' && !/^\/[a-zA-Z0-9_./-]+$/.test(url.pathname)) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,62}$/.test(value.bucket) || !/^[\w-]{1,40}$/.test(value.region) ||
      !value.accessKeyId || !value.secretAccessKey || [value.accessKeyId, value.secretAccessKey, value.sessionToken].some((field) => field.length > 2048 || /[\r\n]/.test(field))) {
    throw Error('请填写有效的存储端点、私有桶和专用访问密钥');
  }
  return value;
}

export function createObjectStorage(options) {
  async function request(binding, method, key, body) {
    if (binding.type === 'postgres') {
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
      return;
    }
    const endpoint = new URL(binding.endpoint);
    const objectPath = endpoint.pathname.replace(/\/$/, '') + '/' + binding.bucket + '/' + key;
    const signed = aws4.sign({
      host: endpoint.host, path: objectPath, service: 's3', region: binding.region,
      method, body, headers: body === undefined ? {} : { 'Content-Type': 'application/octet-stream' },
    }, binding);
    const result = await (options.request || upstreamRequest)(new URL(objectPath, endpoint), {
      method, body, headers: signed.headers, maxBytes: options.maxArtifactBytes * 3,
      redirectLimit: 0, policy: options.policy,
    });
    if (result.status >= 200 && result.status < 300 || method === 'DELETE' && result.status === 404) return result.text;
    throw Error('对象存储操作失败');
  }
  return {
    put: (binding, key, value) => request(binding, 'PUT', key, value),
    get: (binding, key) => request(binding, 'GET', key),
    remove: (binding, key) => request(binding, 'DELETE', key),
  };
}
