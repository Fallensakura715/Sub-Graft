import { lookup } from 'node:dns/promises';
import { request as http } from 'node:http';
import { request as https } from 'node:https';
import ipaddr from 'ipaddr.js';

export function upstreamUrl(value, { publicMode = true, allowHosts = [] } = {}) {
  let url;
  try { url = new URL(value); } catch { throw Error('上游地址无效'); }
  if (!(url.protocol === 'https:' || (!publicMode && url.protocol === 'http:')) ||
      url.username || url.password || url.hash || (publicMode && url.port)) {
    throw Error('上游地址需要使用允许的 HTTP(S) 协议和端口');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const trusted = !publicMode && allowHosts.includes(hostname);
  if (!trusted && (hostname === 'localhost' || (ipaddr.isValid(hostname) && ipaddr.process(hostname).range() !== 'unicast'))) {
    throw Error('上游地址指向受限网络');
  }
  return { url, hostname, trusted };
}

export async function publicAddress(hostname, trusted = false, signal) {
  signal?.throwIfAborted();
  const addresses = ipaddr.isValid(hostname)
    ? [{ address: hostname, family: ipaddr.parse(hostname).kind() === 'ipv4' ? 4 : 6 }]
    : await lookup(hostname, { all: true, verbatim: true });
  signal?.throwIfAborted();
  if (!addresses.length || (!trusted && addresses.some(({ address }) => ipaddr.process(address).range() !== 'unicast'))) {
    throw Error('上游地址指向受限网络');
  }
  return addresses[0];
}

export async function upstreamRequest(value, options = {}) {
  const { policy, method = 'GET', headers = {}, body, redirectLimit = 2, maxBytes = 1024 * 1024 } = options;
  const signal = options.signal || AbortSignal.timeout(8000);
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
    if (!redirectLimit || body || headers.Authorization || headers.authorization) throw Error('上游重定向不受支持');
    return upstreamRequest(new URL(responseHeaders.location, url), { ...options, signal, redirectLimit: redirectLimit - 1 });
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
