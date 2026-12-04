import dns from 'node:dns/promises';
import { request as http } from 'node:http';
import { request as https } from 'node:https';
import ipaddr from 'ipaddr.js';

const fakeIpRange = ipaddr.parseCIDR('198.18.0.0/15');
const restrictedIpv6Ranges = [
  ipaddr.parseCIDR('64:ff9b:1::/48'),
  ipaddr.parseCIDR('::/96'),
];
const isPublic = (address) => {
  if (!ipaddr.isValid(address)) return false;
  const parsed = ipaddr.parse(address);
  if (parsed.kind() === 'ipv6' && restrictedIpv6Ranges.some((range) => parsed.match(range))) {
    return false;
  }
  return ipaddr.process(address).range() === 'unicast';
};

export function upstreamUrl(value, { publicMode = true, allowHosts = [], ignoreFragment = false } = {}) {
  let url;
  try { url = new URL(value); } catch { throw Error('上游地址无效'); }
  if (url.protocol !== 'https:' && (publicMode || url.protocol !== 'http:')) {
    throw Error(publicMode ? '公共后端的上游地址须使用 HTTPS' : '上游地址须使用 HTTP 或 HTTPS');
  }
  if (publicMode && url.port) throw Error('公共后端的上游地址须使用默认 HTTPS 端口 443');
  if (url.username || url.password) throw Error('上游地址不能在域名前包含用户名或密码');
  if (ignoreFragment) url.hash = '';
  else if (url.hash) throw Error('上游地址不能包含 # 片段');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const normalizedHost = hostname.toLowerCase().replace(/\.+$/, '');
  const trusted = !publicMode && (allowHosts.includes(hostname) || allowHosts.includes(normalizedHost));
  if (!trusted && (normalizedHost === 'localhost' || normalizedHost.endsWith('.localhost') || (ipaddr.isValid(hostname) && !isPublic(hostname)))) {
    throw Error('上游地址指向受限网络');
  }
  return { url, hostname, trusted };
}

export async function publicAddress(hostname, trusted = false, signal) {
  signal?.throwIfAborted();
  const literal = ipaddr.isValid(hostname);
  const addresses = literal
    ? [{ address: hostname, family: ipaddr.parse(hostname).kind() === 'ipv4' ? 4 : 6 }]
    : await dns.lookup(hostname, { all: true, verbatim: true });
  signal?.throwIfAborted();
  if (!trusted && !literal && addresses.length && addresses.every(({ address }) => {
    const ip = ipaddr.process(address);
    return ip.kind() === 'ipv4' && ip.match(fakeIpRange);
  })) {
    return resolvePublicDns(hostname, signal);
  }
  if (!addresses.length || (!trusted && addresses.some(({ address }) => !isPublic(address)))) {
    throw Error('上游地址指向受限网络');
  }
  return addresses[0];
}

export async function resolvePublicDns(hostname, signal) {
  let addresses = [hostname];
  if (!ipaddr.isValid(hostname)) {
    const responses = await Promise.all([1, 28].map(async (type) => {
      const url = new URL('https://1.1.1.1/dns-query');
      url.search = new URLSearchParams({ name: hostname, type });
      const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, redirect: 'manual', signal });
      if (!response.ok) throw Error('上游域名解析失败');
      const result = await response.json();
      if (result.Status !== 0 || result.TC) throw Error('上游域名解析失败');
      return (result.Answer || []).filter((entry) => entry.type === type).map((entry) => entry.data);
    }));
    addresses = responses.flat();
  }
  if (!addresses.length || addresses.some((address) => !isPublic(address))) throw Error('上游地址指向受限网络');
  return { address: addresses[0], family: ipaddr.parse(addresses[0]).kind() === 'ipv4' ? 4 : 6 };
}

export async function upstreamRequest(value, options = {}) {
  const { policy, method = 'GET', headers = {}, body, redirectLimit = 2, maxBytes = 1024 * 1024 } = options;
  const signal = options.signal || AbortSignal.timeout(15000);
  const { url, hostname, trusted } = upstreamUrl(value, policy);
  const address = await publicAddress(hostname, trusted, signal);
  const protocolRequest = url.protocol === 'https:' ? https : http;
  const response = await new Promise((resolve, reject) => {
    const req = protocolRequest(url, {
      method, headers, signal, agent: false,
      lookup(_hostname, settings, done) {
        if (settings.all) done(null, [address]);
        else done(null, address.address, address.family);
      },
    }, resolve);
    req.on('error', reject);
    req.end(body);
  });
  const { statusCode: status, headers: responseHeaders } = response;
  if ([301, 302, 303, 307, 308].includes(status) && responseHeaders.location) {
    response.destroy();
    const hasAuth = Object.keys(headers).some((key) => key.toLowerCase() === 'authorization');
    if (!redirectLimit || body || hasAuth) throw Error('上游重定向不受支持');
    let nextUrl;
    try {
      nextUrl = new URL(responseHeaders.location, url);
    } catch {
      throw Error('上游重定向地址无效');
    }
    return upstreamRequest(nextUrl, { ...options, signal, redirectLimit: redirectLimit - 1 });
  }
  const chunks = [];
  let size = 0;
  if (method !== 'HEAD' && Number(responseHeaders['content-length']) > maxBytes) {
    response.destroy();
    throw Error('上游响应超过大小限制');
  }
  for await (const chunk of response) {
    size += chunk.length;
    if (size > maxBytes) {
      response.destroy();
      throw Error('上游响应超过大小限制');
    }
    chunks.push(chunk);
  }
  return { status, headers: responseHeaders, text: Buffer.concat(chunks).toString('utf8') };
}
