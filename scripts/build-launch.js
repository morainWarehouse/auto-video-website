import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

// 每次使用新目录，防止旧版素材、配置或线索混入首发包。
await mkdir('dist', { recursive: true });
const out = join('dist', 'launch-' + Date.now());
await mkdir(out);
await mkdir(join(out, 'public/assets'), { recursive: true });
await mkdir(join(out, 'scripts'));
const files = [
  'package.json', 'server.js', 'kodo.js', 'review.js', 'sales.js', 'production.js', 'proposal.js', 'scripts/check-media.js',
  'public/admin.html', 'public/media.html', 'public/projects.html',
  ...['admin.css', 'admin.js', 'media-admin.js', 'projects.css', 'projects.js', 'styles.css',
    'cover-hero.jpg', 'cover-work.jpg', 'cover-skill.jpg', 'yanshi-promo-01.mp4'].map(name => 'public/assets/' + name),
];
for (const file of files) await copyFile(file, join(out, file));
for (const file of ['public/index.html', 'public/assets/app.js']) {
  const source = await readFile(file, 'utf8');
  const filtered = source.replace(/<!-- preview:start -->[\s\S]*?<!-- preview:end -->|\/\* preview:start \*\/[\s\S]*?\/\* preview:end \*\//g, '');
  if (filtered === source || /preview:(start|end)|assets\/works\//.test(filtered)) throw Error('请检查预览素材标记 ' + file);
  await writeFile(join(out, file), filtered);
}
execFileSync(process.execPath, ['scripts/check-media.js'], { cwd: out, stdio: 'inherit' });
console.log('首发候选目录', out);
