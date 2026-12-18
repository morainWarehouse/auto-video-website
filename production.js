import { PRODUCT_TYPES } from './proposal.js';
import { slots } from './review.js';

function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function required(value, max = 600) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) reject('请检查必填内容及长度');
  return value.trim();
}

function lines(items) {
  if (!Array.isArray(items) || !items.length || items.length > 12) reject('任务和交付物各需 1–12 项');
  return items.map(item => required(item));
}

export function createProject(lead, body) {
  if (lead.project) reject('项目已存在，请刷新查看', 409);
  const draft = lead.proposal;
  if (!draft || draft.generatedAt !== body?.generatedAt) reject('请重新打开线索核对最新草案', 409);
  const service = body.service ?? draft.service;
  if (!PRODUCT_TYPES.includes(service)) reject('请确认服务类型');
  const now = new Date().toISOString();
  lead.project = {
    id: lead.id, title: required(body.title, 80), owner: required(body.owner, 40),
    brief: required(body.brief, 2500), service, recommendedService: draft.service, deadline: lead.deadline,
    source: draft.mode, generatedAt: draft.generatedAt,
    deliverables: lines(body.deliverables),
    tasks: lines(body.steps).map(title => ({ title, state: '待开始', attempts: 0 })),
    state: '待开始', version: 1, updatedAt: now,
    history: [{ at: now, action: '确认方案并立项' }],
  };
}

// 只允许操作首个未完成任务。版本号约束同一项目的重复提交和跨窗口更新。
export function advanceProject(project, body, attachment) {
  if (!project) reject('项目不存在', 404);
  if (project.version !== body?.version) reject('项目进度已更新，请刷新后核对', 409);
  const { tasks, state } = project;
  const index = tasks.findIndex(task => task.state !== '已完成');
  const task = tasks[index];
  const at = new Date().toISOString();
  const entry = { at, task: index + 1 };
  if (state === '待验收' && attachment) {
    const { slot, file } = attachment;
    project.files ??= {};
    project.files[slot] = file;
    entry.action = '上传' + ({ video: '成片', cover: '封面', bundle: '交付包' })[slot];
    entry.note = file.sha256;
    delete entry.task;
  } else if (state === '待验收' && body.action === 'approve') {
    if (!slots(project).every(key => project.files?.[key])) reject('请上传全部交付文件');
    const checks = project.service === '成品视频'
      ? ['规格与时长', '画面与声音', '字幕与文案', '封面与授权', '交付清单']
      : ['功能与样例', '交付清单'];
    if (!checks.every(key => body.checks?.[key] === true)) reject('请逐项确认本版质检结果');
    const reviewer = required(body.reviewer, 40);
    const note = required(body.note);
    project.review = { at, reviewer, checks, note, version: project.version,
      hashes: Object.fromEntries(slots(project).map(key => [key, project.files[key].sha256])) };
    entry.action = '内部验收通过';
    entry.note = note;
    delete entry.task;
    project.state = '已验收';
  } else if (state === '待验收' && body.action === 'return') {
    const target = body.task ?? tasks.length;
    if (!Number.isInteger(target) || target < 1 || target > tasks.length) reject('请指定要返工的任务');
    entry.action = '退回修改';
    entry.note = required(body.note);
    entry.task = target;
    for (const item of tasks.slice(target - 1)) item.state = '待开始';
    tasks[target - 1].state = project.state = '受阻';
    delete project.files;
  } else if ((state === '待开始' || state === '受阻') && body.action === 'start') {
    entry.action = state === '受阻' ? '重新开始' : '开始制作';
    task.attempts++;
    task.state = project.state = '制作中';
  } else if (state === '制作中' && body.action === 'block') {
    entry.action = '记录阻塞';
    entry.note = required(body.note);
    task.state = project.state = '受阻';
  } else if (state === '制作中' && body.action === 'finish') {
    entry.action = '完成任务';
    entry.note = required(body.note);
    task.result = entry.note;
    task.state = '已完成';
    project.state = index === tasks.length - 1 ? '待验收' : '待开始';
  } else {
    reject('当前状态不允许此操作', 409);
  }
  project.history.push(entry);
  project.updatedAt = at;
  project.version++;
  return entry.action;
}
