import { createHandler } from '../src/server/server.mjs';

const handler = createHandler();

export default function studio(req, res) {
  const incoming = new URL(req.url, 'http://localhost');
  const route = incoming.searchParams.get('__studio_path');
  const read = incoming.searchParams.get('__studio_read');
  if (incoming.pathname === '/api/studio' && route && /^[a-z][a-z0-9/-]*$/.test(route)) {
    incoming.searchParams.delete('__studio_path');
    req.url = '/api/' + route + incoming.search;
  } else if (incoming.pathname === '/api/studio' && read !== null) {
    req.url = '/s/' + (/^[A-Za-z0-9_-]{32}$/.test(read) ? read : 'invalid');
  }
  return handler(req, res);
}
