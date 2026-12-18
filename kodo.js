import { createHash, createHmac } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const region = 'cn-east-1';
const host = 's3.' + region + '.qiniucs.com';
const hash = value => createHash('sha256').update(value).digest('hex');
const mac = (key, value) => createHmac('sha256', key).update(value).digest();

// Sign the actual payload digest computed during upload. Credentials stay on the server.
export async function object(method, key, file, range) {
  const prefix = process.env.QINIU_PREFIX || 'video-studio/';
  const path = '/' + process.env.QINIU_BUCKET + '/' + prefix + key;
  if (!/^\/[a-z0-9-]+\/[\w/-]+\/[a-f0-9-]{36}\.(mp4|png|jpg|zip)$/.test(path)) throw Error('Invalid object path');
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const scope = [date.slice(0, 8), region, 's3', 'aws4_request'];
  const digest = file?.sha256 || hash('');
  const names = 'host;x-amz-content-sha256;x-amz-date';
  const canonical = [method, path, '', 'host:' + host, 'x-amz-content-sha256:' + digest,
    'x-amz-date:' + date, '', names, digest].join('\n');
  const message = ['AWS4-HMAC-SHA256', date, scope.join('/'), hash(canonical)].join('\n');
  const signature = mac(scope.reduce(mac, 'AWS4' + process.env.QINIU_SK), message).toString('hex');
  const headers = {
    'x-amz-date': date, 'x-amz-content-sha256': digest,
    Authorization: 'AWS4-HMAC-SHA256 Credential=' + process.env.QINIU_AK + '/' + scope.join('/') +
      ', SignedHeaders=' + names + ', Signature=' + signature
  };
  if (range) headers.Range = range;
  if (file) headers['Content-Length'] = String(file.size);
  const response = await fetch('https://' + host + path, {
    method, headers, redirect: 'error', signal: AbortSignal.timeout(300000),
    ...(file && { body: createReadStream(file.path), duplex: 'half' })
  });
  if (!response.ok && !(method !== 'PUT' && [404, 416].includes(response.status))) {
    await response.body?.cancel();
    throw Object.assign(Error('七牛存储请求失败 ' + response.status), { status: 502 });
  }
  return response;
}

export async function serveObject(req, res, key) {
  const upstream = await object(req.method, key, null, req.headers.range);
  const headers = { 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes',
    'Content-Type': key.endsWith('.zip') ? 'application/zip' : key.endsWith('.mp4') ? 'video/mp4' : key.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  for (const name of ['content-length', 'content-range']) {
    if (upstream.headers.has(name)) headers[name] = upstream.headers.get(name);
  }
  if (!upstream.ok) {
    await upstream.body?.cancel();
    delete headers['content-length'];
  }
  res.writeHead(upstream.status, headers);
  if (upstream.ok && upstream.body) await pipeline(upstream.body, res).catch(() => res.destroy());
  else res.end();
}
