import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = await readFile(new URL('../server/vendor/proxy-utils.esm.mjs', import.meta.url));
const hash = '02bf720da79b1840fa5fcef2ad7d2ef5ebaeb9e9712f7f5ccfb6d6c0e85e1a69';
if (createHash('sha256').update(source).digest('hex') !== hash) throw Error('节点转换模块校验失败');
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
const protection = new URL('../../deploy/private-protection/index.mjs', import.meta.url);
const hasProtection = await access(protection).then(() => true, (error) => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
await writeFile(new URL('protection.mjs', output), hasProtection
  ? "export { createProtection, challengeOrigin } from '../../deploy/private-protection/index.mjs';\n"
  : 'export const createProtection = undefined;\nexport const challengeOrigin = undefined;\n');
