import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { PROXY_UTILS_SHA256 } from '../server/proxy-utils-meta.mjs';

function parseSqlStatements(sql) {
  return sql
    .split(';')
    .map((part) => part
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .trim())
    .filter(Boolean);
}

const source = await readFile(new URL('../server/vendor/proxy-utils.esm.mjs', import.meta.url));
if (createHash('sha256').update(source).digest('hex') !== PROXY_UTILS_SHA256) throw Error('节点转换模块校验失败');
const prelude = `const process = undefined;
const Promise = class extends globalThis.Promise {};
const console = {log(){},info(){},warn(){},error(){},debug(){}};
function disabledEval() { throw Error('Workers 节点转换模块禁止动态执行'); }
`;
// The verified release probes its host with eval. Workers only need its parsers and producers.
const exportRe = /export\{(\w+)\s+as\s+parse,(\w+)\s+as\s+produce\};/;
const sanitized = source.toString('utf8')
  .replaceAll(`eval('typeof process !== "undefined"')`, 'false')
  .replaceAll(`eval('typeof require !== "undefined"')`, 'false')
  .replace(/\beval\(/g, 'disabledEval(');
const exportMatches = sanitized.match(new RegExp(exportRe.source, 'g'));
if (exportMatches?.length !== 1) throw Error('节点转换模块缺少预期的 parse/produce 导出声明');
const embedded = sanitized.replace(exportRe, 'return { parse: $1, produce: $2 };');
const output = new URL('../../.runtime/worker/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('proxy-utils.mjs', output), `export function initializeUtilities() {\n${prelude}${embedded}\n}\n`);

const [mainSchema, d1ObjectsSchema] = await Promise.all([
  readFile(new URL('../server/storage/schema.sql', import.meta.url), 'utf8'),
  readFile(new URL('../../deploy/d1-objects.sql', import.meta.url), 'utf8'),
]);
const mainStatements = parseSqlStatements(mainSchema);
const d1Statements = [
  ...mainStatements,
  ...parseSqlStatements(d1ObjectsSchema),
];
await writeFile(
  new URL('d1-schema.mjs', output),
  `export const MAIN_SCHEMA_STATEMENTS = ${JSON.stringify(mainStatements, null, 2)};\n` +
  `export const D1_SCHEMA_STATEMENTS = ${JSON.stringify(d1Statements, null, 2)};\n`,
);

const protection = new URL('../../deploy/private-protection/index.mjs', import.meta.url);
const hasProtection = await access(protection).then(() => true, (error) => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
await writeFile(new URL('protection.mjs', output), hasProtection
  ? "export { createProtection, challengeOrigin } from '../../deploy/private-protection/index.mjs';\n"
  : 'export const createProtection = undefined;\nexport const challengeOrigin = undefined;\n');
