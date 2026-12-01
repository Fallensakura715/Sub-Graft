import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CLIENTS, SUBSCRIPTION_MANUAL_ID } from '../shared/model.js';
import { parseNodes } from './compiler.mjs';
import { clashToXray } from './xray.mjs';
import { upstreamRequest, upstreamUrl } from './upstream.mjs';

const targets = { mihomo: 'ClashMeta', singbox: 'sing-box', loon: 'Loon', quantumultx: 'QX', shadowrocket: 'Surge' };
const statKeys = ['upload', 'download', 'total', 'expire'];
const digest = '02bf720da79b1840fa5fcef2ad7d2ef5ebaeb9e9712f7f5ccfb6d6c0e85e1a69';
let utilityPromise;

async function loadUtilities() {
  const code = await readFile(new URL('./vendor/proxy-utils.esm.mjs', import.meta.url));
  if (createHash('sha256').update(code).digest('hex') !== digest) throw Error('节点转换模块校验失败');
  // Disable the upstream host runtime and its input logging in this embedded instance.
  const prelude = 'const process = undefined; const Promise = class extends globalThis.Promise {}; const console = {log(){},info(){},warn(){},error(){},debug(){}};\n';
  return import('data:text/javascript;base64,' + Buffer.from(prelude + code.toString('utf8')).toString('base64'));
}

function parseUserinfo(value) {
  const result = {};
  for (const field of String(value || '').split(';')) {
    const part = field.trim().match(/^([a-z]+)\s*=\s*(\d{1,16})$/i);
    if (!part || !statKeys.includes(part[1].toLowerCase()) || !Number.isSafeInteger(Number(part[2]))) continue;
    const key = part[1].toLowerCase();
    if (Object.hasOwn(result, key)) return null;
    result[key] = Number(part[2]);
  }
  return Object.keys(result).length ? result : null;
}

export function userinfoHeader(info) {
  return info && statKeys.filter((key) => Object.hasOwn(info, key)).map((key) => key + '=' + info[key]).join('; ');
}

export function normalizeSources(sources, options, { allowInvalidUrls = false, keepNodes = false } = {}) {
  if (!Array.isArray(sources) || sources.length > options.maxSources) throw Error('订阅来源超过配置上限');
  const names = new Set();
  const ids = new Set();
  return sources.map((source) => {
    const id = String(source?.id || '').trim();
    const name = String(source?.name || id).trim().normalize('NFC');
    if (!id || id.length > 100 || id === SUBSCRIPTION_MANUAL_ID || !name || name.length > 100 ||
        /[\r\n]/.test(name) || ids.has(id) || names.has(name.toLowerCase())) throw Error('订阅名称和来源标识必须唯一');
    ids.add(id);
    names.add(name.toLowerCase());
    try {
      const { url } = upstreamUrl(source?.url, { ...options.policy, ignoreFragment: true });
      const normalized = { id, name, url: url.href.replaceAll(',', '%2C') };
      if (keepNodes && source.info && typeof source.info === 'object') {
        normalized.info = parseUserinfo(userinfoHeader(source.info));
      }
      if (keepNodes && Number.isFinite(Date.parse(source.updatedAt))) {
        normalized.updatedAt = new Date(source.updatedAt).toISOString();
      }
      if (keepNodes && source.nodes !== undefined) {
        if (!Array.isArray(source.nodes) || source.nodes.length > 4000 ||
            source.nodes.some((node) => !node || typeof node !== 'object' || Array.isArray(node))) {
          throw Error('保存的节点格式无效或数量过多');
        }
        normalized.nodes = source.nodes;
      }
      return normalized;
    } catch (error) {
      if (!allowInvalidUrls) throw Error('订阅「' + name + '」：' + error.message);
      return { id, name, error: error.message };
    }
  });
}

function decodeSubscription(text) {
  const encoded = text.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(encoded)) return text;
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || ![bytes.toString('base64').replace(/=+$/, ''), bytes.toString('base64url')]
    .includes(encoded.replace(/=+$/, '')) || (encoded.includes('=') && encoded.length % 4 !== 0)) {
    throw Error('订阅 Base64 编码无效');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
  } catch {
    throw Error('订阅 Base64 内容不是有效的 UTF-8 文本');
  }
}

export async function parseUpstream(text, client, utilities = () => (utilityPromise ??= loadUtilities())) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error('未知客户端');
  const target = Object.hasOwn(targets, client) ? targets[client] : null;
  text = decodeSubscription(text.trim());
  if (!/^[a-z][\w+.-]*:\/\//im.test(text)) {
    try {
      return { nodes: parseNodes(text, client), warnings: [] };
    } catch {}
  }
  try {
    const { parse, produce } = await utilities();
    const parsed = parse(text);
    if (!parsed.length || parsed.length > 4000) throw Error();
    const produceTarget = client === 'xray' ? 'ClashMeta' : target;
    const produced = parseNodes(produce(parsed, produceTarget), client === 'xray' ? 'mihomo' : client);
    let nodes = produced;
    if (client === 'xray') {
      nodes = [];
      let rejected;
      for (const node of produced) {
        try {
          nodes.push(...clashToXray([node]));
        } catch (error) {
          rejected ??= error;
        }
      }
      if (!nodes.length) throw rejected;
    }
    const skipped = parsed.length - nodes.length;
    if (skipped < 0) throw Error();
    const warnings = skipped ? [`已跳过 ${skipped} 个无法转换为 ${CLIENTS[client].name} 格式的节点。`] : [];
    return { nodes, warnings };
  } catch (error) {
    const types = error?.message?.match(/未适配的 Xray 参数 ([\w.-]+)/)?.[1];
    throw Error(types ? 'Xray 暂不支持参数或协议 ' + types : '无法解析订阅节点，或来源含目标客户端不支持的协议');
  }
}

function nodeIdentity(node) {
  const { _subId, _subIds, ...clean } = node;
  return JSON.stringify(clean, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  });
}

function renameNode(node, name, client) {
  const renamed = node.tag === undefined ? { ...node, name } : { ...node, tag: name };
  if (node._native) {
    renamed._native = client === 'quantumultx'
      ? node._native.replace(/((?:^|,)\s*tag\s*=\s*)[^,]+/, (_part, prefix) => prefix + name)
      : node._native.replace(/^[^=]+/, () => name);
  }
  return renamed;
}

function mergeNodes(client, entries, reserved = []) {
  const nodes = new Map();
  const sourceNames = new Map(entries.map(({ id, name }) => [id, name]));
  for (const { id, nodes: values } of entries) {
    for (const value of values || []) {
      const key = nodeIdentity(value);
      const existing = nodes.get(key);
      const ids = new Set([...(existing?._subIds || []), ...(value._subIds || []), id].filter(Boolean));
      nodes.set(key, { ...(existing || value), _subIds: [...ids] });
    }
  }
  const counts = new Map();
  const occupied = new Set(reserved);
  for (const { tag, name } of nodes.values()) {
    const label = tag || name;
    counts.set(label, 1 + (counts.get(label) || 0));
  }
  const used = new Set(occupied);
  for (const [name, count] of counts) if (count === 1 && !occupied.has(name)) used.add(name);
  return [...nodes.values()].map((node) => {
    const name = node.tag || node.name;
    if (counts.get(name) === 1 && !occupied.has(name)) return node;
    const source = sourceNames.get(node._subIds[0]) || '手工节点';
    const base = name + ' ' + source.replace(/[=,\r\n]/g, ' ').trim();
    let label = base;
    for (let suffix = 2; used.has(label); suffix++) label = base + ' ' + suffix;
    used.add(label);
    return renameNode(node, label, client);
  });
}

export async function fetchSource(url, options) {
  const request = options.request || upstreamRequest;
  const params = {
    method: 'GET', maxBytes: options.upstreamBytes, signal: AbortSignal.timeout(options.upstreamTimeout),
    // Some providers only send subscription-userinfo to recognized clients.
    policy: options.policy, headers: { 'Accept-Encoding': 'identity', 'User-Agent': 'clash.meta/v1.19.34' },
  };
  let response;
  try {
    response = await request(url, params);
  } catch {}
  if (!response || response.status < 200 || response.status >= 300) {
    const status = response ? '（上游 HTTP ' + response.status + '）' : '';
    throw Error('拉取失败' + status);
  }
  return {
    text: response.text,
    info: parseUserinfo(response.headers?.['subscription-userinfo']),
    updatedAt: new Date().toISOString(),
  };
}

export async function mapSources(sources, concurrency, process) {
  const results = [];
  for (let i = 0; i < sources.length; i += concurrency) {
    results.push(...await Promise.all(sources.slice(i, i + concurrency).map(process)));
  }
  return results;
}

export async function compilePublished(data, options, compileRequest, getSnapshot) {
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  const direct = CLIENTS[data.client].remoteSubscriptions === true;
  const remote = direct ? data.sources : [];
  const fetched = await mapSources(data.sources, options.concurrency, async (source) => {
    try {
      const snapshot = await getSnapshot(source);
      // Clients with native subscriptions read the URL themselves.
      const converted = direct ? { nodes: [], warnings: [] } : await parseUpstream(snapshot.text, data.client, options.loadUtilities);
      return { ...source, ...converted, info: snapshot.info, updatedAt: snapshot.updatedAt, version: snapshot.version };
    } catch (error) {
      if (!direct) {
        if (error.status) throw error;
        throw Error('订阅「' + source.name + '」' + error.message);
      }
      return { ...source, nodes: [], warnings: [error.message], info: null, version: '' };
    }
  });
  const manual = (data.config.nodes || []).filter((node) => {
    const ids = node?._subIds || (node?._subId ? [node._subId] : []);
    return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.every((id) => !data.sources.some((source) => source.id === id));
  });
  const config = {
    ...data.config,
    nodeWarnings: [
      ...(data.config.nodeWarnings || []),
      ...fetched.flatMap(({ name, warnings }) => warnings.map((warning) => name + '：' + warning)),
    ],
    nodes: mergeNodes(data.client, [{ id: SUBSCRIPTION_MANUAL_ID, name: '手工节点', nodes: manual }, ...fetched],
      ['DIRECT', 'REJECT', ...(data.config.groups || []).map(({ name }) => name)]),
  };
  const result = await compileRequest({ ...data, config, mode: 'full', sources: remote });
  const sourceStats = fetched.filter(({ updatedAt }) => updatedAt)
    .map(({ id, info, nodes, updatedAt }) => ({ id, info, nodeCount: nodes.length, updatedAt }));
  const sourceVersions = new Map(fetched.map(({ url, version }) => [url, version]));
  return { ...result, info: data.sources.length === 1 ? fetched[0]?.info : null, sourceStats, sourceVersions };
}
