export function protectionRequested(env) {
  return env.SUBGRAFT_PROTECTION === '1' || env.SUBGRAFT_RATE_LIMIT === '1' || env.SUBGRAFT_TURNSTILE === '1' ||
    (env.SUBGRAFT_TURNSTILE !== '0' && Boolean(env.TURNSTILE_SITE_KEY || env.TURNSTILE_SECRET_KEY));
}
