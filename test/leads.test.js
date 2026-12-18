import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const lead = { name: '测试', contact: 'demo', need: '制作一条视频样片' };
const queue = '/api/webhook-failures';

async function start(t, webhook = '', config = {}) {
  const cwd = await mkdtemp(join(tmpdir(), 'studio-test-'));
  for (const file of ['package.json', 'server.js', 'kodo.js', 'review.js', 'sales.js', 'proposal.js', 'production.js']) await copyFile(file, join(cwd, file));
  const child = spawn(process.execPath, ['server.js'], {
    cwd, env: { PORT: '0', ADMIN_USER: 'ops', ADMIN_PASSWORD: 'test', LEAD_WEBHOOK_URL: webhook, ...config },
  });
  t.after(async () => {
    if (child.exitCode === null && child.kill()) await once(child, 'exit');
    await rm(cwd, { recursive: true, force: true });
  });
  const [out] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  const base = String(out).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const request = (path, body, method = body ? 'POST' : 'GET') => fetch(base + path, {
    method, body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-proposal-mode': config.AI_MODEL ? 'ai' : 'rules', authorization: 'Basic ' + Buffer.from('ops:test').toString('base64') },
  });
  let logs = '';
  child.stderr.on('data', chunk => { logs += chunk; });
  return { base, request, logs: () => logs, db: join(cwd, 'data/leads.json') };
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await pause(30);
  }
  assert.fail('等待异步投递结果超时');
}

test('并发提交和跟进保留每个已确认的编号及修改', async (t) => {
  const { request, db } = await start(t);
  const ids = await Promise.all(Array.from({ length: 6 }, async () => {
    const res = await request('/api/leads', lead);
    assert.equal(res.status, 201);
    return (await res.json()).id;
  }));
  assert.equal(new Set(ids).size, 6);
  await Promise.all(ids.map(async (id) => {
    assert.equal((await request('/api/leads/' + id, { notes: id }, 'PATCH')).status, 200);
  }));
  const rows = JSON.parse(await readFile(db, 'utf8'));
  assert.deepEqual(rows.map((row) => row.id).sort(), ids.sort());
  assert.ok(rows.every((row) => row.notes === row.id));
});

test('文件损坏时拒绝写入并保留原文', async (t) => {
  const { request, db } = await start(t);
  for (const raw of ['[{"id":', '', '{}']) {
    await writeFile(db, raw);
    assert.equal((await request('/api/leads', lead)).status, 500);
    assert.equal(await readFile(db, 'utf8'), raw);
  }
});

test('失败记录受保护，重试累计次数，投递成功后才移除', async (t) => {
  let status = 503;
  let release;
  const mock = createServer((req, res) => {
    const finish = () => res.writeHead(status).end();
    if (status === 200) release = finish;
    else finish();
  }).listen(0, '127.0.0.1');
  t.after(() => mock.close());
  await once(mock, 'listening');
  const { base, request, db } = await start(t, 'http://127.0.0.1:' + mock.address().port);
  const retry = () => request(queue + '/retry', {});
  const failures = async () => (await (await request(queue)).json()).items;
  assert.equal((await fetch(base + queue)).status, 401);
  assert.equal((await fetch(base + queue + '/retry', { method: 'POST' })).status, 401);
  await request('/api/leads', lead);
  await until(async () => (await failures()).length === 1);
  assert.equal((await (await retry()).json()).failed, 1);
  const [row] = await failures();
  assert.equal(row.attempts, 2);
  assert.ok(!('url' in row || 'payload' in row));
  status = 200;
  const running = retry();
  await until(() => release);
  assert.equal((await retry()).status, 409);
  assert.equal((await failures()).length, 1);
  release();
  assert.equal((await (await running).json()).success, 1);
  assert.equal((await failures()).length, 0);
  assert.equal(JSON.parse(await readFile(db, 'utf8'))[0].integrationStatus, '已推送');
});

test('并发投递失败时保留全部待重试编号', async (t) => {
  const mock = createServer((req, res) => res.writeHead(503).end()).listen(0, '127.0.0.1');
  t.after(() => mock.close());
  await once(mock, 'listening');
  const { request } = await start(t, 'http://127.0.0.1:' + mock.address().port);
  const ids = await Promise.all(Array.from({ length: 4 }, async () =>
    (await (await request('/api/leads', lead)).json()).id));
  await until(async () => (await (await request(queue)).json()).total === ids.length);
  const { items } = await (await request(queue)).json();
  assert.deepEqual(items.map((row) => row.leadId).sort(), ids.sort());
});

test('仅后台按需生成草案，四种服务可匹配并持久化', async t => {
  const { base, request } = await start(t);
  for (const [need, service] of [
    ['抖音发布30秒竖屏宣传片', '成品视频'], ['批量生成视频', '流程搭建'],
    ['只做字幕处理', '单项 Skill'], ['团队协作与权限管理', '团队定制'],
  ]) {
    const { id } = await (await request('/api/leads', { ...lead, need })).json();
    const path = '/api/leads/' + id;
    const route = path + '/proposal';
    assert.equal((await fetch(base + route, { method: 'POST' })).status, 401);
    const before = await (await request(path)).json();
    assert.equal(before.proposal, undefined);
    const result = await (await request(route, {})).json();
    assert.equal(result.proposal.mode, 'rules');
    assert.equal(result.proposal.service, service);
    assert.ok(result.proposal.questions.length);
    assert.equal(result.status, before.status);
    assert.deepEqual((await (await request(path)).json()).proposal, result.proposal);
  }
});

test('模型请求最小化、并发跟进不丢失、无效输出不覆盖草案', async t => {
  let input;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let draft = { summary: '产品介绍', service: '成品视频', reason: '上线展示',
    steps: ['确认脚本'], deliverables: ['样片'], questions: ['片长？'] };
  const model = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    input = JSON.parse(body);
    await pending;
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(draft) } }] }));
  });
  model.listen(0, '127.0.0.1');
  await once(model, 'listening');
  t.after(() => { release(); model.close(); });
  const { request } = await start(t, '', {
    AI_CHAT_URL: 'http://127.0.0.1:' + model.address().port, AI_MODEL: 'fixture',
  });
  const { id } = await (await request('/api/leads', {
    ...lead, company: '某公司', need: '某公司产品介绍 demo 13800138000 test@example.org',
  })).json();
  const path = '/api/leads/' + id;
  const route = path + '/proposal';
  const first = request(route, {});
  await until(() => input);
  assert.doesNotMatch(input.messages[1].content, /某公司|demo|13800138000|example.org|contact|notes/);
  assert.equal((await request(route, {})).status, 409);
  assert.equal((await request(path, { notes: '跟进中' }, 'PATCH')).status, 200);
  release();
  const saved = await (await first).json();
  assert.equal(saved.proposal.mode, 'ai');
  assert.equal(saved.notes, '跟进中');
  draft.service = '未知服务';
  assert.equal((await request(route, {})).status, 502);
  const after = await (await request(path)).json();
  assert.deepEqual(after.proposal, saved.proposal);
  assert.equal(after.events.filter(e => e.type === 'proposal').length, 1);
});

test('制作台按方案版本立项，拒绝重复推进，保留退回与验收记录', async t => {
  const { request, base, db } = await start(t);
  const { id } = await (await request('/api/leads', lead)).json();
  const path = '/api/projects/' + id;
  const draft = '/api/leads/' + id + '/proposal';
  assert.equal((await fetch(base + '/api/projects')).status, 401);
  assert.equal((await fetch(base + path, { method: 'POST' })).status, 401);
  assert.equal((await request(path, {})).status, 409);
  const { proposal } = await (await request(draft, {})).json();
  const project = { generatedAt: proposal.generatedAt, title: '字幕处理', owner: '小林', service: '单项 Skill', brief: '聚焦产品体验',
    steps: ['编写脚本', '制作样片'], deliverables: ['样片'] };
  assert.equal((await request(path, { ...project, generatedAt: 'stale' })).status, 409);
  assert.equal((await request(path, { ...project, steps: [] })).status, 400);
  const created = await Promise.all([request(path, project), request(path, project)]);
  assert.deepEqual(created.map(r => r.status).sort(), [201, 409]);
  await request(draft, {});
  const change = (version, action, note) => request(path, { version, action, note }, 'PATCH');
  assert.equal((await change(1, 'approve', '跳步')).status, 409);
  const pair = await Promise.all([change(1, 'start'), change(1, 'start')]);
  assert.deepEqual(pair.map(r => r.status).sort(), [200, 409]);
  assert.equal((await change(2, 'finish', ' ')).status, 400);
  const sequence = [['block', '缺素材'], ['start'], ['finish', '脚本已确认'], ['start'],
    ['finish', '第一版'], ['return', '修改配音'], ['start'], ['finish', '第二版']];
  for (const [i, [action, note]] of sequence.entries()) {
    assert.equal((await change(i + 2, action, note)).status, 200);
  }
  const zip = Buffer.from('UEsDBBQAAAAAAMVSkl2fm+xuBwAAAAcAAAAJAAAAZ3VpZGUudHh0ZXhhbXBsZVBLAQIUAxQAAAAAAMVSkl2fm+xuBwAAAAcAAAAJAAAAAAAAAAAAAACAAQAAAABndWlkZS50eHRQSwUGAAAAAAEAAQA3AAAALgAAAAAA', 'base64');
  const put = (version, body) => fetch(base + path + '/files/bundle?version=' + version, {
    method: 'PUT', headers: { authorization: 'Basic ' + Buffer.from('ops:test').toString('base64') }, body,
  });
  assert.equal((await change(10, 'approve', '只有结论')).status, 400);
  assert.equal((await put(10, Buffer.alloc(128))).status, 400);
  const uploaded = await (await put(10, zip)).json();
  assert.equal((await put(10, zip)).status, 409);
  const approval = { action: 'approve', version: 11, note: '样例通过', reviewer: '小王', checks: { 功能与样例: true } };
  assert.equal((await request(path, approval, 'PATCH')).status, 400);
  approval.checks.交付清单 = true;
  const file = uploaded.files.bundle;
  const download = path + '/files/bundle?sha=' + file.sha256;
  assert.equal((await fetch(base + download)).status, 401);
  assert.equal((await request(download)).status, 200);
  await writeFile(join(db, '..', 'review', file.key), Buffer.alloc(zip.length));
  assert.equal((await request(path, approval, 'PATCH')).status, 409);
  assert.equal((await put(11, zip)).status, 200);
  assert.equal((await request(path, approval, 'PATCH')).status, 409);
  assert.equal((await request(path, { ...approval, version: 12 }, 'PATCH')).status, 200);
  assert.equal((await change(13, 'start')).status, 409);
  const [saved] = (await (await request('/api/projects')).json()).items;
  assert.equal(saved.state, '已验收');
  assert.equal(saved.service, '单项 Skill');
  assert.equal(saved.recommendedService, '成品视频');
  assert.equal(saved.review.reviewer, '小王');
  assert.equal(saved.review.hashes.bundle, file.sha256);
  assert.equal(saved.generatedAt, project.generatedAt);
  assert.equal(saved.brief, project.brief);
  assert.equal(saved.tasks[1].attempts, 2);
  assert.equal(saved.tasks[1].result, '第二版');
  assert.ok(saved.history.some(e => e.note === '第一版'));
  assert.equal((await (await request('/api/leads/' + id)).json()).status, '新线索');
});

test('活动统计跨页汇总，区分销售成交与内部验收，搜索与导出一致', async t => {
  const { request } = await start(t);
  const utm = { utm_source: 'douyin', utm_medium: 'video', utm_campaign: 'trial', utm_content: '=1+1', extra: 'omit' };
  const { id } = await (await request('/api/leads', { ...lead, utm })).json();
  await request('/api/leads', { ...lead, utm });
  await request('/api/leads', lead);
  const sale = body => request('/api/leads/'+id+'/sales',body);
  assert.equal((await request('/api/leads/' + id, { status: '已成交' }, 'PATCH')).status,400);
  const actions = [
    {action:'qualify',quality:'有效',reason:'电话确认产品用途及范围'},
    {action:'quote',amount:'100',scope:'初版'},
    {action:'quote',amount:'120.10',scope:'修订'},
    {action:'confirm',revision:2,proof:'合同 A'},
    {action:'pay',amount:'20.10',ref:'A',date:'2025-01-01'}
  ];
  for(const [version,body] of actions.entries()) assert.equal((await sale({...body,version})).status,200);
  assert.equal((await sale({...actions[4],version:5})).status,409);
  assert.equal((await sale({...actions[4],ref:'B',amount:'101',version:5})).status,400);
  assert.equal((await sale({action:'accept',proof:'x',version:5})).status,400);
  const url = '/api/leads?q=trial&pageSize=1';
  const result = await (await request(url)).json();
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.campaigns, [{ tags: ['douyin','video','trial','=1+1'], visits: 0, leads: 2, projects: 0, approved: 0, won: 1, valid:1, duplicates:0, quoted:1, accepted:0, amount:12010, paid:2010, due:10000 }]);
  const csv = await (await request('/api/leads.csv?q=trial')).text();
  assert.equal(csv.trim().split('\n').length, 3);
  assert.ok(csv.includes('"douyin","video","trial","\'=1+1"'));
});

test('到站按渠道聚合，保留零咨询渠道，匿名统计不计入表单限流', async t => {
  const { request, db } = await start(t);
  const utm = { utm_source: 'douyin', utm_content: 'w1_scene', utm_term: 'private' };
  const visit = '/api/visits';
  const results = await Promise.all(Array.from({length: 8}, () => request(visit, { utm, name: 'private' })));
  assert.ok(results.every(r => r.status === 201));
  assert.equal((await request(visit, {utm:{utm_source:'demo@example.org'}})).status, 400);
  await request(visit, {utm:{utm_source:'other'}});
  assert.equal((await request('/api/leads', { ...lead, utm })).status, 201);
  const campaigns = async query => (await (await request('/api/leads?' + query)).json()).campaigns;
  const totals = (await campaigns('')).map(g => [g.tags[0],g.visits,g.leads]);
  assert.deepEqual(totals, [['douyin',8,1],['other',1,0]]);
  assert.equal((await campaigns('q=w1_scene'))[0].visits, 8);
  assert.equal((await campaigns('q=demo'))[0].visits, null);
  assert.equal((await campaigns('status=新线索'))[0].visits, null);
  assert.deepEqual(await campaigns('to=2020-01-01'), []);
  const stored = await readFile(join(db, '..', 'visits.json'), 'utf8');
  assert.doesNotMatch(stored, /private|example.org/);
  assert.equal(JSON.parse(stored).length, 2);
  await writeFile(join(db, '..', 'visits.json'), 'invalid');
  const result = await (await request('/api/leads')).json();
  assert.equal(result.campaigns, null);
  assert.equal(result.items.length, 1);
});

test('通用入口保留原意，处理否定、单项和混合需求', async t => {
  const { request } = await start(t);
  for (const [need, expected] of [
    ['不需要批量，只要一条面向上班族的冷萃咖啡宣传片', '成品视频'],
    ['只需要一个字幕 Skill', '单项 Skill'],
    ['只要一条有字幕有配音的产品视频', '成品视频'],
    ['不用自动化，只给视频加字幕', '单项 Skill'],
    ['要工作流也要一条宣传片', '流程搭建'],
  ]) {
    const { id } = await (await request('/api/leads', { ...lead, need })).json();
    const row = await (await request('/api/leads/' + id + '/proposal', {})).json();
    assert.equal(row.productType, '待确认');
    assert.equal(row.proposal.service, expected);
    assert.ok(row.proposal.summary.includes(need));
    if (expected === '流程搭建') assert.match(row.proposal.questions.join(''), /两者/);
  }
});

test('反代头只在明确启用本机反代时用于限流', async t => {
  for (const enabled of ['0', '1']) {
    const { base } = await start(t, '', { TRUST_LOCAL_PROXY: enabled });
    const submit = ip => fetch(base + '/api/leads', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip }, body: JSON.stringify(lead),
    });
    for (let i = 0; i < 6; i++) assert.equal((await submit('192.0.2.1')).status, 201);
    assert.equal((await submit('192.0.2.1')).status, 429);
    assert.equal((await submit('192.0.2.2')).status, enabled === '1' ? 201 : 429);
  }
});

test('成片验收拒绝无视频轨的容器，退回指定步骤后重做后续任务', async t => {
  const { request, base } = await start(t);
  const { id } = await (await request('/api/leads', lead)).json();
  const { proposal } = await (await request('/api/leads/' + id + '/proposal', {})).json();
  const path = '/api/projects/' + id;
  const body = { ...proposal, title: '成片演练', owner: '制片', brief: '样片', steps: ['脚本', '剪辑'] };
  assert.equal((await request(path, { ...body, service: '未知' })).status, 400);
  assert.equal((await request(path, body)).status, 201);
  const change = (version, action, extra) => request(path, { version, action, note: '演练', ...extra }, 'PATCH');
  for (const [i, action] of ['start', 'finish', 'start', 'finish'].entries()) {
    assert.equal((await change(i + 1, action)).status, 200);
  }
  const box = (type, contents) => {
    const buf = Buffer.from('0000' + type + contents);
    buf.writeUInt32BE(buf.length);
    return buf;
  };
  const fake = Buffer.concat([box('ftyp', 'isom'), box('moov', 'trak hdlr vide stsd'), box('mdat', 'demo')]);
  const put = slot => fetch(base + path + '/files/' + slot + '?version=5', {
    method: 'PUT', headers: { authorization: 'Basic ' + Buffer.from('ops:test').toString('base64') }, body: fake,
  });
  for (const slot of ['video', 'cover', 'bundle']) assert.equal((await put(slot)).status, 400);
  assert.equal((await change(5, 'approve')).status, 400);
  assert.equal((await change(5, 'return', { task: 0 })).status, 400);
  const returned = await (await change(5, 'return', { task: 1 })).json();
  assert.deepEqual(returned.tasks.map(t => t.state), ['受阻', '待开始']);
  assert.equal(returned.history.at(-1).task, 1);
});

test('跨渠道并发核定同一需求仅保留一个有效咨询，重复项不可报价', async t => {
  const {request} = await start(t);
  const urls = [];
  for (const contact of ['+86 138-0000-0000','13800000000']) {
    const {id} = await (await request('/api/leads',{...lead, contact, source:String(urls.length)})).json();
    urls.push('/api/leads/'+id+'/sales');
  }
  const body = {action:'qualify',quality:'有效',reason:'电话核实',version:0};
  const results = await Promise.all(urls.map(url=>request(url,body)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const winner = results.findIndex(r=>r.ok);
  const primary = (await results[winner].json()).id;
  const url = urls[1-winner];
  assert.equal((await request(url,{...body,quality:'重复',primary})).status,200);
  assert.equal((await request(url,{action:'quote',version:1,amount:'100',scope:'成片'})).status,400);
  assert.equal((await request(urls[winner],{...body,quality:'测试',version:1})).status,400);
});

test('后台新咨询游标与 ECS 媒体草稿、发布、下架权限', async t => {
  const {base, request} = await start(t, '', {MEDIA_STORAGE:'ecs'});
  const stats = async () => (await request('/api/stats')).json();
  assert.equal((await stats()).latestLeadId, '');
  const {id} = await (await request('/api/leads',lead)).json();
  assert.equal((await stats()).latestLeadId, id);
  assert.equal((await fetch(base+'/api/stats')).status,401);
  const headers = {authorization:'Basic '+Buffer.from('ops:test').toString('base64')};
  const put = (body, headers) => fetch(base+'/api/media/files/video',{method:'PUT',body,headers});
  assert.equal((await put(Buffer.alloc(64))).status,401);
  assert.equal((await put(Buffer.alloc(64),headers)).status,400);
  // 仅构造校验器需要的 MP4 索引，避免依赖未纳入 Git 的宣传片。
  const box = (type, ...parts) => {
    const buf = Buffer.concat([Buffer.alloc(4), Buffer.from(type), ...parts]);
    buf.writeUInt32BE(buf.length);
    return buf;
  };
  const table = box('stbl', box('stsd', Buffer.alloc(44,1)), box('stsz', Buffer.alloc(12,1)));
  const media = box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide')), box('minf', table));
  const video = Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('trak', media)), box('mdat', Buffer.alloc(8))]);
  const {key} = await (await put(video,headers)).json();
  const item = await (await request('/api/media',{key,title:'测试',published:false})).json();
  const url = base+item.url;
  assert.equal((await fetch(url)).status,401);
  assert.equal((await request('/api/media',{key,id:item.id,title:'发布',published:true})).status,201);
  const range = await fetch(url,{headers:{range:'bytes=0-99'}});
  assert.equal(range.status,206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),video.subarray(0,100));
  const works = await fetch(base+'/api/public/works');
  assert.equal(works.headers.get('cache-control'),'no-store');
  assert.ok((await works.json()).items.some(work => work.id === item.id));
  assert.equal((await request('/api/media',{key,id:item.id,title:'发布',published:false})).status,201);
  assert.ok(!(await (await fetch(base+'/api/public/works')).json()).items.some(work => work.id === item.id));
  assert.equal((await fetch(url)).status,401);
  await request('/api/media/'+item.id,undefined,'DELETE');
  assert.equal((await fetch(url)).status,401);
});

test('上传检查不在命令行、错误输出或日志暴露密码及 Basic 凭证', async t => {
  const password = randomBytes(24).toString('hex');
  const token = Buffer.from('ops:' + password).toString('base64');
  const clean = text => assert.ok(!text.includes(password) && !text.includes(token), '检测到凭证泄漏');
  const dir = await mkdtemp(join(tmpdir(), 'upload-guard-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const guard = join(dir, 'guard.cjs');
  await writeFile(guard, `
    const cp = require('node:child_process');
    for (const key of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
      cp[key] = () => process.exit(90);
    }
    require('node:module').syncBuiltinESMExports();
    process.on('exit', () => console.log(JSON.stringify(process.argv)));
  `);
  async function check(base, expected) {
    const child = spawn(process.execPath, ['--require', guard, 'scripts/check-upload.js', base], { env: {} });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    const done = once(child, 'close');
    child.stdin.end('ADMIN_USER=ops\nADMIN_PASSWORD=' + password + '\n');
    const [code] = await done;
    clean(output);
    assert.equal(code, expected);
    return output;
  }
  const { base, logs } = await start(t, '', { MEDIA_STORAGE: 'ecs', ADMIN_PASSWORD: password });
  assert.match(await check(base, 0), /media 200\s+invalid-video 400/);
  clean(logs());
  const other = await start(t, '', { MEDIA_STORAGE: 'ecs' });
  assert.match(await check(other.base, 1), /media 401/);
  clean(other.logs());

  let received;
  const mock = createServer((req, res) => {
    if (req.url === '/api/media') return res.end(JSON.stringify({ configured: true, items: [] }));
    received = req.method === 'PUT' && req.url === '/api/media/files/video' && req.headers.authorization === 'Basic ' + token;
    res.writeHead(504).end(password + token);
  }).listen(0, '127.0.0.1');
  t.after(() => mock.close());
  await once(mock, 'listening');
  assert.match(await check('http://127.0.0.1:' + mock.address().port, 1), /invalid-video 504/);
  assert.ok(received);
  assert.match(await check('https://example.invalid', 1), /config failed/);
});

test('服务端异常不向日志、响应或推送失败记录泄漏敏感内容', async t => {
  const secret = randomBytes(16).toString('hex');
  const { db, request, logs } = await start(t, 'invalid-' + secret);
  await request('/api/leads', lead);
  await until(async () => (await (await request(queue)).json()).items.length === 1);
  const failures = await (await request(queue)).text();
  assert.ok(!failures.includes(secret) && failures.includes('下游连接失败'));
  await writeFile(db, secret + '!');
  const res = await request('/api/leads');
  assert.equal(res.status, 500);
  const body = await res.text();
  await until(() => logs().includes('请求失败 500'));
  assert.ok(!body.includes(secret) && body.includes('服务暂时不可用'));
  assert.ok(!logs().includes(secret) && !logs().includes(secret.slice(0, 8)));
});
