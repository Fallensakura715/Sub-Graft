import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CLIENTS, SUBSCRIPTION_MANUAL_ID, usesRemoteSubscriptions, withoutRemoteNodes } from '../shared/model.js';
import { mergeNodes, parseNodes } from '../shared/compiler.js';
import { clashToXray } from '../shared/xray.js';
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

export async function compileStatic(data, compileRequest) {
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  const manual = withoutRemoteNodes(data.config.nodes || [], data.sources || []);
  const config = {
    ...data.config,
    nodes: mergeNodes(
      data.client,
      [{ id: SUBSCRIPTION_MANUAL_ID, name: '手工节点', nodes: manual }],
      ['DIRECT', 'REJECT', ...(data.config.groups || []).map(({ name }) => name)],
    ),
  };
  return compileRequest({ ...data, config, mode: 'full', sources: data.sources || [] });
}

export async function compilePublished(data, options, compileRequest, getSnapshot) {
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  if (usesRemoteSubscriptions(data.client, data.config)) {
    const result = await compileStatic(data, compileRequest);
    return { ...result, info: null, sourceStats: [], sourceVersions: new Map(), isStatic: true };
  }
  const fetched = await mapSources(data.sources, options.concurrency, async (source) => {
    try {
      const snapshot = await getSnapshot(source);
      const converted = await parseUpstream(snapshot.text, data.client, options.loadUtilities);
      return { ...source, ...converted, info: snapshot.info, updatedAt: snapshot.updatedAt, version: snapshot.version };
    } catch (error) {
      if (error.status) throw error;
      throw Error('订阅「' + source.name + '」' + error.message);
    }
  });
  const manual = withoutRemoteNodes(data.config.nodes || [], data.sources);
  const config = {
    ...data.config,
    nodeWarnings: [
      ...(data.config.nodeWarnings || []),
      ...fetched.flatMap(({ name, warnings }) => warnings.map((warning) => name + '：' + warning)),
    ],
    nodes: mergeNodes(data.client, [{ id: SUBSCRIPTION_MANUAL_ID, name: '手工节点', nodes: manual }, ...fetched],
      ['DIRECT', 'REJECT', ...(data.config.groups || []).map(({ name }) => name)]),
  };
  const result = await compileRequest({ ...data, config, mode: 'full', sources: [] });
  const sourceStats = fetched.filter(({ updatedAt }) => updatedAt)
    .map(({ id, info, nodes, updatedAt }) => ({ id, info, updatedAt, nodeCount: nodes.length }));
  const sourceVersions = new Map(fetched.map(({ url, version }) => [url, version]));
  return { ...result, info: data.sources.length === 1 ? fetched[0]?.info : null, sourceStats, sourceVersions, isStatic: false };
}
