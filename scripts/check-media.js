import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.argv[2] || 'public';
const assets = new Set();
for (const file of ['index.html', 'assets/app.js', 'assets/styles.css']) {
  const source = await readFile(join(root, file), 'utf8');
  for (const match of source.matchAll(/assets\/[\w/-]+\.(?:mp4|webm|jpe?g|webp|png)\b/gi)) assets.add(match[0]);
}
if (!assets.size) {
  console.log('当前发布包使用流程图形展示，没有需要随包检查的本地媒体文件');
  process.exit(0);
}
let missing = 0;
for (const file of assets) {
  const info = await stat(join(root, file)).catch(() => null);
  if (!info?.isFile() || !info.size) {
    console.error('缺失或为空', file);
    missing++;
  }
}
console.log('本地媒体非空文件', assets.size - missing, '/', assets.size, '· 播放和授权需另行验证');
if (missing) process.exitCode = 1;
