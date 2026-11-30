import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { SUBSCRIPTION_ALL_ID, SUBSCRIPTION_MANUAL_ID } from '../shared/model.js';
import { parseNodes } from './compiler.mjs';
import { clashToXray } from './xray.mjs';
import { upstreamRequest, upstreamUrl } from './upstream.mjs';

const targets = { mihomo: 'ClashMeta', singbox: 'sing-box', loon: 'Loon', quantumultx: 'QX', shadowrocket: 'Surge' };
const statKeys = ['upload', 'download', 'total', 'expire'];
const artifact = new URL('./vendor/proxy-utils.esm.mjs', import.meta.url);
const digest = '02bf720da79b1840fa5fcef2ad7d2ef5ebaeb9e9712f7f5ccfb6d6c0e85e1a69';
let utilityPromise;

async function loadUtilities() {
  const code = await readFile(artifact);
  if (createHash('sha256').update(code).digest('hex') !== digest) throw Error('节点转换模块校验失败');
  // Disable the upstream host runtime and its input logging in this embedded instance.
  const prelude = 'const process = undefined; const Promise = class extends globalThis.Promise {}; const console = {log(){},info(){},warn(){},error(){},debug(){}};\n';
  return import('data:text/javascript;base64,' + Buffer.from(prelude + code.toString('utf8')).toString('base64'));
}

export function parseUserinfo(value) {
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

export function normalizeSources(sources, options) {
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
    const { url } = upstreamUrl(source?.url, options.policy);
    return { id, name, url: url.href.replaceAll(',', '%2C'), ...(source.remote === true ? { remote: true } : {}) };
  });
}

export async function parseUpstream(text, client) {
  const target = targets[client];
  if (!target && client !== 'xray') throw Error('未知客户端');
  try {
    if (!/^[a-z][\w+.-]*:\/\//im.test(text)) return parseNodes(text, client);
    throw Error();
  } catch {
    try {
      const { parse, produce } = await (utilityPromise ??= loadUtilities());
      const parsed = parse(text);
      if (!parsed.length) throw Error();
      if (parsed.length > 4000) throw Error();
      const produceTarget = client === 'xray' ? 'ClashMeta' : target;
      const nodes = parseNodes(produce(parsed, produceTarget), client === 'xray' ? 'mihomo' : client);
      if (nodes.length !== parsed.length) throw Error();
      return client === 'xray' ? clashToXray(nodes) : nodes;
    } catch (error) {
      const types = error?.message?.match(/未适配的 Xray 参数 ([\w.-]+)/)?.[1];
      throw Error(types ? 'Xray 暂不支持参数或协议 ' + types : '无法解析订阅节点，或来源含目标客户端不支持的协议');
    }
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

export function mergeNodes(client, entries, reserved = []) {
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

export function isRemoteSource(client, source, config = {}) {
  if (client === 'loon' || client === 'quantumultx') return true;
  return client === 'shadowrocket' && source.remote && !(config.groups || []).some((group) =>
    (group.filter || group.excludeFilter) && group.includeSubscriptions?.some((id) => id === source.id || id === SUBSCRIPTION_ALL_ID));
}

export async function refreshSource(client, source, options, direct) {
  const request = options.request || upstreamRequest;
  const params = {
    method: direct ? 'HEAD' : 'GET', maxBytes: options.upstreamBytes, signal: options.signal,
    policy: options.policy, headers: { 'Accept-Encoding': 'identity', 'User-Agent': 'Subscription-Studio/1' },
  };
  let response;
  try {
    response = await request(source.url, params);
    if (response.status < 200 || response.status >= 300) throw Error();
  } catch {
    if (direct) return { ...source, nodes: [], info: null };
    throw Error('订阅「' + source.name + '」拉取失败');
  }
  const info = parseUserinfo(response.headers['subscription-userinfo']);
  try {
    const nodes = direct ? [] : await parseUpstream(response.text, client);
    return { ...source, nodes, info, warnings: [] };
  } catch (error) {
    throw Error('订阅「' + source.name + '」' + error.message);
  }
}

export async function compilePublished(data, options, compileRequest) {
  const signal = AbortSignal.timeout(options.upstreamTimeout);
  const remote = data.sources.filter((source) => isRemoteSource(data.client, source, data.config));
  const fetched = [];
  for (let i = 0; i < data.sources.length; i += options.concurrency) {
    fetched.push(...await Promise.all(data.sources.slice(i, i + options.concurrency).map((source) =>
      refreshSource(data.client, source, { ...options, signal }, remote.includes(source)))));
  }
  const manual = (data.config.nodes || []).filter((node) => {
    const ids = node?._subIds || (node?._subId ? [node._subId] : []);
    return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.every((id) => !data.sources.some((source) => source.id === id));
  });
  const config = {
    ...data.config,
    nodes: mergeNodes(data.client, [{ id: SUBSCRIPTION_MANUAL_ID, name: '手工节点', nodes: manual }, ...fetched],
      ['DIRECT', 'REJECT', ...(data.config.groups || []).map(({ name }) => name)]),
  };
  const result = await compileRequest({ ...data, config, mode: 'full', sources: remote });
  return { ...result, info: data.sources.length === 1 ? fetched[0]?.info : null };
}
