import { createHandler } from './handler.mjs';
import { publicationOptions, serviceError } from './publications.mjs';
import { createObjectStorage } from './storage/objects.mjs';
import { resolvePublicDns, upstreamUrl } from './upstream.mjs';

const readRevision = 'SELECT flag FROM subgraft_lock WHERE id = 1';
const advanceRevision = 'UPDATE subgraft_lock SET flag = flag + 1 WHERE id = 1';
const guardRevision = 'UPDATE subgraft_lock SET flag = CASE WHEN flag = ? THEN flag + 1 ELSE NULL END WHERE id = 1';
const isRead = (sql) => /^SELECT\s/i.test(sql);
const initializedD1 = new WeakMap();
const handlerCache = new WeakMap();
const utilitiesByLoader = new WeakMap();

async function ensureD1Schema(database, schemaStatements = []) {
  if (!Array.isArray(schemaStatements) || !schemaStatements.length) return;
  let pending = initializedD1.get(database);
  if (!pending) {
    pending = Promise.resolve()
      .then(() => database.batch(schemaStatements.map((sql) => database.prepare(sql))))
      .catch((error) => {
        initializedD1.delete(database);
        throw error;
      });
    initializedD1.set(database, pending);
  }
  await pending;
}

function openD1(database, schemaStatements = []) {
  const prepare = (sql, params = []) => (params.length ? database.prepare(sql).bind(...params) : database.prepare(sql));
  const ensureReady = () => ensureD1Schema(database, schemaStatements);
  async function all(sql, ...params) {
    await ensureReady();
    const query = prepare(sql, params);
    if (isRead(sql)) return (await query.all()).results;
    const [, result] = await database.batch([prepare(advanceRevision), query]);
    return result.results;
  }
  async function revision() {
    await ensureReady();
    const value = await prepare(readRevision).first('flag');
    if (value === null || value === undefined) throw serviceError(503, 'D1 发布数据库尚未初始化');
    return value;
  }
  return {
    all,
    async transaction(run) {
      await ensureReady();
      // D1 batches commit atomically. The guard rolls back the batch if any write raced with its reads.
      for (let attempt = 0; attempt < 8; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 15 * attempt));
        const prior = await revision();
        const writes = [];
        try {
          const result = await run({ async all(sql, ...params) {
            if (isRead(sql)) return all(sql, ...params);
            writes.push(prepare(sql, params));
            return [];
          } });
          if (writes.length) await database.batch([prepare(guardRevision, [prior]), ...writes]);
          else if (await revision() !== prior) continue;
          return result;
        } catch (error) {
          if (await revision() === prior) throw error;
        }
      }
      throw serviceError(503, '发布存储繁忙，请稍后重试');
    },
    close() {},
  };
}

function createD1Objects(database, remote, schemaStatements = []) {
  const ensureReady = () => ensureD1Schema(database, schemaStatements);
  return {
    async put(binding, key, payload) {
      if (binding.type !== 'd1') return remote.put(binding, key, payload);
      await ensureReady();
      // Keep the encrypted chunks and the publication index below D1's per-row limit.
      const chunkSize = 256 * 1024;
      const queries = [];
      for (let offset = 0; offset < payload.length; offset += chunkSize) {
        queries.push(database.prepare('INSERT INTO subgraft_d1_object (object_key, part, payload) VALUES (?, ?, ?)')
          .bind(key, queries.length, payload.slice(offset, offset + chunkSize)));
      }
      await database.batch(queries);
    },
    async get(binding, key) {
      if (binding.type !== 'd1') return remote.get(binding, key);
      await ensureReady();
      const { results } = await database.prepare('SELECT payload FROM subgraft_d1_object WHERE object_key = ? ORDER BY part').bind(key).all();
      if (!results.length) throw Error('D1 发布对象不存在');
      return results.map(({ payload }) => payload).join('');
    },
    async remove(binding, key) {
      if (binding.type !== 'd1') return remote.remove(binding, key);
      await ensureReady();
      await database.prepare('DELETE FROM subgraft_d1_object WHERE object_key = ?').bind(key).run();
    },
  };
}

async function requestUpstream(value, options = {}) {
  const { method = 'GET', headers, body, redirectLimit = 2, maxBytes = 1024 * 1024, policy } = options;
  const signal = options.signal || AbortSignal.timeout(15000);
  const effectivePolicy = {
    publicMode: policy?.publicMode ?? true,
    allowHosts: policy?.allowHosts || [],
  };
  const { url, hostname, trusted } = upstreamUrl(value, effectivePolicy);
  if (!trusted) await resolvePublicDns(hostname, signal);
  const requestHeaders = new Headers(headers);
  const response = await fetch(url, { method, headers: requestHeaders, body, redirect: 'manual', signal, cache: 'no-store' });
  const location = response.headers.get('location');
  if ([301, 302, 303, 307, 308].includes(response.status) && location) {
    await response.body?.cancel();
    if (!redirectLimit || body || requestHeaders.has('authorization')) throw Error('上游重定向不受支持');
    let nextUrl;
    try {
      nextUrl = new URL(location, url);
    } catch {
      throw Error('上游重定向地址无效');
    }
    return requestUpstream(nextUrl, { ...options, signal, redirectLimit: redirectLimit - 1 });
  }
  if (method !== 'HEAD' && Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw Error('上游响应超过大小限制');
  }
  const chunks = [];
  let bytes = 0;
  if (response.body) {
    let exceeded = false;
    if (typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value: chunk } = await reader.read();
          if (done) break;
          bytes += chunk.byteLength;
          if (bytes > maxBytes) {
            exceeded = true;
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(chunk);
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes) {
          exceeded = true;
          break;
        }
        chunks.push(chunk);
      }
      if (exceeded) await response.body?.cancel?.().catch(() => {});
    }
    if (exceeded) throw Error('上游响应超过大小限制');
  }
  return { status: response.status, headers: Object.fromEntries(response.headers), text: Buffer.concat(chunks).toString('utf8') };
}

function workerConfigFingerprint(env, runtimeOptions) {
  const envEntries = Object.entries(env)
    .filter(([, value]) => value !== undefined && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'))
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([
    envEntries,
    Boolean(runtimeOptions.allowPostgresStorage),
    Array.isArray(runtimeOptions.schemaStatements) ? runtimeOptions.schemaStatements.length : 0,
  ]);
}

function createWorkerApiHandler(
  env,
  runtimeOptions = {},
) {
  const {
    initializeUtilities,
    createProtection,
    schemaStatements = [],
    allowPostgresStorage = false,
    createPostgresObjectRequest,
  } = runtimeOptions;
  if (!env?.DB) throw Error('MISSING_D1_BINDING');
  const fingerprint = workerConfigFingerprint(env, runtimeOptions);
  let byConfig = handlerCache.get(env.DB);
  const cached = byConfig?.get(fingerprint);
  if (
    cached &&
    cached.initializeUtilities === initializeUtilities &&
    cached.createProtection === createProtection &&
    cached.createPostgresObjectRequest === createPostgresObjectRequest
  ) {
    return cached.handler;
  }
  const options = publicationOptions(env, {
    createProtection,
    allowPostgresStorage,
    openDatabase: () => openD1(env.DB, schemaStatements),
  });
  options.loadUtilities = () => {
    if (typeof initializeUtilities !== 'function') return initializeUtilities;
    let promise = utilitiesByLoader.get(initializeUtilities);
    if (!promise) {
      promise = Promise.resolve().then(() => initializeUtilities());
      utilitiesByLoader.set(initializeUtilities, promise);
    }
    return promise;
  };
  options.request = requestUpstream;
  options.resolvePublicAddress = resolvePublicDns;
  options.leasePollInterval = 1000;
  options.embeddedStorageType = 'd1';
  options.objectKeySuffix = (binding, bytes) => (binding.type === 'd1' ? ':' + bytes : '');
  options.objectBytes = (value) => {
    const match = value.match(/^subgraft\/[\w-]+\/(?:config|artifact)-[\w-]+:(\d+)$/);
    if (match) return Number(match[1]);
  };
  if (options.defaultStorage.type === 'default') options.defaultStorage = { type: 'd1', defaultStorage: true };
  if (allowPostgresStorage && typeof createPostgresObjectRequest === 'function') {
    options.postgresRequest = createPostgresObjectRequest(options);
  }
  options.objects = createD1Objects(env.DB, createObjectStorage(options), schemaStatements);
  const handler = createHandler(options);
  if (!byConfig) {
    byConfig = new Map();
    handlerCache.set(env.DB, byConfig);
  }
  if (byConfig.size >= 8) byConfig.clear();
  byConfig.set(fingerprint, {
    initializeUtilities,
    createProtection,
    createPostgresObjectRequest,
    handler,
  });
  return handler;
}

function workerConfigErrorMessage(error) {
  if (error?.message === 'MISSING_D1_BINDING') return 'Workers 后端缺少 D1 数据库绑定 DB';
  if (error?.message?.includes('SUBGRAFT_STORAGE_KEY')) return 'Workers 后端缺少存储密钥 SUBGRAFT_STORAGE_KEY';
  return 'Workers 后端配置无效，请检查环境变量和 D1 绑定';
}

export async function handleWorkerApiRequest(request, env, runtimeOptions) {
  const url = new URL(request.url);
  let handler;
  try {
    handler = createWorkerApiHandler(env, runtimeOptions);
  } catch (error) {
    return Response.json({ error: workerConfigErrorMessage(error) }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const req = {
    url: url.pathname + url.search,
    method: request.method,
    headers: { ...Object.fromEntries(request.headers), host: url.host },
    socket: { encrypted: url.protocol === 'https:', remoteAddress: request.headers.get('CF-Connecting-IP') },
    async *[Symbol.asyncIterator]() { if (request.body) yield* request.body; },
  };
  const headers = new Headers();
  let status;
  let response;
  await handler(req, {
    setHeader(name, value) { headers.set(name, value); },
    writeHead(code, values = {}) {
      status = code;
      for (const [name, value] of Object.entries(values)) headers.set(name, value);
    },
    end(body) { response = new Response(request.method === 'HEAD' ? null : body, { status, headers }); },
  });
  return response;
}

export async function handleWorkerScheduled(env, runtimeOptions) {
  await createWorkerApiHandler(env, runtimeOptions).cleanup();
}
