// 从标准输入读取受保护的配置文件。不要把密码、认证头或响应正文写入诊断信息。
import { readFileSync } from 'node:fs';

let operation = 'config';
try {
  const origin = process.argv[2] ?? 'https://video.morain.xin';
  if (process.argv.length > 3 || (origin !== 'https://video.morain.xin' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))) throw Error();
  const config = readFileSync(0, 'utf8');
  const user = /^ADMIN_USER=([^\r\n:]+)$/m.exec(config)?.[1];
  const password = /^ADMIN_PASSWORD=([^\r\n]+)$/m.exec(config)?.[1];
  if (!user || !password) throw Error();
  const authorization = 'Basic ' + Buffer.from(user + ':' + password).toString('base64');
  async function request(name, path, status, options) {
    operation = name;
    const response = await fetch(origin + '/api/media' + path, {
      ...options, headers: { authorization }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    console.log(name, response.status);
    if (response.status !== status) throw Error();
    return response.json();
  }
  const library = await request('media', '', 200);
  if (!library.configured || !Array.isArray(library.items)) throw Error();
  const result = await request('invalid-video', '/files/video', 400, { method: 'PUT', body: Buffer.alloc(64) });
  if (result.error !== '请上传 MP4 成片') throw Error();
} catch {
  console.error(operation, 'failed');
  process.exitCode = 1;
}
