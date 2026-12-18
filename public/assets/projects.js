const get = id => document.getElementById(id);
const esc = text => String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const date = time => new Date(time).toLocaleString('zh-CN', { hour12: false });
const completed = project => project.tasks.filter(task => task.state === '已完成').length;
const filter = get('filter');
const detail = get('detail');
const notice = get('notice');
let projects = [];
let selection = location.hash.slice(1);

const paths = {
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  check: 'M5 12l5 5L20 7',
  play: 'M7 4l12 8-12 8z',
  tasks: 'M3 6l2 2 4-5m3 3h9M3 16l2 2 4-5m3 3h9',
};
const icon = name => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const badge = state => `<span class="badge" data-state="${esc(state)}">${esc(state)}</span>`;
const drafts = new Map();
const switcher = get('switch');

function evidencePanel(project) {
  const video = project.service === '成品视频';
  const slots = video ? [['video', '成片 · MP4 ≤ 200 MB', '.mp4'], ['cover', '封面 · JPG / PNG ≤ 10 MB', '.jpg,.jpeg,.png']]
    : [['bundle', '交付包 · ZIP ≤ 200 MB', '.zip']];
  const approved = project.state === '已验收';
  const ready = slots.every(([key]) => project.files?.[key]);
  if (approved && !project.review) return '<p>历史项目未记录文件和逐项质检凭据。</p>';
  const checks = project.review?.checks || (video
    ? ['规格与时长', '画面与声音', '字幕与文案', '封面与授权', '交付清单'] : ['功能与样例', '交付清单']);
  const files = slots.map(([key, label, accept]) => {
    const file = project.files?.[key];
    const url = '/api/projects/' + encodeURIComponent(project.id) + '/files/' + key + '?sha=' + file?.sha256;
    return `<div class="proof">
      ${approved ? label : `<label>${label}<input type="file" data-file="${key}" accept="${accept}"></label>`}
      ${file ? `${key === 'video' ? `<video src="${url}" controls playsinline preload="metadata"></video>` :
        key === 'cover' ? `<img src="${url}" alt="交付封面">` : ''}
        <a href="${url}" download="${key}.${file.ext}">下载本版 · ${(file.size / 1048576).toFixed(2)} MB</a>
        <details><summary>SHA-256 · ${file.sha256.slice(0, 10)}…</summary>${file.sha256}</details>` : ''}
    </div>`;
  }).join('');
  if (approved) return `${files}<p>${esc(project.review.reviewer)} · ${esc(date(project.review.at))}</p>
    <small>已核对 · ${esc(checks.join('、'))}</small>`;
  return `<small>选取后立即保存至后台。替换会删除旧文件，退回会清空本版文件。请保留本地备份。</small>${files}
    ${ready ? `<fieldset><legend>逐项质检</legend>
      <small>${video ? '以正常速度完整看听本版，复查剪点，并在结论中注明无声或无字幕等情况。' : '下载并试用本版交付包，记录测试结果。'}</small>
      ${checks.map(key => `<label><input type="checkbox" name="check" value="${key}" required> ${key}</label>`).join('')}
    </fieldset><label class="panel-field">验收人<input name="reviewer" required maxlength="40"></label>` :
    '<p>请先上传全部文件，或选择下方任务退回修改。</p>'}`;
}

function controls(project) {
  const actions = {
    '待开始': ['start', '开始任务'],
    '受阻': ['start', '重新开始'],
    '制作中': ['finish', '完成任务', 'block', '标记受阻'],
    '待验收': ['approve', '内部验收通过', 'return', '退回修改'],
  };
  if (project.state === '已验收') return `<div class="success"><h3>${icon('check')}内部验收完成</h3>
    ${evidencePanel(project)}<p>${esc(project.history.at(-1).note)}</p><small>尚未自动发送给客户</small></div>`;
  const [action, title, alternative, other] = actions[project.state];
  const review = project.state === '待验收';
  const index = completed(project);
  const missing = review && (project.service === '成品视频' ? !project.files?.video || !project.files?.cover : !project.files?.bundle);
  return `<form data-state="${esc(project.state)}">
    <div class="focus-label">${icon(review ? 'check' : 'play')}${review ? '内部验收' : '当前任务　' + (index + 1) + ' / ' + project.tasks.length}</div>
    <h3>${review ? '核对交付物并填写结论' : esc(project.tasks[index].title)}</h3>
    ${project.state === '受阻' ? `<p>原因 · ${esc(project.history.at(-1).note)}</p>` : ''}
    ${review ? evidencePanel(project) : ''}
    ${alternative ? `<label class="panel-field">${review ? '验收依据或修改意见' : '任务记录'}
      <textarea required maxlength="600" name="note" rows="3" placeholder="${review ? '填写核验结果或需要调整的细节' : '填写成果、说明或受阻原因'}"></textarea></label>` : ''}
    <div class="actions"><button class="btn btn--primary btn--sm" value="${action}" ${missing ? 'disabled' : ''}>${icon(action === 'start' ? 'play' : 'check')}${title}</button>
    ${alternative && !review ? `<button class="btn btn--ghost btn--sm" value="${alternative}">${other}</button>` : ''}</div>
    ${review ? `<label class="panel-field rework">退回到以下任务 · 该项和后续任务需重做
      <select name="task">${project.tasks.map((t,i) => `<option value="${i+1}" ${i === index-1 ? 'selected' : ''}>${i+1} · ${esc(t.title)}</option>`).join('')}</select></label>
      <button class="btn btn--ghost btn--sm" formnovalidate value="return">${other}</button>` : ''}
    <p role="alert"></p>
  </form>`;
}

function timeline(project) {
  return `<section class="timeline-panel"><h3>${icon('tasks')}制作进度 <small>${completed(project)} / ${project.tasks.length} 项</small></h3>
    <ol>${project.tasks.map((task, i) => `<li data-state="${esc(task.state)}">
      <div class="marker">${task.state === '已完成' ? icon('check') : i + 1}</div>
      <div><div class="task-state">${esc(task.state)}${task.attempts > 1 ? ' · 第 ' + task.attempts + ' 次' : ''}</div>
      ${esc(task.title)}${task.result ? `<p>${task.state === '已完成' ? '成果' : '上次成果'} · ${esc(task.result)}</p>` : ''}</div>
    </li>`).join('')}</ol></section>`;
}

function render(listOnly = false) {
  const visible = projects.filter(p => !filter.value || p.state === filter.value);
  const active = visible.find(p => p.id === selection) || visible[0];
  get('counts').innerHTML = ['', '制作中', '受阻', '待验收'].map(state =>
    `<button data-state="${state}" aria-pressed="${filter.value === state}">${state || '全部'} <b>${state ? projects.filter(p => p.state === state).length : projects.length}</b></button>`).join('');
  switcher.innerHTML = visible.map(p => `<option value="${esc(p.id)}" ${active === p ? 'selected' : ''}>${esc(p.title)} · ${esc(p.owner)}</option>`).join('');
  switcher.hidden = !active;
  get('list').innerHTML = visible.map(p => `<a href="#${encodeURIComponent(p.id)}" aria-current="${active === p}">
    <div>${esc(p.service)} ${badge(p.state)}</div>
    <strong>${esc(p.title)}</strong>
    <div>${esc(p.owner)} <span>${completed(p)} / ${p.tasks.length} 项</span></div>
    <progress value="${completed(p)}" max="${p.tasks.length}" aria-label="已完成任务"></progress>
  </a>`).join('');
  if (listOnly) return;
  if (!active) {
    detail.innerHTML = `<div class="empty">${projects.length ? '<p>该状态下暂无项目。</p><button class="btn btn--ghost btn--sm">显示全部</button>' :
      '<h2>还没有制作项目</h2><p>在订单线索中生成方案，核对任务和交付物后立项。</p><a class="btn btn--primary btn--sm" href="/admin">去订单线索</a>'}</div>`;
    detail.querySelector('button')?.addEventListener('click', () => setFilter(''));
    return;
  }
  selection = active.id;
  history.replaceState(null, '', '#' + encodeURIComponent(selection));
  const files = `<section class="files"><h3>${icon('file')}交付清单</h3><ul>${active.deliverables.map(item => `<li>${esc(item)}</li>`).join('')}</ul></section>`;
  const review = active.state === '待验收';
  detail.innerHTML = `<header class="brief">
    <div class="meta">${esc(active.service)} · ${active.source === 'ai' ? 'AI 草案' : '规则草案'}立项 <a href="/admin?lead=${encodeURIComponent(active.id)}" target="_blank" rel="noopener">查看来源线索 ↗　<span>${esc(active.id)}</span></a></div>
    <div class="title"><h2>${esc(active.title)}</h2>${badge(active.state)}</div>
    <div class="byline"><span>${icon('user')}负责人　${esc(active.owner)}</span><span>${icon('calendar')}期望交付　${esc(active.deadline || '待确认')}</span></div>
    ${active.recommendedService && active.recommendedService !== active.service ? `<p>原推荐 · ${esc(active.recommendedService)}　人工确认 · ${esc(active.service)}</p>` : ''}
    <p>${esc(active.brief)}</p>
    </header>
    <div class="columns">${timeline(active)}
      <div class="focus">${review ? files : ''}${controls(active)}${review ? '' : files}</div>
    </div>
    <details><summary>操作记录 · ${active.history.length}</summary>${active.history.slice().reverse().map(e =>
      `<p><time>${esc(date(e.at))}</time>　${e.task ? '任务 ' + e.task + ' · ' : ''}${esc(e.action)}${e.note ? ' · ' + esc(e.note) : ''}</p>`).join('')}</details>`;
  const field = detail.querySelector('textarea');
  if (field) {
    const key = active.id + ':' + active.version;
    field.value = drafts.get(key) || '';
    field.oninput = () => drafts.set(key, field.value);
  }
  const form = detail.querySelector('form');
  form?.addEventListener('submit', event => update(event, active));
  form?.querySelectorAll('[data-file]').forEach(input => {
    input.onchange = () => {
      if (input.files[0]) update(null, active, input);
    };
  });
}

async function update(event, project, input) {
  event?.preventDefault();
  if (get('refresh').disabled) return;
  const form = input?.form || event.currentTarget;
  const fields = form.elements;
  const body = { version: project.version, action: event?.submitter?.value, note: fields.note?.value };
  if (body.action === 'return') body.task = Number(fields.task.value);
  if (body.action === 'approve') {
    body.reviewer = fields.reviewer.value;
    body.checks = Object.fromEntries(new FormData(form).getAll('check').map(key => [key, true]));
  }
  const enabled = [...fields].filter(field => !field.disabled);
  enabled.forEach(field => field.disabled = true);
  form.querySelector('[role=alert]').textContent = input ? '正在上传并检查文件…' : '';
  get('counts').inert = switcher.disabled = get('list').inert = filter.disabled = true;
  get('refresh').disabled = true;
  try {
    const url = '/api/projects/' + encodeURIComponent(project.id);
    const response = input ? await fetch(url + '/files/' + input.dataset.file + '?version=' + project.version, {
      method: 'PUT', body: input.files[0],
    }) : await fetch(url, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '更新失败');
    drafts.delete(project.id + ':' + project.version);
    projects[projects.indexOf(project)] = data;
    if (selection === project.id) {
      filter.value = '';
      render();
      notice.textContent = '已保存 · ' + data.state;
    } else {
      render(true);
    }
  } catch (error) {
    (form.isConnected ? form.querySelector('[role=alert]') : notice).textContent = error.message;
  } finally {
    get('counts').inert = switcher.disabled = get('list').inert = filter.disabled = false;
    enabled.forEach(field => field.disabled = false);
    if (input) input.value = '';
    get('refresh').disabled = false;
  }
}

async function load() {
  get('refresh').disabled = true;
  detail.inert = true;
  try {
    const response = await fetch('/api/projects');
    if (!response.ok) throw Error('项目读取失败，请核对登录状态并刷新');
    projects = (await response.json()).items;
    notice.textContent = selection && !projects.some(p => p.id === selection) ? '未找到指定项目' : '';
    render();
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    detail.inert = false;
    get('refresh').disabled = false;
  }
}

window.addEventListener('hashchange', () => {
  selection = location.hash.slice(1);
  notice.textContent = '';
  render();
});
function setFilter(state) {
  filter.value = state;
  notice.textContent = '';
  render();
}
get('counts').onclick = event => {
  const button = event.target.closest('button');
  if (button) setFilter(button.dataset.state);
};
switcher.onchange = () => { location.hash = encodeURIComponent(switcher.value); };
filter.onchange = () => setFilter(filter.value);
get('refresh').onclick = load;
load();
