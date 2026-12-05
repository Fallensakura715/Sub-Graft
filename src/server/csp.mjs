export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

export function buildCsp(challengeOrigin = '') {
  const origin = String(challengeOrigin || '').trim();
  const challengeSources = origin ? ' ' + origin : '';
  const frameSources = origin || "'none'";
  return `default-src 'self'; script-src 'self'${challengeSources}; frame-src ${frameSources}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`;
}