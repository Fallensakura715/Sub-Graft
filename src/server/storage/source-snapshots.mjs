import { randomBytes } from 'node:crypto';
import { fetchSource } from '../subscriptions.mjs';

const partSize = 256 * 1024;
const publicForceCooldownMs = 15000;

export function createSourceSnapshots(options, charge, checkCapacity) {
  const active = new Map();
  const freshFor = Math.max(0, Number(options.refreshMs) || 0);
  const retention = Math.max(86400000, freshFor * 2);

  async function read(tx, row, vault) {
    if (!row?.version) return null;
    const parts = await tx.all('SELECT payload FROM subgraft_source_snapshot_part WHERE id = ? ORDER BY part', row.id);
    if (!parts.length) return null;
    const sealed = parts.map(({ payload }) => payload).join('');
    return { ...vault.read(sealed, 'source:' + row.id), key: row.id, version: row.version };
  }

  async function readJoined(db, key, vault) {
    const rows = await db.all(
      `SELECT s.id, s.version, s.updated, s.lease, s.lease_until, p.payload
       FROM subgraft_source_snapshot AS s
       LEFT JOIN subgraft_source_snapshot_part AS p ON p.id = s.id
       WHERE s.id = ?
       ORDER BY p.part`,
      key,
    );
    if (!rows.length) return null;
    const row = rows[0];
    if (!row.version) return { row, snapshot: null };
    const parts = rows.filter((item) => item.payload !== null && item.payload !== undefined);
    if (!parts.length) return { row, snapshot: null };
    const sealed = parts.map(({ payload }) => payload).join('');
    return { row, snapshot: { ...vault.read(sealed, 'source:' + row.id), key: row.id, version: row.version } };
  }

  async function get(source, { db, vault, force = false, cachedOnly = false, minAge = 0 }) {
    const key = vault.sourceKey(source.url);
    const now = Date.now();
    const lookup = async (tx) => (await tx.all('SELECT * FROM subgraft_source_snapshot WHERE id = ?', key))[0];
    const effectiveFreshFor = Math.max(freshFor, minAge);
    const forceCooldown = options.publicMode ? Math.min(freshFor || publicForceCooldownMs, publicForceCooldownMs) : 0;
    const isFresh = (row) => {
      if (!row?.version) return false;
      const age = now - Number(row.updated);
      if (!force && age < effectiveFreshFor) return true;
      if (force && forceCooldown > 0 && age < forceCooldown) return true;
      return false;
    };

    const fast = await readJoined(db, key, vault);
    if (cachedOnly) return fast?.snapshot ?? null;
    if (fast?.snapshot && Number(fast.row.lease_until) <= now && isFresh(fast.row)) {
      return fast.snapshot;
    }

    const slot = await db.transaction(async (tx) => {
      const row = await lookup(tx);
      if (Number(row?.lease_until) > now) return { pending: row.lease, version: row.version };
      if (isFresh(row)) {
        const snapshot = await read(tx, row, vault);
        if (snapshot) return { snapshot };
      }
      await charge?.(tx, now);
      const lease = randomBytes(24).toString('base64url');
      await tx.all(`INSERT INTO subgraft_source_snapshot (id, version, updated, lease, lease_until, bytes)
        VALUES (?, '', ?, ?, ?, 0) ON CONFLICT (id) DO UPDATE SET lease = excluded.lease, lease_until = excluded.lease_until`,
        key, now, lease, now + Math.max(15000, options.upstreamTimeout + 10000));
      return { lease };
    });
    if (Object.hasOwn(slot, 'snapshot')) return slot.snapshot;
    if (slot.pending) {
      const job = active.get(slot.pending);
      if (job) return job;
      const deadline = Date.now() + options.upstreamTimeout + 10000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, options.leasePollInterval || 125));
        const [row] = await db.all('SELECT version, lease FROM subgraft_source_snapshot WHERE id = ?', key);
        if (row?.lease === slot.pending) continue;
        if (row && row.version !== slot.version) {
          const completed = (await readJoined(db, key, vault))?.snapshot;
          if (completed) return completed;
        }
        break;
      }
      throw Error('上游订阅刷新失败，请稍后重试');
    }

    const { lease } = slot;
    const job = (async () => {
      const value = await fetchSource(source.url, options);
      const sealed = vault.seal(value, 'source:' + key);
      await db.transaction(async (tx) => {
        const row = await lookup(tx);
        if (row?.lease !== lease) throw Error('上游订阅刷新已变化，请重试');
        await checkCapacity(tx, { change: sealed.length - Number(row.bytes) });
        await tx.all('DELETE FROM subgraft_source_snapshot_part WHERE id = ?', key);
        for (let offset = 0; offset < sealed.length; offset += partSize) {
          await tx.all('INSERT INTO subgraft_source_snapshot_part (id, part, payload) VALUES (?, ?, ?)',
            key, offset / partSize, sealed.slice(offset, offset + partSize));
        }
        await tx.all('UPDATE subgraft_source_snapshot SET version = ?, updated = ?, bytes = ?, lease = ?, lease_until = 0 WHERE id = ?',
          lease, Date.parse(value.updatedAt), sealed.length, '', key);
      });
      return { ...value, key, version: lease };
    })().catch(async (error) => {
      await db.all('UPDATE subgraft_source_snapshot SET lease = ?, lease_until = 0 WHERE id = ? AND lease = ?', '', key, lease)
        .catch(() => {});
      throw error;
    }).finally(() => {
      active.delete(lease);
    });
    active.set(lease, job);
    return job;
  }

  async function cleanup(tx, now) {
    await tx.all(`DELETE FROM subgraft_source_snapshot WHERE id IN (
      SELECT id FROM subgraft_source_snapshot WHERE updated <= ? AND lease_until <= ? LIMIT 50)`, now - retention, now);
  }

  return { get, cleanup };
}
