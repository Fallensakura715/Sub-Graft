export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{32})$/);
    const origin = new URL(env.STUDIO_VERCEL_ORIGIN);
    if (match && request.method === 'GET') {
      const headers = new Headers({
        'X-Studio-Read': match[1],
        'X-Studio-Proxy': env.STUDIO_PULL_PROXY_SECRET,
        'X-Studio-Client-IP': request.headers.get('CF-Connecting-IP') || 'unknown',
      });
      return fetch(new URL('/api/pull', origin), { headers, redirect: 'error', cache: 'no-store' });
    }
    if (url.pathname.startsWith('/s/')) return new Response('订阅链接不存在或已撤销', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const headers = new Headers(request.headers);
    for (const name of ['host', 'x-studio-read', 'x-studio-proxy', 'x-studio-client-ip']) headers.delete(name);
    headers.set('X-Studio-Proxy', env.STUDIO_PULL_PROXY_SECRET);
    headers.set('X-Studio-Client-IP', request.headers.get('CF-Connecting-IP') || 'unknown');
    return fetch(new Request(new URL(url.pathname + url.search, origin), { method: request.method,
      headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body, redirect: 'manual' }));

  },
};
