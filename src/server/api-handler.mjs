import { access } from 'node:fs/promises';
import { createHandler as createRequestHandler } from './handler.mjs';
import { publicationOptions } from './publications.mjs';
import { openDatabase } from './storage/database.mjs';
import { createPostgresObjectRequest } from './storage/postgres-objects.mjs';

const protectionUrl = new URL('../../deploy/private-protection/index.mjs', import.meta.url);
const hasProtection = await access(protectionUrl).then(() => true, (error) => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
const protectionModule = hasProtection ? await import(protectionUrl.href) : {};

export const createProtection = protectionModule.createProtection;
export const challengeOrigin = protectionModule.challengeOrigin;

export function createApiHandler(options = publicationOptions(process.env, { createProtection })) {
  const resolved = {
    clientIp: process.env.VERCEL === '1'
      ? (req) => String(req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim()
      : undefined,
    ...options,
    openDatabase: options.openDatabase || openDatabase,
  };
  if (resolved.allowPostgresStorage !== false && !resolved.postgresRequest) {
    resolved.postgresRequest = createPostgresObjectRequest(resolved);
  }
  return createRequestHandler(resolved);
}
