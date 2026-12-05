import { createHash, createHmac } from 'node:crypto';

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
}

function encodeCanonicalPath(pathname) {
  if (!pathname || pathname === '/') return '/';
  return pathname
    .split('/')
    .map((segment) => {
      if (!segment) return '';
      let decoded = segment;
      try { decoded = decodeURIComponent(segment); } catch {}
      return encodeRfc3986(decoded);
    })
    .join('/');
}

function encodeCanonicalQuery(search) {
  if (!search) return '';
  const pairs = [];
  for (const raw of search.split('&')) {
    if (!raw) continue;
    const eq = raw.indexOf('=');
    const rawKey = eq === -1 ? raw : raw.slice(0, eq);
    const rawVal = eq === -1 ? '' : raw.slice(eq + 1);
    let key = rawKey;
    let val = rawVal;
    try { key = decodeURIComponent(rawKey.replace(/\+/g, ' ')); } catch {}
    try { val = decodeURIComponent(rawVal.replace(/\+/g, ' ')); } catch {}
    pairs.push([encodeRfc3986(key), encodeRfc3986(val)]);
  }
  pairs.sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  return pairs.map(([k, v]) => k + '=' + v).join('&');
}

export function signS3Request(request, credentials) {
  const method = String(request.method || 'GET').toUpperCase();
  const host = String(request.host || '');
  const rawPath = String(request.path || '/');
  const qIdx = rawPath.indexOf('?');
  const pathname = qIdx === -1 ? rawPath : rawPath.slice(0, qIdx);
  const search = qIdx === -1 ? '' : rawPath.slice(qIdx + 1);
  const region = String(request.region || credentials.region || 'auto');
  const service = String(request.service || 's3');
  const now = request.now instanceof Date ? request.now : new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const body = request.body === undefined || request.body === null ? '' : request.body;
  const payloadHash = sha256Hex(body);

  const outHeaders = {};
  const lowerHeaders = Object.create(null);
  const setHeader = (name, value) => {
    const lower = name.toLowerCase();
    outHeaders[name] = value;
    lowerHeaders[lower] = String(value).trim().replace(/\s+/g, ' ');
  };

  for (const [k, v] of Object.entries(request.headers || {})) {
    if (v === undefined || v === null) continue;
    if (k.toLowerCase() === 'authorization') continue;
    setHeader(k, String(v));
  }
  if (!('host' in lowerHeaders)) setHeader('Host', host);
  setHeader('X-Amz-Content-Sha256', payloadHash);
  setHeader('X-Amz-Date', amzDate);
  if (credentials.sessionToken) {
    setHeader('X-Amz-Security-Token', String(credentials.sessionToken));
  }

  const sortedNames = Object.keys(lowerHeaders).sort();
  const canonicalHeaders = sortedNames.map((k) => k + ':' + lowerHeaders[k] + '\n').join('');
  const signedHeaders = sortedNames.join(';');
  const canonicalRequest = [
    method,
    encodeCanonicalPath(pathname),
    encodeCanonicalQuery(search),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = dateStamp + '/' + region + '/' + service + '/aws4_request';
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac('AWS4' + credentials.secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  outHeaders.Authorization =
    'AWS4-HMAC-SHA256 Credential=' + credentials.accessKeyId + '/' + credentialScope +
    ', SignedHeaders=' + signedHeaders + ', Signature=' + signature;

  return { headers: outHeaders };
}