import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { CLIENTS } from '../shared/model.js';
import { openDatabase } from './storage/database.mjs';
import { createObjectStorage, normalizeBinding, openVault, storageMode } from './storage/objects.mjs';
import { compilePublished, isRemoteSource, normalizeSources, refreshSource } from './subscriptions.mjs';

const day = 86400000;
const token = () => randomBytes(24).toString('base64url');
export const validToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
const digest = (value) => createHash('sha256').update(value).digest('hex');

export function serviceError(status, message) {
  return Object.assign(new Error(message), { status });
}

function integer(env, key, defaultValue, min = 1) {
  if (!env[key]) return defaultValue;
  const value = Number(env[key]);
  if (!Number.isSafeInteger(value) || value < min) throw Error(key + ' 设置无效');
  return value;
}

export function publicationOptions(env = process.env) {
  const publicMode = env.STUDIO_PUBLIC === '1' || env.VERCEL === '1';
  const databaseUrl = env.STUDIO_DATABASE_URL?.trim();
  const driver = env.STUDIO_DB_DRIVER || (databaseUrl ? 'postgres' : 'sqlite');
  if (!['sqlite', 'postgres'].includes(driver) || (env.VERCEL === '1' && driver !== 'postgres')) throw Error('Vercel 需要配置 PostgreSQL 主库');
  let publicUrl = '';
  if (env.STUDIO_PUBLIC_URL) {
    const url = new URL(env.STUDIO_PUBLIC_URL);
    if (url.origin !== env.STUDIO_PUBLIC_URL.replace(/\/$/, '') ||
      (url.protocol !== 'https:' && (publicMode || url.protocol !== 'http:'))) throw Error('公开站点地址无效');
    publicUrl = url.origin;
  }
  if (env.VERCEL === '1' && !env.STUDIO_PULL_PROXY_SECRET) throw Error('Vercel 公共订阅需要配置无路径访问令牌的代理入口');
  if (publicMode && (!publicUrl || !env.STUDIO_STORAGE_KEY || !env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY)) {
    throw Error('公共模式需要配置公开站点地址、存储密钥和 Turnstile');
  }
  const options = {
    publicMode, driver, publicUrl,
    sqlitePath: path.resolve(env.STUDIO_SQLITE_PATH || '.runtime/studio.sqlite'),
    databaseUrl, key: env.STUDIO_STORAGE_KEY,
    allowedOrigins: (env.STUDIO_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean),
    policy: { publicMode, allowHosts: (env.STUDIO_TRUSTED_UPSTREAM_HOSTS || '').split(',').map((value) => value.trim()).filter(Boolean) },
    allowUserStorage: env.STUDIO_ALLOW_USER_STORAGE !== '0',
    postgresStorageHosts: (env.STUDIO_POSTGRES_STORAGE_HOSTS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean),
    refreshMs: integer(env, 'STUDIO_REFRESH_SECONDS', publicMode ? 60 : 0, 0) * 1000,
    unusedMs: integer(env, 'STUDIO_UNUSED_DAYS', 30) * day,
    unbuiltMs: integer(env, 'STUDIO_NEVER_PULLED_DAYS', 7) * day,
    maxSources: integer(env, 'STUDIO_MAX_SOURCES', 8),
    maxConfigBytes: integer(env, 'STUDIO_MAX_CONFIG_BYTES', 512 * 1024),
    maxArtifactBytes: integer(env, 'STUDIO_MAX_ARTIFACT_BYTES', 1024 * 1024),
    maxDbBytes: integer(env, 'STUDIO_MAX_DB_BYTES', 128 * 1024 * 1024),
    maxPublications: integer(env, 'STUDIO_MAX_PUBLICATIONS', publicMode ? 500 : 1000),
    maxPerOwner: integer(env, 'STUDIO_MAX_PER_BROWSER', publicMode ? 5 : 100),
    createPerIp: integer(env, 'STUDIO_CREATE_PER_IP_HOUR', 10),
    globalPerMinute: integer(env, 'STUDIO_REQUESTS_GLOBAL_PER_MINUTE', 300),
    apiPerIp: integer(env, 'STUDIO_REQUESTS_PER_IP_MINUTE', 50),
    managementPerIp: integer(env, 'STUDIO_MANAGEMENT_PER_IP_MINUTE', 20),
    managementPerPublication: integer(env, 'STUDIO_MANAGEMENT_PER_PUBLICATION_MINUTE', 10),
    managementRotations: integer(env, 'STUDIO_MANAGEMENT_ROTATIONS_PER_HOUR', 4),
    readsPerLink: integer(env, 'STUDIO_REQUESTS_PER_LINK_MINUTE', 30),
    refreshPerDay: integer(env, 'STUDIO_UPSTREAM_REQUESTS_PER_DAY', 1500),
    upstreamBytes: integer(env, 'STUDIO_MAX_UPSTREAM_BYTES', 1024 * 1024),
    upstreamTimeout: integer(env, 'STUDIO_UPSTREAM_TIMEOUT_MS', 8000),
    concurrency: integer(env, 'STUDIO_UPSTREAM_CONCURRENCY', 3),
    turnstileSecret: env.TURNSTILE_SECRET_KEY,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY,
    cronSecret: env.CRON_SECRET,
    proxySecret: env.STUDIO_PULL_PROXY_SECRET,
  };
  const defaultMode = env.STUDIO_DEFAULT_STORAGE || 'database';
  if (!['database', 's3'].includes(defaultMode)) throw Error('STUDIO_DEFAULT_STORAGE 须为 database 或 s3');
  if (env.STUDIO_S3_ENDPOINT || defaultMode === 's3') {
    options.environmentStorage = normalizeBinding({
      mode: 's3', endpoint: env.STUDIO_S3_ENDPOINT, bucket: env.STUDIO_S3_BUCKET,
      region: env.STUDIO_S3_REGION, accessKeyId: env.STUDIO_S3_ACCESS_KEY, secretAccessKey: env.STUDIO_S3_SECRET_KEY,
    }, { ...options, allowUserStorage: true });
  }
  options.defaultStorage = { type: 'default' };
  if (defaultMode === 's3') {
    options.defaultStorage = { ...options.environmentStorage, defaultStorage: true };
  } else if (env.STUDIO_DEFAULT_DATABASE_URL?.trim()) {
    const defaultDatabaseUrl = env.STUDIO_DEFAULT_DATABASE_URL.trim();
    let url;
    try { url = new URL(defaultDatabaseUrl); } catch {}
    if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
        !/^\/[^/]+$/.test(url.pathname) || url.hash) {
      throw Error('STUDIO_DEFAULT_DATABASE_URL 须为包含数据库名的 PostgreSQL 连接地址');
    }
    options.defaultStorage = { type: 'postgres', databaseUrl: defaultDatabaseUrl, defaultStorage: true };
  }
  return options;
}

function expired(row, options, now) {
  return row.last_used ? Number(row.last_used) <= now - options.unusedMs : Number(row.created) <= now - options.unbuiltMs;
}

export function secretsEqual(a, b) {
  return Boolean(a && b) && timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
}

export function createPublications(options, compileRequest) {
  const objects = options.objects || createObjectStorage(options);
  let resources;
  const open = () => (resources ??= (async () => {
    const vault = await openVault(options);
    return { vault, db: await openDatabase(options) };
  })().catch((error) => { resources = undefined; throw error; }));
  const active = new Map();

  async function budget(tx, key, interval, limit, cost, now) {
    if (!cost) return true;
    const end = Math.floor(now / interval) * interval + interval;
    const id = key + ':' + end;
    const [row] = await tx.all('SELECT count FROM studio_quota WHERE id = ?', id);
    if (Number(row?.count || 0) + cost > limit) return false;
    await tx.all('INSERT INTO studio_quota (id, expires, count) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET count = studio_quota.count + EXCLUDED.count',
      id, end, cost);
    return true;
  }

  async function rate(tx, key, interval, limit, now) {
    if (!await budget(tx, key, interval, limit, 1, now)) throw serviceError(429, '请求过于频繁，请稍后重试');
  }

  async function verifyChallenge(proof) {
    if (!options.publicMode) return;
    if (typeof proof !== 'string' || !proof || proof.length > 2048) throw serviceError(403, '请完成人机验证');
    try {
      const verify = options.verifyChallenge || (async () => {
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST', body: new URLSearchParams({ secret: options.turnstileSecret, response: proof }),
          signal: AbortSignal.timeout(5000),
        });
        const result = await res.json();
        return result.success && options.allowedOrigins.concat(options.publicUrl).some((origin) => {
          return origin && new URL(origin).hostname === result.hostname;
        });
      });
      if (await verify(proof)) return;
    } catch {}
    throw serviceError(403, '人机验证失败，请重试');
  }

  async function chargeApi(ip, create = false) {
    if (!options.publicMode) return;
    const { db } = await open();
    const now = Date.now();
    await chargeGlobal(db, now);
    await db.transaction(async (tx) => {
      await rate(tx, 'ip:' + digest(ip), 60000, options.apiPerIp, now);
      if (create) await rate(tx, 'new:' + digest(ip), 3600000, options.createPerIp, now);
    });
  }

  async function chargeGlobal(db, now) {
    if (!options.publicMode) return;
    await db.transaction(async (tx) => {
      const minuteEnd = Math.floor(now / 60000) * 60000 + 60000;
      const [current] = await tx.all('SELECT id FROM studio_quota WHERE id = ?', 'all:' + minuteEnd);
      if (!current) await tx.all('DELETE FROM studio_quota WHERE expires <= ?', now);
      await rate(tx, 'all', 60000, options.globalPerMinute, now);
    });
  }

  function validate(data) {
    if (!Object.hasOwn(CLIENTS, data.client) || !data.config || typeof data.config !== 'object' || Array.isArray(data.config)) throw Error('缺少有效的客户端配置');
    if ((data.config.nodes?.length || 0) > 4000 || !Array.isArray(data.config.groups) || !Array.isArray(data.config.rules)) throw Error('客户端配置结构无效或节点过多');
    const input = { client: data.client, sources: normalizeSources(data.sources || [], options), config: data.config };
    if (Buffer.byteLength(JSON.stringify(input)) > options.maxConfigBytes) throw serviceError(413, '发布配置超过大小限制');
    return input;
  }

  async function assertCapacity(tx, { change = 0, added = false, owner = '' }) {
    const [usage] = await tx.all('SELECT COUNT(*) AS count, COALESCE(SUM(bytes), 0) AS bytes FROM studio_publication');
    if (added && Number(usage.count) >= options.maxPublications || change > 0 && Number(usage.bytes) + change > options.maxDbBytes) {
      throw serviceError(503, '发布存储容量已达上限');
    }
    if (added) {
      const [current] = await tx.all('SELECT COUNT(*) AS count FROM studio_publication WHERE owner = ?', owner);
      if (Number(current.count) >= options.maxPerOwner) throw serviceError(429, '当前浏览器的发布数量已达上限');
    }
  }

  async function payload(row, kind, vault) {
    if (!row[kind]) return null;
    const binding = vault.read(row.binding, row.id);
    const stored = binding.type === 'default' ? row[kind] : await objects.get(binding, row[kind]);
    return vault.read(stored, row.id + ':' + kind);
  }

  async function stage(binding, bindingBlob, id, kind, value, db, vault) {
    const stored = vault.seal(value, id + ':' + kind);
    if (binding.type === 'default') return { value: stored, bytes: Buffer.byteLength(stored) };
    const key = 'subscription-studio/' + id + '/' + kind + '-' + token();
    await db.transaction(async (tx) => {
      const [cleanup] = await tx.all('SELECT COUNT(*) AS count FROM studio_cleanup');
      if (Number(cleanup.count) >= options.maxPublications * 8) throw serviceError(503, '存储清理队列已达上限');
      await enqueue(tx, bindingBlob, key, Date.now() + 3600000);
    });
    await objects.put(binding, key, stored);
    if (kind === 'config' && await objects.get(binding, key) !== stored) throw Error('无法读回存储中的发布配置');
    return { value: key, bytes: Buffer.byteLength(key), staged: true };
  }

  async function verifyRemoval(binding, bindingBlob, id, db, vault) {
    const probe = await stage(binding, bindingBlob, id, 'config', { probe: true }, db, vault);
    await objects.remove(binding, probe.value);
    await db.all('DELETE FROM studio_cleanup WHERE id = ?', probe.value);
  }

  async function enqueue(tx, binding, key, due = Date.now()) {
    if (key.startsWith('subscription-studio/')) {
      await tx.all('INSERT INTO studio_cleanup (id, binding, object_key, due, attempts) VALUES (?, ?, ?, ?, 0) ON CONFLICT (id) DO UPDATE SET due = EXCLUDED.due',
        key, binding, key, due);
    }
  }

  async function removeRow(tx, row) {
    await enqueue(tx, row.binding, row.config);
    await enqueue(tx, row.binding, row.artifact);
    await tx.all('DELETE FROM studio_publication WHERE id = ?', row.id);
  }

  async function publish(data, { management, owner, ip }) {
    const hasManagement = management !== undefined;
    if (!hasManagement) {
      await chargeApi(ip, true);
      await verifyChallenge(data.challenge);
    }
    const { db, vault } = await open();
    const current = hasManagement ? await authorizeManagement(db, management, ip) : null;
    const input = validate(data);
    const now = Date.now();
    if (current && current.client !== input.client) throw Error('发布的客户端类型不可更改');
    const id = current?.id || token();
    const previousBinding = current && vault.read(current.binding, id);
    if (current) {
      const previous = await payload(current, 'config', vault);
      const names = new Set(input.sources.map(({ id }) => id));
      const retained = Array.isArray(data.sourceIds) ? new Set(data.sourceIds) : null;
      const savedSources = previous.sources.filter(({ id }) => !names.has(id) && (!retained || retained.has(id)));
      input.sources = normalizeSources([...input.sources, ...savedSources], options);
      if (!input.config.nodes?.length && previous.config.nodes?.length) input.config = { ...input.config, nodes: previous.config.nodes };
      if (Buffer.byteLength(JSON.stringify(input)) > options.maxConfigBytes) throw serviceError(413, '发布配置超过大小限制');
    }
    const checked = await compileRequest({ ...input, mode: 'template', structuralOnly: true });
    if (checked.errors?.length) throw Error(checked.errors.join('；'));
    const binding = data.storage || !current ? normalizeBinding(data.storage, options) : previousBinding;
    const changeStorage = current && JSON.stringify(binding) !== JSON.stringify(previousBinding);
    const bindingBlob = current && !changeStorage ? current.binding : vault.seal(binding, id);
    if (binding.type !== 'default' && (!current || changeStorage)) {
      await verifyRemoval(binding, bindingBlob, id, db, vault);
    }
    const config = await stage(binding, bindingBlob, id, 'config', input, db, vault);
    const oldArtifact = changeStorage && current.artifact ? await payload(current, 'artifact', vault) : null;
    const artifact = oldArtifact && await stage(binding, bindingBlob, id, 'artifact', oldArtifact, db, vault);
    const readToken = current ? undefined : token();
    const managementToken = current ? undefined : token();
    await db.transaction(async (tx) => {
      const latest = current && (await tx.all('SELECT * FROM studio_publication WHERE id = ?', id))[0];
      if (current && (!latest || latest.version !== current.version || latest.manage_digest !== current.manage_digest ||
        changeStorage && latest.artifact !== current.artifact)) throw serviceError(409, '发布已变化，请重试');
      const artifactValue = artifact ? artifact.value : latest?.artifact || '';
      const bytes = Buffer.byteLength(bindingBlob + artifactValue) + config.bytes;
      await assertCapacity(tx, { change: bytes - Number(latest?.bytes || 0), added: !latest, owner });
      if (latest) {
        await enqueue(tx, latest.binding, latest.config);
        if (changeStorage) await enqueue(tx, latest.binding, latest.artifact);
        await tx.all('UPDATE studio_publication SET version = version + 1, source_count = ?, binding = ?, config = ?, artifact = ?, bytes = ?, lease = ?, lease_until = 0 WHERE id = ?',
          input.sources.length, bindingBlob, config.value, artifactValue, bytes, '', id);
      } else {
        await tx.all('INSERT INTO studio_publication (id, read_digest, manage_digest, owner, client, version, created, last_used, built, built_version, lease_until, lease, binding, config, artifact, bytes, source_count) VALUES (?, ?, ?, ?, ?, 1, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?)',
          id, digest(readToken), digest(managementToken), owner, input.client, now, '', bindingBlob, config.value, '', bytes, input.sources.length);
      }
      if (config.staged) await tx.all('DELETE FROM studio_cleanup WHERE id = ?', config.value);
      if (artifact?.staged) await tx.all('DELETE FROM studio_cleanup WHERE id = ?', artifact.value);
    });
    return { readToken, managementToken, storage: storageMode(binding), version: Number(current?.version || 0) + 1 };
  }

  async function getManagement(db, management, now) {
    if (!validToken(management)) throw serviceError(404, '发布不存在或管理凭据无效');
    const [row] = await db.all('SELECT * FROM studio_publication WHERE manage_digest = ?', digest(management));
    if (!row || expired(row, options, now)) throw serviceError(404, '发布不存在或管理凭据无效');
    return row;
  }

  async function authorizeManagement(db, management, ip) {
    await chargeApi(ip);
    const now = Date.now();
    await db.transaction((tx) => rate(tx, 'manage-ip:' + digest(ip), 60000, options.managementPerIp, now));
    return db.transaction(async (tx) => {
      const row = await getManagement(tx, management, now);
      await rate(tx, 'manage-pub:' + row.id, 60000, options.managementPerPublication, now);
      return row;
    });
  }

  async function manage(action, management, ip, readToken) {
    const { db, vault } = await open();
    const row = await authorizeManagement(db, management, ip);
    if (action === 'status' || action === 'draft') {
      const storage = storageMode(vault.read(row.binding, row.id));
      const matches = validToken(readToken) && secretsEqual(digest(readToken), row.read_digest);
      if (action === 'status') return { matches, client: row.client, storage };
      return { ...await payload(row, 'config', vault), matches, storage };
    }
    return db.transaction(async (tx) => {
      const current = await getManagement(tx, management, Date.now());
      if (action === 'rotate-management') {
        if (!await budget(tx, 'manage-rotate:' + row.id, 3600000, options.managementRotations, 1, Date.now())) {
          throw serviceError(429, '管理 token 换发过于频繁，请稍后重试');
        }
        const managementToken = token();
        await tx.all('UPDATE studio_publication SET manage_digest = ? WHERE id = ?', digest(managementToken), current.id);
        return { managementToken };
      }
      if (action === 'rotate') {
        const nextReadToken = token();
        await tx.all('UPDATE studio_publication SET read_digest = ? WHERE id = ?', digest(nextReadToken), current.id);
        return { readToken: nextReadToken };
      }
      await removeRow(tx, current);
      return { revoked: true };
    });
  }

  async function finish(row, lease, db, vault) {
    const input = await payload(row, 'config', vault);
    const result = await compilePublished(input, options, compileRequest);
    if (result.errors.length || !result.text) throw Error('配置生成失败');
    const text = result.extension === 'json' ? JSON.stringify(result.config, null, 2) + '\n' : result.text;
    if (Buffer.byteLength(text) > options.maxArtifactBytes) throw Error('配置产物超过大小限制');
    const value = { text, extension: result.extension, info: result.info };
    const binding = vault.read(row.binding, row.id);
    const artifact = await stage(binding, row.binding, row.id, 'artifact', value, db, vault);
    return db.transaction(async (tx) => {
      const [latest] = await tx.all('SELECT * FROM studio_publication WHERE id = ?', row.id);
      if (!latest || latest.version !== row.version || latest.lease !== lease) return null;
      const bytes = Buffer.byteLength(latest.config + latest.binding) + artifact.bytes;
      await assertCapacity(tx, { change: bytes - Number(latest.bytes) });
      await enqueue(tx, latest.binding, latest.artifact);
      await tx.all('UPDATE studio_publication SET artifact = ?, bytes = ?, built = ?, built_version = version, lease = ?, lease_until = 0 WHERE id = ?',
        artifact.value, bytes, Date.now(), '', row.id);
      if (artifact.staged) await tx.all('DELETE FROM studio_cleanup WHERE id = ?', artifact.value);
      return value;
    });
  }

  async function pull(readToken, ip) {
    const { db, vault } = await open();
    const key = digest(readToken);
    const now = Date.now();
    await chargeGlobal(db, now);
    if (options.publicMode) await db.transaction((tx) => rate(tx, 'ip:' + digest(ip), 60000, options.apiPerIp, now));
    const lookup = async (tx) => (await tx.all('SELECT * FROM studio_publication WHERE read_digest = ?', key))[0];
    const slot = await db.transaction(async (tx) => {
      const row = await lookup(tx);
      if (!row || expired(row, options, now)) throw serviceError(404, '订阅链接不存在或已撤销');
      if (options.publicMode) await rate(tx, 'read:' + row.id, 60000, options.readsPerLink, now);
      if (row.built_version === row.version && now - Number(row.built) < options.refreshMs) return { row };
      if (Number(row.lease_until) > now) return { row, waiting: true };
      if (options.publicMode && !await budget(tx, 'upstream', day, options.refreshPerDay, row.source_count, now)) return { row };
      const lease = token();
      await tx.all('UPDATE studio_publication SET lease = ?, lease_until = ? WHERE id = ?', lease, now + Math.max(45000, options.upstreamTimeout + 33000), row.id);
      return { row, lease };
    });
    const { row, lease } = slot;
    let result;
    if (lease) {
      const job = finish(row, lease, db, vault).catch(() => null).finally(async () => {
        active.delete(lease);
        await db.transaction((tx) => tx.all('UPDATE studio_publication SET lease = ?, lease_until = 0 WHERE id = ? AND lease = ?', '', row.id, lease));
      });
      active.set(lease, job);
      result = await job;
    } else if (slot.waiting) {
      const job = active.get(row.lease);
      if (job) result = await job;
      else {
        const waitUntil = Date.now() + (row.artifact ? 1000 : Math.min(30000, options.upstreamTimeout + 10000));
        while (Date.now() < waitUntil) {
          await new Promise((resolve) => setTimeout(resolve, 125));
          const latest = await lookup(db);
          if (!latest || latest.version !== row.version || latest.lease !== row.lease) break;
        }
      }
    }
    const latest = await lookup(db);
    if (!latest || expired(latest, options, Date.now())) throw serviceError(404, '订阅链接不存在或已撤销');
    if (!result || latest.version !== row.version) {
      try { result = await payload(latest, 'artifact', vault); } catch { result = null; }
    }
    if (!result) throw serviceError(503, '订阅暂不可用，请稍后重试');
    if (!latest.last_used || now - Number(latest.last_used) >= Math.min(3600000, options.unusedMs / 4)) {
      await db.all('UPDATE studio_publication SET last_used = ? WHERE id = ? AND last_used < ?', now, latest.id, now);
    }
    return result;
  }

  async function preview(data, ip, sourceOnly = false) {
    await chargeApi(ip);
    await verifyChallenge(data.challenge);
    const input = validate(sourceOnly ? { ...data, config: { groups: [], rules: [] } } : data);
    if (options.publicMode) {
      const { db } = await open();
      if (!await db.transaction((tx) => budget(tx, 'upstream', day, options.refreshPerDay, input.sources.length, Date.now()))) {
        throw serviceError(429, '今日刷新次数已达上限');
      }
    }
    if (sourceOnly) {
      const entries = [];
      const signal = AbortSignal.timeout(options.upstreamTimeout);
      for (let i = 0; i < input.sources.length; i += options.concurrency) {
        entries.push(...await Promise.all(input.sources.slice(i, i + options.concurrency).map(async (source) => {
          try {
            const { nodes, info, warnings = [] } = await refreshSource(input.client, source, { ...options, signal }, isRemoteSource(input.client, source));
            return { id: source.id, nodes, info, warnings };
          } catch (error) { return { id: source.id, error: error.message }; }
        })));
      }
      return { entries };
    }
    return compilePublished(input, options, compileRequest);
  }

  async function cleanup() {
    const { db, vault } = await open();
    const now = Date.now();
    const jobs = await db.transaction(async (tx) => {
      await tx.all('DELETE FROM studio_quota WHERE expires <= ?', now);
      const rows = await tx.all('SELECT * FROM studio_publication WHERE (last_used = 0 AND created <= ?) OR (last_used > 0 AND last_used <= ?) LIMIT 50',
        now - options.unbuiltMs, now - options.unusedMs);
      for (const row of rows) await removeRow(tx, row);
      const jobs = await tx.all('SELECT * FROM studio_cleanup WHERE due <= ? LIMIT 12', now);
      for (const job of jobs) await tx.all('UPDATE studio_cleanup SET due = ? WHERE id = ?', now + 3600000, job.id);
      return jobs;
    });
    let failed = 0;
    for (const job of jobs) {
      try {
        const id = job.object_key.split('/')[1];
        await objects.remove(vault.read(job.binding, id), job.object_key);
        await db.all('DELETE FROM studio_cleanup WHERE id = ?', job.id);
      } catch {
        failed++;
        const attempts = job.attempts + 1;
        await db.all('UPDATE studio_cleanup SET due = ?, attempts = ? WHERE id = ?',
          now + Math.min(day * 7, 3600000 * 2 ** Math.min(attempts, 8)), attempts, job.id);
      }
    }
    return { processed: jobs.length, failed };
  }

  return { publish, manage, pull, preview, cleanup, chargeApi, close: async () => {
    if (resources) await (await resources).db.close();
  } };
}
