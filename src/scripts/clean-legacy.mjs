import { readFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const filename = fileURLToPath(new URL('../../.runtime/published.json', import.meta.url));
try {
  const entries = JSON.parse(await readFile(filename, 'utf8'));
  if (!Array.isArray(entries)) throw Error('旧发布文件格式无法识别');
  if (process.argv.includes('--delete')) {
    await unlink(filename);
    console.log('已删除旧发布文件，记录数 ' + entries.length);
  } else {
    console.log('旧发布记录数 ' + entries.length + '。核对后加 --delete 删除。');
  }
} catch (error) {
  if (error.code === 'ENOENT') console.log('没有旧发布文件');
  else {
    console.error('无法读取或删除旧发布文件');
    process.exitCode = 1;
  }
}
