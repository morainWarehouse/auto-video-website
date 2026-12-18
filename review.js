import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function slots(project) {
  return project.service === '成品视频' ? ['video', 'cover'] : ['bundle'];
}

export function checkUpload(project, version, slot) {
  if (!project || project.state !== '待验收' || project.version !== version) fail('项目已更新，请刷新后核对', 409);
  if (!slots(project).includes(slot)) fail('交付文件与服务类型不符');
}

async function bytes(file, position, size) {
  const data = Buffer.alloc(size);
  if ((await file.read(data, 0, size, position)).bytesRead !== size) fail('文件不完整');
  return data;
}

// 在同一条轨道中核实视频类型、编码描述和样本数量，避免把音轨或文本标记当成视频。
function* boxes(buffer, type) {
  if (!buffer) return;
  for (let i = 0; i + 8 <= buffer.length;) {
    const length = buffer.readUInt32BE(i);
    if (length < 8 || i + length > buffer.length) fail('MP4 索引损坏');
    if (buffer.toString('ascii', i + 4, i + 8) === type) yield buffer.subarray(i + 8, i + length);
    i += length;
  }
}

function hasVideo(meta) {
  const first = (buffer, type) => boxes(buffer, type).next().value;
  for (const track of boxes(meta, 'trak')) {
    const media = first(track, 'mdia');
    if (first(media, 'hdlr')?.toString('ascii', 8, 12) !== 'vide') continue;
    const table = first(first(media, 'minf'), 'stbl');
    const desc = first(table, 'stsd');
    const samples = first(table, 'stsz');
    if (desc?.length >= 44 && desc.readUInt32BE(4) && desc.readUInt16BE(40) && desc.readUInt16BE(42)
        && samples?.length >= 12 && samples.readUInt32BE(8)) return true;
  }
  return false;
}

// 检查普通 MP4 的顶层容器、视频轨和媒体数据。内容质量仍由审片人确认。
async function inspect(file, slot, size) {
  const head = await bytes(file, 0, 12);
  if (slot === 'cover') {
    const tail = await bytes(file, size - 8, 8);
    if (head.readUIntBE(0, 3) === 0xffd8ff && tail.readUInt16BE(6) === 0xffd9) return 'jpg';
    if (head.toString('hex', 0, 8) === '89504e470d0a1a0a' && tail.toString('ascii', 0, 4) === 'IEND') return 'png';
    fail('请上传完整的 JPG 或 PNG 封面');
  }
  if (slot === 'bundle') {
    const length = Math.min(size, 65557);
    const tail = await bytes(file, size - length, length);
    if (head.readUInt32BE() === 0x504b0304 && tail.includes(Buffer.from('504b0506', 'hex'))) return 'zip';
    fail('请上传非空 ZIP 交付包');
  }
  if (head.toString('ascii', 4, 8) !== 'ftyp') fail('请上传 MP4 成片');
  let video = false, media = false;
  for (let offset = 0, count = 0; offset < size; count++) {
    const box = await bytes(file, offset, 8);
    const length = box.readUInt32BE() || size - offset;
    const name = box.toString('ascii', 4);
    if (length < 8 || offset + length > size || count > 4096) fail('MP4 文件损坏或格式不支持');
    if (name === 'mdat' && length > 8) media = true;
    if (name === 'moov' && length <= 16 * 1024 * 1024) {
      const meta = await bytes(file, offset, length);
      video = hasVideo(meta.subarray(8));
    }
    offset += length;
  }
  if (!video || !media) fail('未找到完整视频轨或媒体数据');
  return 'mp4';
}

export async function upload(dir, req, slot) {
  const size = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(size) || size < 32) fail('请上传完整文件');
  if (size > (slot === 'cover' ? 10 : 200) * 1024 * 1024) fail('文件超过大小限制', 413);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const key = randomUUID();
  const path = join(dir, key);
  const file = await open(path, 'wx+', 0o600);
  try {
    const hash = createHash('sha256');
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > size) fail('文件长度异常');
      hash.update(chunk);
      await file.writeFile(chunk);
    }
    if (total !== size) fail('上传未完成');
    const ext = await inspect(file, slot, size);
    return { key, ext, size, sha256: hash.digest('hex') };
  } catch (error) {
    await unlink(path);
    throw error;
  } finally {
    await file.close();
  }
}

export async function verifyFiles(dir, project, open = file => createReadStream(join(dir, file.key))) {
  for (const slot of slots(project)) {
    const file = project.files?.[slot];
    if (!file) fail('请先上传本版全部交付文件');
    const hash = createHash('sha256');
    try {
      for await (const chunk of await open(file)) hash.update(chunk);
    } catch {
      fail('交付文件无法读取，请重新上传', 409);
    }
    if (hash.digest('hex') !== file.sha256) fail('交付文件已变化，请重新上传并复核', 409);
  }
}
