import { createHandler } from '../src/server/server.mjs';

const handler = createHandler();

export default function studio(req, res) {
  const incoming = new URL(req.url, 'http://localhost');
  const route = incoming.searchParams.get('__studio_path');
  if (req.method !== 'GET' || route || incoming.pathname === '/api/studio') {
    if (route && /^[a-z][a-z0-9/-]*$/.test(route)) {
      incoming.searchParams.delete('__studio_path');
      req.url = '/api/' + route + incoming.search;
    }
  }
  return handler(req, res);
}
