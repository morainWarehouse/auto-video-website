/* 运营后台 — 线索列表、详情、跟进状态 */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const state = { q: '', status: '', productType: '', skill: '', from: '', to: '', page: 1, pageSize: 50 };
  const STATUSES = ['新线索', '跟进中', '已成交', '已关闭'];

  const rowsBody = $('[data-rows]');
  const stateBox = $('[data-state]');
  const pager = $('[data-pager]');
  const panel = $('[data-panel]');
  const scrim = $('[data-scrim]');
  const panelBody = $('[data-p-body]');
  const exportLink = $('[data-export]');
  const toastEl = $('[data-toast]');

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const fmtTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const toast = (msg, kind = 'ok') => {
    toastEl.textContent = msg;
    toastEl.dataset.kind = kind;
    toastEl.dataset.on = 'true';
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { toastEl.dataset.on = 'false'; }, 2600);
  };

  const query = (extra = {}) => {
    const p = new URLSearchParams();
    const merged = { ...state, ...extra };
    ['q', 'status', 'productType', 'skill', 'from', 'to', 'page', 'pageSize'].forEach((k) => {
      if (merged[k] !== '' && merged[k] != null) p.set(k, merged[k]);
    });
    return p.toString();
  };

  const setState = (mode, html) => {
    stateBox.hidden = false;
    stateBox.dataset.mode = mode;
    stateBox.innerHTML = html;
  };

  const authProblem = (status) => {
    if (status === 401) {
      return '<b>需要管理员凭证</b>请在地址栏重新输入后台账号密码，或检查 ADMIN_USER / ADMIN_PASSWORD 配置。';
    }
    if (status === 403) {
      return '<b>后台仅限本机访问</b>当前未配置管理员凭证，远程请求已被拒绝。设置 ADMIN_USER 与 ADMIN_PASSWORD 后重启服务即可远程使用。';
    }
    return null;
  };

  let latest;
  const alertButton = document.createElement('button');
  alertButton.className = 'admin-banner';
  alertButton.type = 'button';
  alertButton.hidden = true;
  alertButton.textContent = '有新咨询，查看最新一条';
  alertButton.onclick = () => {
    alertButton.hidden = true;
    loadLeads();
    openLead(latest);
  };
  $('[data-banner]').after(alertButton);
  async function loadStats() {
    try {
      const res = await fetch('/api/stats', { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const s = await res.json();
      $$('[data-stat]').forEach((el) => { el.textContent = s[el.dataset.stat] ?? '–'; });
      if (!s.webhookConfigured && !s.webhookFailures) {
        $('[data-delivery]').hidden = true;
        const status = $('[data-stat="webhookFailures"]');
        status.previousElementSibling.textContent = '站内提醒 · 每 15 秒';
        status.textContent = '已启用';
      }
      const mode = $('[data-auth-mode]');
      const banner = $('[data-banner]');
      if (s.auth === 'basic') {
        mode.textContent = 'Basic Auth 已启用';
        mode.dataset.warn = 'false';
        banner.hidden = true;
      } else {
        mode.textContent = '本机演示 · 无凭证';
        mode.dataset.warn = 'true';
        banner.hidden = false;
        banner.textContent = '本机演示模式：未配置管理员凭证，后台与线索接口仅允许 127.0.0.1 访问。公网部署前请设置 ADMIN_USER / ADMIN_PASSWORD，否则远程请求一律拒绝。';
      }
      if (latest !== undefined && s.latestLeadId && latest !== s.latestLeadId) {
        alertButton.hidden = false;
        toast('收到新咨询');
        loadLeads();
      }
      latest = s.latestLeadId;
      if (!latest) alertButton.hidden = true;
    } catch { /* 统计失败不阻断列表 */ }
  }

  const promo = $('[data-promo]');
  const output = $('[data-promo-result]');
  const feedback = $('[data-promo-status]');
  promo.elements.site.value = location.origin;
  promo.oninput = () => {
    output.hidden = true;
    feedback.textContent = '';
  };
  promo.onsubmit = event => {
    event.preventDefault();
    const { site, section, ...tags } = Object.fromEntries(new FormData(promo));
    let url;
    try {
      url = new URL(site);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/') throw Error();
    } catch {
      feedback.textContent = '请填写官网根地址，例如 https://example.com';
      return;
    }
    url.search = new URLSearchParams(tags);
    url.hash = section;
    $('input', output).value = url.href;
    output.hidden = false;
    feedback.textContent = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      ? '当前是本机预览地址，不能用于对外推广。' : '请先打开链接核对落地位置。';
  };
  $('button', output).onclick = async () => {
    const input = $('input', output);
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      toast('链接已复制');
    } catch {
      toast('已选中链接，请手动复制');
    }
  };

  const report = $('[data-campaigns]');
  let loadVersion = 0;
  async function loadLeads() {
    const version = ++loadVersion;
    report.innerHTML = '<tr><td colspan="17">正在读取…</td></tr>';
    stateBox.hidden = false;
    stateBox.dataset.mode = 'loading';
    stateBox.innerHTML = '<p>正在读取线索…</p>';
    rowsBody.innerHTML = '';
    if (exportLink) exportLink.href = `/api/leads.csv?${query({ page: '', pageSize: '' })}`;

    try {
      const res = await fetch(`/api/leads?${query()}`, { headers: { accept: 'application/json' } });
      if (version !== loadVersion) return;
      if (!res.ok) {
        report.innerHTML = '<tr><td colspan="17">统计读取失败，请刷新</td></tr>';
        const tip = authProblem(res.status);
        setState('error', tip || `<b>读取失败</b>服务端返回 ${res.status}`);
        return;
      }
      const data = await res.json();
      if (version !== loadVersion) return;
      report.innerHTML = data.campaigns === null ? '<tr><td colspan="17">统计不可用，请检查访问数据文件</td></tr>' : data.campaigns.map(group => {
        const rate = group.visits ? (100 * group.leads / group.visits).toFixed(1) + '%' : '—';
        const values = [...group.tags, group.visits ?? '—', group.leads, rate, group.projects, group.approved, group.won, group.valid, group.duplicates, group.quoted, group.accepted, yuan(group.amount), yuan(group.paid), yuan(group.due)];
        return '<tr>' + values.map((value, i) => `<td>${esc(value === '' ? (i ? '—' : '未标记') : value)}</td>`).join('') + '</tr>';
      }).join('') || '<tr><td colspan="17">暂无符合条件的访问或咨询</td></tr>';
      const items = data.items || [];

      if (!items.length) {
        const filtered = state.q || state.status || state.productType || state.skill || state.from || state.to;
        setState('empty', filtered
          ? '<b>没有符合条件的线索</b>换个关键词，或点「重置」清除筛选。'
          : '<b>还没有线索</b>前台表单提交后会出现在这里。<a href="/#contact">打开咨询表单</a>');
      } else {
        stateBox.hidden = true;
      }

      rowsBody.innerHTML = items.map((l) => `
        <tr data-id="${esc(l.id)}">
          <td>
            <span class="admin-id">${esc(l.id)}</span>
            <span class="admin-time">${esc(fmtTime(l.createdAt))}</span>
          </td>
          <td>
            <span class="admin-name">${esc(l.name)}</span>
            <span class="admin-sub">${esc(l.company || '—')}</span>
          </td>
          <td>${esc(l.productType || '—')}</td>
          <td>${l.skill ? esc(l.skill) : '<span class="admin-empty-cell">—</span>'}</td>
          <td><span class="admin-need">${esc((l.need || '').slice(0, 120))}</span></td>
          <td><span class="admin-pill" data-s="${esc(l.status)}">${esc(l.status)}</span></td>
          <td>${l.assignedTo ? esc(l.assignedTo) : '<span class="admin-empty-cell">未分配</span>'}</td>
        </tr>
      `).join('');

      const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
      pager.hidden = data.total <= data.pageSize;
      $('[data-page-info]').textContent = `第 ${data.page} / ${totalPages} 页 · 共 ${data.total} 条`;
      $('[data-prev]').disabled = data.page <= 1;
      $('[data-next]').disabled = data.page >= totalPages;
    } catch (err) {
      if (version !== loadVersion) return;
      report.innerHTML = '<tr><td colspan="17">统计读取失败，请刷新</td></tr>';
      setState('error', `<b>网络错误</b>${esc(err.message || '无法连接服务端')}`);
    }
  }

  /* ---------- 详情 ---------- */
  let current = null;
  let lastRow = null;

  const closePanel = () => {
    panel.dataset.open = 'false';
    panel.setAttribute('aria-hidden', 'true');
    scrim.hidden = true;
    if (lastRow) lastRow.dataset.active = 'false';
    current = null;
  };

  function projectPanel(lead) {
    if (lead.project) return `<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener"
      href="/admin/projects#${encodeURIComponent(lead.id)}">${esc(lead.project.service)} · 查看制作项目 · ${esc(lead.project.state)} ↗</a>`;
    if (!lead.proposal) return '';
    const lines = items => esc(items.map(item => item.replace(/[\r\n]+/g, ' ')).join('\n'));
    return `<details class="project-start">
      <summary>核对方案并立项</summary>
      <form data-project>
        <label class="panel-field">确认服务 · 入口意向为${esc(lead.productType)}<select name="service" required>
          ${Object.keys(lead.services).map(type => `<option ${type === lead.proposal.service ? 'selected' : ''}>${esc(type)}</option>`).join('')}
        </select></label>
        <small>切换服务会载入对应任务和交付物，切回可恢复编辑。请与客户核对范围后立项。</small>
        <label class="panel-field">项目名称<input required name="title" maxlength="80" value="${esc((lead.name + ' · ' + lead.proposal.service).slice(0, 80))}"></label>
        <label class="panel-field">制作负责人<input required name="owner" maxlength="40" value="${esc(lead.assignedTo || '')}"></label>
        <label class="panel-field">制作简报 · 请核对创作重点并移除敏感信息<textarea required name="brief" rows="4" maxlength="2500">${esc(lead.need || lead.proposal.summary)}</textarea></label>
        <label class="panel-field">制作任务 · 按顺序每行一项<textarea required name="steps" rows="5">${lines(lead.proposal.steps)}</textarea></label>
        <label class="panel-field">验收交付物 · 每行一项<textarea required name="deliverables" rows="3">${lines(lead.proposal.deliverables)}</textarea></label>
        <small>每组最多 12 项，每项最多 600 字。立项后按此版本执行，不自动调用模型或发布。</small>
        <button class="btn btn--primary btn--sm">确认并创建项目</button>
        <p role="status"></p>
      </form>
    </details>`;
  }

  async function startProject(event, lead) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    for (const key of ['steps', 'deliverables']) body[key] = body[key].split('\n').map(s => s.trim()).filter(Boolean);
    body.generatedAt = lead.proposal.generatedAt;
    $('button', form).disabled = true;
    try {
      const res = await fetch('/api/projects/' + encodeURIComponent(lead.id), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const project = await res.json();
      if (!res.ok) throw new Error(project.error || '立项失败');
      lead.project = project;
      if (!form.isConnected) return;
      form.parentElement.outerHTML = projectPanel(lead);
      loadLeads();
      toast('项目已创建，可进入制作台');
    } catch (error) {
      $('[role=status]', form).textContent = error.message;
      $('button', form).disabled = false;
    }
  }

  function proposalPanel({ proposal: draft, proposalMode }) {
    const ai = proposalMode === 'ai';
    const section = (title, items) => `<h4>${title}</h4><ol>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ol>`;
    return `<section class="panel-block proposal">
      <h3>制作方案 · 内部草案</h3>
      ${draft ? `
        <small>${draft.mode === 'ai' ? 'AI 生成' : '本地规则生成'} · ${esc(fmtTime(draft.generatedAt))} · 待人工核对</small>
        <h4>需求分析</h4><p>${esc(draft.summary)}</p>
        <h4>推荐服务 · ${esc(draft.service)}</h4><p>${esc(draft.reason)}</p>
        ${section('制作步骤', draft.steps)}
        ${section('建议交付', draft.deliverables)}
        ${section('沟通时确认', draft.questions)}
      ` : '<p>分析客户需求，推荐服务并列出制作步骤、交付物和待确认问题。</p>'}
      <small>${ai ? '将需求、预算、时间和服务信息发给已配置的模型，请先检查敏感内容。' : '未配置 AI，使用本地规则。'}${draft ? '成功后替换当前草案。' : ''}不会发送给客户。</small>
      <button type="button" class="btn btn--primary btn--sm" data-generate>${draft ? '重新生成' : '生成'}${ai ? ' AI 方案' : '规则草案'}</button>
      <p role="status" data-generation></p>
    </section>`;
  }

  async function generate(lead, button) {
    const status = $('[data-generation]', panelBody);
    button.disabled = true;
    status.textContent = '正在分析需求并生成方案…';
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/proposal`, {
        method: 'POST', headers: { 'X-Proposal-Mode': lead.proposalMode },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '生成失败，请重试');
      if (current?.id !== lead.id || !panelBody.querySelector('[data-generate]')) return;
      const notes = $('#p-notes').value;
      const owner = $('#p-assignee').value;
      renderPanel(data);
      $('#p-notes').value = notes;
      $('#p-assignee').value = owner;
      $('.proposal', panelBody).scrollIntoView({ block: 'start' });
      toast('草案已保存，请核对后使用');
    } catch (error) {
      status.textContent = error.message || '网络异常，请重试';
    } finally {
      button.disabled = false;
    }
  }

  const yuan = cents => (cents/100).toFixed(2);
  function salesPanel(lead) {
    const s = lead.sales || {quotes:[],payments:[]};
    const revision = s.quotes.length;
    const paid = s.payments.reduce((sum,p)=>sum+(p.voidReason?0:p.cents),0);
    const due = s.order ? s.quotes.at(-1).cents-paid : 0;
    const field = (name,label,type='text',optional=false) =>
      `<label>${label}<input name="${name}" type="${type}" maxlength="1000" ${optional?'':'required'}></label>`;
    const form = (action,title,fields) =>
      `<form class="panel-field" data-sale="${action}">${fields}<button class="btn" type="submit">${title}</button></form>`;
    return `<section class="panel-block ledger">
      <h3>咨询核定 · ${esc(s.quality || '待核实')}</h3>
      <p>${esc(s.reason)} ${esc(s.primary)}</p>
      ${(lead.related||[]).map(r=>`<p>同一联系方 · ${esc(r.quality||'待核实')} · ${esc(r.id)}<br>${esc(r.need)}</p>`).join('')}
      ${revision?'':form('qualify','保存核定',`
        <p>确认可联系、产品用途明确且愿沟通范围后计有效。跨渠道同一需求只计一次。</p>
        <select name="quality" required aria-label="核定结果"><option value="">选择结果</option><option>有效</option><option>重复</option><option>无效</option><option>测试</option></select>
        ${field('primary','主咨询编号（重复时必填）','text',true)}${field('reason','核实依据')}`)}
      ${s.quality==='有效'?`
        <h3>报价与客户确认</h3>
        ${s.quotes.map((q,i)=>`<p>V${i+1} · ¥${yuan(q.cents)} · ${esc(q.at.slice(0,10))}<br>${esc(q.scope)}</p>`).join('')}
        ${!s.order?form('quote',revision?'保存新版报价':'保存报价',field('scope','交付范围、周期与条款')+field('amount','报价（元）'))+
        (revision?form('confirm','确认成交并锁定 V'+revision,field('proof','客户确认凭据或合同编号')):''):`
          <p>客户已确认 V${revision} · ${esc(s.order.proof)}</p>
          <h3>实收 ¥${yuan(paid)} · 待收 ¥${yuan(due)}</h3>
          ${s.payments.map(p=>`<p>${esc(p.date)} · ¥${yuan(p.cents)} · ${esc(p.ref)}</p>${p.voidReason?'已冲销 · '+esc(p.voidReason):`<details><summary>冲销该笔</summary>${form('void','确认冲销',`<input type="hidden" name="ref" value="${esc(p.ref)}">`+field('reason','冲销原因'))}</details>`}`).join('')}
          ${due?form('pay','登记已到账款项',field('amount','本次实收（元）')+field('ref','银行或平台流水号')+field('date','到账日','date')):''}
          ${s.acceptance?'客户已验收 · '+esc(s.acceptance.proof):lead.project?.state==='已验收'?form('accept','登记客户验收',field('proof','客户验收凭据')):'内部验收通过后可登记客户验收'}
        `}
      `:''}
    </section>`;
  }

  panelBody.addEventListener('submit',async event=>{
    const form=event.target;
    if (!form.matches('[data-sale]')) return;
    event.preventDefault();
    const lead=current;
    const button=form.querySelector('button');
    button.disabled=true;
    try {
      const res=await fetch('/api/leads/'+encodeURIComponent(lead.id)+'/sales',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...Object.fromEntries(new FormData(form)),action:form.dataset.sale,
          version:lead.sales?.version||0,revision:lead.sales?.quotes.length||0})
      });
      const data=await res.json();
      if (!res.ok) throw new Error(data.error);
      loadStats();
      loadLeads();
      if (current!==lead) return;
      const notes=$('#p-notes').value, owner=$('#p-assignee').value;
      renderPanel(data);
      $('#p-notes').value=notes;
      $('#p-assignee').value=owner;
      $('.ledger',panelBody).scrollIntoView();
      toast('已保存');
    } catch(error) { toast(error.message); }
    finally { button.disabled=false; }
  });

  const renderPanel = (lead) => {
    current = lead;
    $('[data-p-id]').textContent = lead.id;
    $('[data-p-name]').textContent = lead.name || '未填写称呼';

    const events = (lead.events || []).slice().reverse().map((e) => `
      <li data-t="${esc(e.type || '')}">
        <time>${esc(fmtTime(e.at))}${e.actor ? ' · ' + esc(e.actor) : ''}</time>
        ${esc(e.message || e.action || '')}
      </li>
    `).join('') || '<li><time>—</time>暂无记录</li>';

    const utm = Object.entries(lead.utm || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('，');

    panelBody.innerHTML = `
      <div class="panel-block">
        <h3>联系方式</h3>
        <p class="panel-contact">${esc(lead.contact)}</p>
      </div>

      <div class="panel-block">
        <h3>需求</h3>
        <p>${esc(lead.need)}</p>
      </div>

      <div class="panel-block">
        <div class="panel-kv">
          <div><span>入口意向</span><b>${esc(lead.productType || '—')}</b></div>
          <div><span>关联 Skill</span><b>${esc(lead.skill || '—')}</b></div>
          <div><span>预算</span><b>${esc(lead.budget || '—')}</b></div>
          <div><span>期望时间</span><b>${esc(lead.deadline || '—')}</b></div>
          <div><span>来源</span><b>${esc(lead.source || '—')}</b></div>
          <div><span>关联作品</span><b>${esc(lead.workId || '—')}</b></div>
        </div>
      </div>

      ${salesPanel(lead)}
      ${proposalPanel(lead)}
      <div class="panel-block">${projectPanel(lead)}</div>

      <div class="panel-block">
        <h3>UTM</h3>
        <p>${utm ? esc(utm) : '—'}</p>
      </div>

      <div class="panel-block">
        <h3>状态</h3>
        <div class="panel-status">
          ${STATUSES.filter(s=>lead.sales?.order?s==="已成交":s!=="已成交").map((s) => `<button type="button" data-set-status="${esc(s)}" data-active="${lead.status === s}">${esc(s)}</button>`).join('')}
        </div>
      </div>

      <div class="panel-block">
        <div class="panel-field">
          <label for="p-assignee">负责人</label>
          <input id="p-assignee" type="text" maxlength="40" value="${esc(lead.assignedTo || '')}" placeholder="内部跟进人">
        </div>
        <div class="panel-field">
          <label for="p-notes">内部备注</label>
          <textarea id="p-notes" maxlength="2000" placeholder="沟通记录、报价、下一步动作">${esc(lead.notes || '')}</textarea>
        </div>
        <div class="panel-actions">
          <button class="btn btn--primary btn--sm" type="button" data-save>保存备注与负责人</button>
          <span class="admin-sub">集成状态：${esc(lead.integrationStatus || '—')}</span>
        </div>
      </div>

      <div class="panel-block">
        <h3>时间线</h3>
        <ul class="timeline">${events}</ul>
      </div>
    `;

    panel.dataset.open = 'true';
    panel.setAttribute('aria-hidden', 'false');
    scrim.hidden = false;

    const form = $('[data-project]', panelBody);
    if (form) {
      let service = lead.proposal.service;
      const edits = new Map();
      const title = type => (lead.name + ' · ' + type).slice(0, 80);
      form.elements.service.onchange = event => {
        const fields = form.elements;
        edits.set(service, { steps: fields.steps.value, deliverables: fields.deliverables.value });
        const next = event.target.value;
        if (fields.title.value === title(service)) fields.title.value = title(next);
        for (const key of ['steps', 'deliverables']) {
          fields[key].value = edits.get(next)?.[key] ?? lead.services[next][key].join('\n');
        }
        service = next;
      };
      form.addEventListener('submit', event => startProject(event, lead));
    }
    $('[data-generate]', panelBody).addEventListener('click', e => generate(lead, e.currentTarget));
    $$('[data-set-status]', panelBody).forEach((btn) => {
      btn.addEventListener('click', () => patch({ status: btn.dataset.setStatus }));
    });
    $('[data-save]', panelBody)?.addEventListener('click', () => {
      patch({
        notes: $('#p-notes', panelBody).value,
        assignedTo: $('#p-assignee', panelBody).value,
      });
    });
  };

  async function openLead(id, row) {
    if (lastRow) lastRow.dataset.active = 'false';
    lastRow = row || null;
    if (lastRow) lastRow.dataset.active = 'true';
    panelBody.innerHTML = '<p class="admin-panel__hint">正在读取…</p>';
    panel.dataset.open = 'true';
    panel.setAttribute('aria-hidden', 'false');
    scrim.hidden = false;

    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(id)}`);
      if (!res.ok) {
        panelBody.innerHTML = '<p class="admin-panel__hint">读取失败：' + esc(authProblem(res.status) ? '请在地址栏重新输入管理员账号' : `服务端 ${res.status}`) + '</p>';
        return;
      }
      renderPanel(await res.json());
    } catch (err) {
      panelBody.innerHTML = '<p class="admin-panel__hint">网络错误：' + esc(err.message) + '</p>';
    }
  }

  async function patch(payload) {
    if (!current) return;
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(current.id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `更新失败（${res.status}）`);
      renderPanel(data);
      toast('已保存');
      loadStats();
      loadLeads();
    } catch (err) {
      toast(err.message || '更新失败', 'error');
    }
  }

  const delivery = $('[data-delivery]');
  const deliveryStatus = $('[data-delivery-status]');
  const failures = $('[data-failures]');
  const retry = $('[data-retry]');
  const failureApi = '/api/webhook-failures';
  let busy = false;

  async function loadFailures(resend = false) {
    if (!delivery.open || busy) return;
    busy = true;
    retry.disabled = true;
    deliveryStatus.textContent = resend ? '正在重新投递，请稍候…' : '正在读取失败记录…';
    try {
      let summary = '';
      if (resend) {
        const res = await fetch(failureApi + '/retry', { method: 'POST' });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || '重试失败');
        summary = '本次成功 ' + result.success + ' 条，失败 ' + result.failed + ' 条。';
      }
      const res = await fetch(failureApi);
      if (!res.ok) throw new Error('读取失败记录出错（' + res.status + '）');
      const { items, total, configured } = await res.json();
      failures.innerHTML = items.map((row) => `
        <li><button type="button" data-lead="${esc(row.leadId)}">${esc(row.leadId)}</button>
          <span>失败 ${esc(row.attempts)} 次 · ${esc(fmtTime(row.lastAttemptAt))}</span>
          <span>${esc(row.error)}</span></li>`).join('');
      retry.hidden = !total || !configured;
      deliveryStatus.textContent = summary + (total ? '待重试 ' + total + ' 条。' +
        (configured ? '' : '请先配置 Webhook。') : '暂无失败记录。');
    } catch (err) {
      failures.replaceChildren();
      retry.hidden = true;
      deliveryStatus.textContent = err.message + '。请刷新核对最新状态。';
    } finally {
      busy = false;
      retry.disabled = false;
      if (resend) {
        loadStats();
        loadLeads();
        if (retry.hidden) $('summary', delivery).focus();
      }
    }
  }

  delivery.addEventListener('toggle', () => loadFailures());
  retry.addEventListener('click', () => loadFailures(true));
  failures.addEventListener('click', (e) => {
    const button = e.target.closest('[data-lead]');
    if (button) openLead(button.dataset.lead, button);
  });

  /* ---------- 事件绑定 ---------- */
  rowsBody.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) openLead(tr.dataset.id, tr);
  });
  $('[data-p-close]').addEventListener('click', closePanel);
  scrim.addEventListener('click', closePanel);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel.dataset.open === 'true') closePanel(); });

  const debounce = (fn, ms = 280) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  $('#q').addEventListener('input', debounce((e) => { state.q = e.target.value.trim(); state.page = 1; loadLeads(); }));
  $('#f-status').addEventListener('change', (e) => { state.status = e.target.value; state.page = 1; loadLeads(); });
  $('#f-type').addEventListener('change', (e) => { state.productType = e.target.value; state.page = 1; loadLeads(); });
  $('#f-skill').addEventListener('change', (e) => { state.skill = e.target.value; state.page = 1; loadLeads(); });
  $('#f-from').addEventListener('change', (e) => { state.from = e.target.value; state.page = 1; loadLeads(); });
  $('#f-to').addEventListener('change', (e) => { state.to = e.target.value; state.page = 1; loadLeads(); });

  $('[data-reset]').addEventListener('click', () => {
    Object.assign(state, { q: '', status: '', productType: '', skill: '', from: '', to: '', page: 1 });
    $('#q').value = ''; $('#f-status').value = ''; $('#f-type').value = ''; $('#f-skill').value = '';
    $('#f-from').value = ''; $('#f-to').value = '';
    loadLeads();
  });

  setInterval(loadStats, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadStats(); });
  $('[data-refresh]').addEventListener('click', () => { loadStats(); loadLeads(); loadFailures(); });
  $('[data-prev]').addEventListener('click', () => { if (state.page > 1) { state.page -= 1; loadLeads(); } });
  $('[data-next]').addEventListener('click', () => { state.page += 1; loadLeads(); });

  loadStats();
  loadLeads();
  const leadId = new URLSearchParams(location.search).get('lead');
  if (leadId) openLead(leadId);
})();
