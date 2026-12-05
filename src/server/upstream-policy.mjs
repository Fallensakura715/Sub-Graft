import { ipFamily, isIpLiteral, isPublicIp } from '../shared/ip-policy.js';

export const isPublic = isPublicIp;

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
  if (!trusted && (
    normalizedHost === 'localhost' ||
    normalizedHost.endsWith('.localhost') ||
    (isIpLiteral(hostname) && !isPublic(hostname))
  )) {
    throw Error('上游地址指向受限网络');
  }
  return { url, hostname, trusted };
}

export async function resolvePublicDnsAddresses(hostname, signal) {
  let addresses;
  if (isIpLiteral(hostname)) {
    addresses = [hostname];
  } else {
    const results = await Promise.all([1, 28].map(async (type) => {
      const url = new URL('https://1.1.1.1/dns-query');
      url.search = new URLSearchParams({ name: hostname, type });
      const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, redirect: 'manual', signal });
      if (!response.ok) throw Error('上游域名解析失败');
      const result = await response.json();
      if (result.TC) throw Error('上游域名解析失败');
      if (result.Status !== 0) return { ok: false, addresses: [] };
      return {
        ok: true,
        addresses: (result.Answer || [])
          .filter((entry) => entry.type === type && typeof entry.data === 'string')
          .map((entry) => entry.data),
      };
    }));
    const succeeded = results.filter((entry) => entry.ok);
    if (!succeeded.length) throw Error('上游域名解析失败');
    addresses = succeeded.flatMap((entry) => entry.addresses);
    if (!addresses.length && results.some((entry) => !entry.ok)) {
      throw Error('上游域名解析失败');
    }
  }
  if (!addresses.length || addresses.some((address) => !isPublic(address))) {
    throw Error('上游地址指向受限网络');
  }
  return addresses.map((address) => ({ address, family: ipFamily(address) }));
}

export async function resolvePublicDns(hostname, signal) {
  const normalized = await resolvePublicDnsAddresses(hostname, signal);
  return { address: normalized[0].address, family: normalized[0].family };
}