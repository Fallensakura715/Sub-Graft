import { handleWorkerApiRequest, handleWorkerScheduled } from './src/server/worker-core.mjs';
import { initializeUtilities } from './.runtime/worker/proxy-utils.mjs';
import { createProtection } from './.runtime/worker/protection.mjs';
import { D1_SCHEMA_STATEMENTS, MAIN_SCHEMA_STATEMENTS } from './.runtime/worker/d1-schema.mjs';

const runtime = {
  initializeUtilities,
  createProtection,
  schemaStatements: D1_SCHEMA_STATEMENTS,
  mainSchemaStatements: MAIN_SCHEMA_STATEMENTS,
  allowPostgresStorage: false,
};

export default {
  fetch(request, env) {
    return handleWorkerApiRequest(request, env, runtime);
  },
  scheduled(_event, env) {
    return handleWorkerScheduled(env, runtime);
  },
};
