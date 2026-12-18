/* AI 视频工坊 — 前台交互 */
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  /* ---------- 滚动叙事与整体渐显 ---------- */
  const progressBar = $('[data-reading-progress]');
  const storySections = $$('main > section:not(.hero)');
  if (progressBar) {
    document.documentElement.classList.add('has-scroll-reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      storySections.forEach((section) => section.classList.add('is-revealed'));
    } else {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            entry.target.classList.remove('is-past');
          } else if (entry.boundingClientRect.top < 0) {
            entry.target.classList.add('is-past');
            entry.target.classList.remove('is-revealed');
          } else {
            entry.target.classList.remove('is-revealed');
          }
        });
      }, { rootMargin: '-14% 0px -20% 0px', threshold: 0.01 });
      storySections.forEach((section) => observer.observe(section));
    }

    let ticking = false;
    const updateReadingProgress = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const amount = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      progressBar.style.transform = `scaleX(${amount})`;
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { window.requestAnimationFrame(updateReadingProgress); ticking = true; }
    }, { passive: true });
    window.addEventListener('resize', updateReadingProgress, { passive: true });
    updateReadingProgress();
  }

  /* ---------- 年份 ---------- */
  const yearEl = $('[data-year]');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- 移动端菜单 ---------- */
  const toggle = $('.menu-toggle');
  const menu = $('#mobile-menu');
  if (toggle && menu) {
    const setMenu = (open) => {
      menu.dataset.open = String(open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    };
    toggle.addEventListener('click', () => setMenu(menu.dataset.open !== 'true'));
    $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.dataset.open === 'true') { setMenu(false); toggle.focus(); }
    });
  }

  /* ---------- Hero 预览视频 ---------- */
  const heroVideo = $('#hero-video');
  const heroToggle = $('[data-hero-toggle]');
  const heroToggleLabel = $('[data-hero-toggle-label]');

  const syncHeroButton = () => {
    if (!heroVideo || !heroToggle) return;
    const paused = heroVideo.paused;
    heroToggle.setAttribute('aria-pressed', String(!paused));
    if (heroToggleLabel) heroToggleLabel.textContent = paused ? '播放预览' : '暂停预览';
    heroToggle.querySelector('svg').innerHTML = paused
      ? '<path d="M4 2l10 6-10 6z" fill="currentColor"/>'
      : '<rect x="2" y="1" width="3" height="10" fill="currentColor"/><rect x="7" y="1" width="3" height="10" fill="currentColor"/>';
  };

  if (heroVideo) {
    if (reduceMotion) {
      heroVideo.autoplay = false;
      heroVideo.pause();
    }
    heroVideo.addEventListener('play', syncHeroButton);
    heroVideo.addEventListener('pause', syncHeroButton);
    syncHeroButton();
  }
  if (heroToggle && heroVideo) {
    heroToggle.addEventListener('click', () => {
      if (heroVideo.paused) heroVideo.play().catch(() => {});
      else heroVideo.pause();
    });
  }

  /* ============================================================
     作品数据：每条的标题与说明都来自成片画面本身
     —— 不写客户名、不写效果数据；AI 生成的在片内已标注
     ============================================================ */
  const WORKS = [
    {
      id: 'yanshi-promo-01',
      cat: 'product',
      catLabel: '自有产品样片',
      flag: 'QC PASS',
      badge: '8s',
      title: '严师 App · 指尖的停顿',
      short: '用手指悬停的一秒，讲清产品在什么时候帮到用户。',
      desc: '品牌宣传样片。拍摄对象是「打开短视频 App 前的那一秒」，全片不出现真人正脸，字幕只用一条已批准的品牌文案；成片 1080×1920、8 秒，质检项为分辨率、时长、画幅与字幕文案。',
      note: '严师是我们的自有产品；片中字幕为该产品已批准的对外文案。样片展示的是制作能力，不代表你的产品照做会得到同样结果。',
      specs: [
        ['时长', '8 秒'], ['画幅', '9:16 竖屏'], ['分辨率', '1080 × 1920'],
        ['格式', 'MP4 / H.264'], ['制作', '严师短视频生产 Skill'],
        ['质检', '分辨率 / 时长 / 画幅 / 文案 逐项通过'],
      ],
      src: 'assets/yanshi-promo-01.mp4',
      poster: 'assets/cover-work.jpg',
      ctaType: '成品视频',
      ctaLabel: '做一条同规格的片子',
    },
    /* preview:start */
    {
      id: 'weiling-building',
      cat: 'drama',
      catLabel: '情景短剧 · 本地生活',
      flag: '情景演绎',
      badge: '56s',
      title: '威陵大厦 · 你在哪？',
      short: '把进楼路线拍成一场碰面小误会，跟着人物找入口。',
      desc: '以「碰面找不到人」为线索的楼宇指路短剧，按真实动线走完一遍：江南大道 380 号门牌 → 石柱上的「威陵」→ 进门米色墙上的「威陵大厦」→ 物业服务台与楼层指引牌 → 电梯口，结尾给一句可以直接照抄的碰面话术。',
      note: '片中为楼宇实景与情景演绎；画面没有标注客户、投放或成效数据，本页也不对合作关系作声明。',
      specs: [
        ['时长', '56 秒'], ['画幅', '9:16 竖屏'], ['分辨率', '720 × 1280'],
        ['帧率', '24 fps'], ['字幕', '中文对白字幕'], ['内容', '楼宇实景 + 情景演绎'],
      ],
      src: 'assets/works/weiling-building.mp4',
      poster: 'assets/works/poster-weiling.jpg',
      ctaType: '成品视频',
      ctaLabel: '做一条同类型的',
    },
    {
      id: 'shizu-sweetpotato',
      cat: 'ai',
      catLabel: 'AI 剧情短片 · 便利店',
      flag: 'AI 剧情 · 非实拍',
      badge: '60s',
      title: '烤红薯的两种吃法',
      short: '原味还是配酸奶？用一场争论带出两种吃法。',
      desc: '围绕便利店冬季单品拍的 60 秒剧情短片：挑红薯、看流蜜、掰开拉丝，一半原味一半配酸奶，两个角色从抬杠到抢着吃，结尾反问观众选哪一半。',
      note: 'AI 生成画面 + 后期剪辑与字幕。片头右上角已标注「AI 剧情演绎 · 非实拍」，本页沿用该声明；画面中的门店与品牌属于内容对象，未在此声明合作或授权关系。',
      specs: [
        ['时长', '60 秒'], ['画幅', '9:16 竖屏'], ['分辨率', '720 × 1280'],
        ['帧率', '24 fps'], ['字幕', '中英双语'], ['声明', 'AI 剧情演绎 · 非实拍'],
      ],
      src: 'assets/works/shizu-sweetpotato.mp4',
      poster: 'assets/works/poster-shizu.jpg',
      ctaType: '成品视频',
      ctaLabel: '做一条同类型的',
    },
    {
      id: 'lushuifang-luwei',
      cat: 'ai',
      catLabel: 'AI 剧情短片 · 餐饮门店',
      flag: 'AI 情景 · 非实拍',
      badge: '64s',
      title: '川渝卤味 · 一盘两种脆',
      short: '从门店招牌切到红油特写，让观众记住招牌菜。',
      desc: '餐饮门店的产品短片：先给招牌和柜台全景，再逐样点名卤味——猪耳朵切条、藕片现拌、海带豆皮配齐，红油与芝麻给特写，收在门店位置，方便照着找过去。',
      note: 'AI 生成画面 + 后期剪辑、配音与双语字幕。片头已标注「AI 情景演绎 · 非实拍」；画面中的摊位与品牌属于内容对象，未在此声明合作或授权关系。',
      specs: [
        ['时长', '64 秒'], ['画幅', '9:16 竖屏'], ['分辨率', '1080 × 1920'],
        ['帧率', '24 fps'], ['字幕', '中英双语'], ['声明', 'AI 情景演绎 · 非实拍'],
      ],
      src: 'assets/works/lushuifang-luwei.mp4',
      poster: 'assets/works/poster-lushuifang.jpg',
      ctaType: '成品视频',
      ctaLabel: '做一条同类型的',
    },
    {
      id: 'speakgo-walkthrough',
      cat: 'process',
      catLabel: '流程实录 · 屏幕录制',
      flag: '',
      badge: '6:50',
      contain: true,
      title: '从一句话需求到 B 站排期',
      short: '一条参考链接、一张照片，跟着 20 个节点看完脚本、生成、剪辑、字幕和发布排期。',
      desc: '20 个节点的完整实录：技能先检查本机工具、打开豆包，把一分钟拆成四段十五秒来控制成本；额度不足时确认这次没有生成、切备用账号只续做最后十五秒；再按动作和对白找三个接缝、调音量配乐、把中英文字幕对到同一条时间线；最后在抖音存草稿，在 B 站填标题与五个标签、勾选 AI 内容声明、按时区排期。',
      note: '屏幕实录包含等待、重新放入附件、额度不足换号等未剪辑片段；片中时长与数字取自录制画面，没有做美化剪辑。',
      specs: [
        ['时长', '6 分 50 秒'], ['画幅', '4:3 横屏（屏幕录制）'], ['分辨率', '960 × 720'],
        ['帧率', '23 fps'], ['结构', '20 个节点'],
        ['内容', '需求 → 生成 → 剪辑 → 投稿排期'],
      ],
      src: 'assets/works/speakgo-walkthrough.mp4',
      poster: 'assets/works/poster-speakgo.jpg',
      ctaType: '流程搭建',
      ctaLabel: '咨询这套流程',
    },
    /* preview:end */
  ];

  const workById = new Map(WORKS.map((w) => [w.id, w]));

  /* ---------- 作品卡片 ---------- */
  const grid = $('[data-works-grid]');
  const playIcon = '<span class="work-card__play"><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z"/></svg></span></span>';

  const cardHtml = (w) => {
    return `<article class="work-card${w.contain ? ' work-card--wide' : ''}" data-cat="${esc(w.cat)}">
        <button class="work-card__media" type="button" data-work="${esc(w.id)}"
                aria-haspopup="dialog" aria-label="播放：${esc(w.title)}">
          ${w.poster ? `<img src="${esc(w.poster)}" alt="" loading="lazy">` : ''}
          ${playIcon}
          <span class="work-card__badge">${esc(w.badge)}</span>
        </button>
        <div class="work-card__body">
          <span class="work-card__kicker">${esc(w.catLabel)}</span>
          <h3>${esc(w.title)}</h3>
          <p>${esc(w.short)}</p>
          <a class="work-card__link" href="#contact" data-cta data-type="${esc(w.ctaType)}"
             data-workid="${esc(w.id)}" data-source="card-${esc(w.id)}">${w.ctaType === '流程搭建' ? '咨询流程搭建' : '咨询同款制作'} <span aria-hidden="true">↗</span></a>
        </div>
      </article>`;
  };

  if (grid) {
    grid.innerHTML = WORKS.map(cardHtml).join('');
  }

  let worksRequest = 0;
  let remoteItems = [];
  const renderRemoteWorks = async () => {
    if (!grid) return;
    try {
      const request = ++worksRequest;
      const response = await fetch('/api/public/works', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (request !== worksRequest || !Array.isArray(data.items)) return;
      if (JSON.stringify(remoteItems) === JSON.stringify(data.items)) return;
      for (const { id } of remoteItems) {
        workById.delete(id);
        grid.querySelector(`[data-work="${CSS.escape(id)}"]`)?.closest('.work-card')?.remove();
        if (dialog?.open && dCta?.dataset.workid === id && !data.items.some(item => item.id === id)) {
          closeDialog();
          dialogVideo?.removeAttribute('src');
          dialogVideo?.load();
        }
      }
      remoteItems = data.items;
      // 公开接口只返回已发布作品，不包含后台的 published 字段。
      const categories = new Map([['情景短剧', 'drama'], ['流程实录', 'process'], ['产品宣传', 'product']]);
      remoteItems.slice().reverse().forEach((item) => {
        const cat = categories.get(item.category) || 'ai';
        const work = {
          id: item.id, cat, contain: cat === 'process', catLabel: item.category || 'AI 视频案例', flag: '作品案例', badge: item.duration || '案例',
          title: item.title, short: item.description || 'AI 视频制作案例。', desc: item.description || 'AI 视频制作案例。', note: '',
          specs: [['分类', item.category || 'AI 视频案例'], ...(item.duration ? [['时长', item.duration]] : [])],
          src: item.url, poster: item.posterUrl || '', ctaType: cat === 'process' ? '流程搭建' : '成品视频',
          ctaLabel: cat === 'process' ? '咨询这套流程' : '咨询同类型视频制作',
        };
        workById.set(work.id, work);
        const existing = grid.querySelector(`[data-work="${CSS.escape(work.id)}"]`);
        if (existing) existing.closest('.work-card').remove();
        grid.insertAdjacentHTML('afterbegin', cardHtml(work));
      });
      const filter = grid.dataset.filter;
      applyFilter([...workById.values()].some(w => w.cat === filter) ? filter : 'all');
    } catch { /* 七牛或 API 暂不可用时，展示随站点发布的精选案例 */ }
  };

  /* ---------- 分类筛选 ---------- */
  const chips = $$('.works__filter .chip');
  const applyFilter = (cat) => {
    if (!grid) return;
    grid.dataset.filter = cat;
    $$('.work-card', grid).forEach((card) => {
      card.hidden = cat !== 'all' && card.dataset.cat !== cat;
    });
    chips.forEach((chip) => {
      const filter = chip.dataset.filter;
      const count = filter === 'all' ? workById.size : [...workById.values()].filter((w) => w.cat === filter).length;
      $('b', chip).textContent = count;
      chip.hidden = count === 0;
      chip.setAttribute('aria-pressed', String(filter === cat));
    });
  };
  chips.forEach((chip) => {
    chip.addEventListener('click', () => applyFilter(chip.dataset.filter || 'all'));
  });

  applyFilter('all');
  renderRemoteWorks();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderRemoteWorks();
  });
  window.setInterval(() => {
    if (!document.hidden && remoteItems.length) renderRemoteWorks();
  }, 30000);
  window.addEventListener('pageshow', event => {
    if (event.persisted) renderRemoteWorks();
  });

  /* ---------- 作品弹层 ---------- */
  const dialog = $('#work-dialog');
  const dialogVideo = $('#dialog-video');
  dialogVideo.addEventListener('error', () => { $('[data-video-error]').hidden = false; });
  const dTitle = $('[data-d-title]');
  const dDesc = $('[data-d-desc]');
  const dNote = $('[data-d-note]');
  const dTags = $('[data-d-tags]');
  const dSpecs = $('[data-d-specs]');
  const dCta = $('#dialog-cta');
  let lastTrigger = null;

  const fillDialog = (w) => {
    if (!w) return;
    if (dialogVideo) {
      $('[data-video-error]').hidden = true;
      if (w.poster) dialogVideo.poster = w.poster;
      else dialogVideo.removeAttribute('poster');
      if (dialogVideo.error || dialogVideo.getAttribute('src') !== w.src) {
        dialogVideo.setAttribute('src', w.src);
        dialogVideo.load();
      } else {
        dialogVideo.currentTime = 0;
      }
    }
    if (dTitle) dTitle.textContent = w.title;
    if (dDesc) dDesc.textContent = w.desc;
    if (dNote) {
      dNote.textContent = w.note;
      dNote.hidden = !w.note;
    }
    if (dTags) {
      const tags = [w.catLabel, w.flag].filter(Boolean);
      dTags.innerHTML = tags.map((t, i) => `<span class="tag${i === 0 ? ' tag--live' : ''}">${esc(t)}</span>`).join('');
    }
    if (dSpecs) {
      dSpecs.innerHTML = w.specs.map(([k, v]) => `<li><span>${esc(k)}</span><span>${esc(v)}</span></li>`).join('');
    }
    if (dCta) {
      dCta.textContent = w.ctaLabel;
      dCta.dataset.type = w.ctaType;
      dCta.dataset.workid = w.id;
      dCta.dataset.worktitle = w.title;
      dCta.dataset.source = `work-${w.id}`;
    }
    if (dialog) dialog.setAttribute('aria-label', w.title);
  };

  const openDialog = (id, trigger) => {
    const w = workById.get(id);
    if (!w || !dialog) return;
    lastTrigger = trigger || null;
    if (heroVideo) heroVideo.pause();
    fillDialog(w);
    dialog.scrollTop = 0;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    if (dialogVideo) {
      dialogVideo.currentTime = 0;
      dialogVideo.play().catch(() => {});
    }
  };

  const closeDialog = () => {
    if (!dialog) return;
    if (dialogVideo) dialogVideo.pause();
    if (dialog.close) dialog.close();
    else dialog.removeAttribute('open');
    if (lastTrigger) lastTrigger.focus({ preventScroll: true });
  };

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-work]');
    if (trigger) {
      e.preventDefault();
      openDialog(trigger.dataset.work, trigger);
    }
  });
  $$('[data-dialog-close]').forEach((b) => b.addEventListener('click', closeDialog));
  if (dialog) {
    dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });
    // close 事件可能在下一条作品已打开后才触发。
    dialog.addEventListener('close', () => { if (!dialog.open) dialogVideo.pause(); });
  }

  /* ---------- UTM 采集 ---------- */
  const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
  const params = new URLSearchParams(location.search);
  let utm = {};
  try {
    const stored = sessionStorage.getItem('avs_utm');
    if (stored) utm = JSON.parse(stored) || {};
  } catch { utm = {}; }
  // 新推广链接整体替换上一次来源，避免混合两次活动。
  if (UTM_KEYS.some(k => params.has(k))) utm = {};
  UTM_KEYS.forEach((k) => { if (params.get(k)) utm[k] = params.get(k); });
  try { sessionStorage.setItem('avs_utm', JSON.stringify(utm)); } catch { /* 隐私模式忽略 */ }
  // 同一标签页、同一来源连续打开首页只计一次。统计失败不影响表单。
  const trackVisit = async () => {
    const key = JSON.stringify(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].map(k => utm[k] || ''));
    const now = Date.now();
    try {
      const last = JSON.parse(sessionStorage.getItem('avs_visit'));
      sessionStorage.setItem('avs_visit', JSON.stringify({ key, time: now }));
      if (last?.key === key && now - last.time < 1800000) return;
    } catch { /* 禁用存储时按页面加载计 */ }
    try {
      const response = await fetch('/api/visits', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ utm }), keepalive: true,
      });
      if (!response.ok) throw Error();
    } catch {
      try {
        if (JSON.parse(sessionStorage.getItem('avs_visit'))?.time === now) sessionStorage.removeItem('avs_visit');
      } catch { /* 不可用 */ }
    }
  };
  trackVisit();


  /* ---------- CTA 上下文预填 ---------- */
  const form = $('#lead-form');
  const contextBar = $('[data-context]');
  const contextText = $('[data-context-text]');
  const hidden = {
    productType: $('[data-h-product]'),
    skill: $('[data-h-skill]'),
    workId: $('[data-h-work]'),
    source: $('[data-h-source]'),
  };
  const TYPE_CN = {
    '流程搭建': '自动化流程',
    '单项 Skill': '单项 Skill',
    '成品视频': '成品视频',
    '团队定制': '按需定制',
  };

  const setContext = ({ type, skill, workId, workTitle, source }) => {
    if (!form) return;
    if (hidden.productType) hidden.productType.value = type || '待确认';
    if (hidden.skill) hidden.skill.value = skill || '';
    if (hidden.workId) hidden.workId.value = workId || '';
    if (hidden.source) hidden.source.value = source || 'contact-form';

    const bits = [];
    if (type) bits.push(TYPE_CN[type] || type);
    if (skill) bits.push(skill);
    if (workId) {
      const title = workTitle || workById.get(workId)?.title;
      bits.push(title ? `作品《${title}》` : `作品 ${workId}`);
    }
    if (!skill && !workId && !type) bits.push('自由咨询');

    if (contextBar && contextText) {
      const on = Boolean(type || skill || workId);
      contextBar.dataset.on = String(on);
      contextText.textContent = bits.join(' · ');
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-cta]');
    if (!el) return;
    if (result) {
      result.dataset.state = '';
      result.textContent = '';
    }
    const src = el.dataset.source || 'cta';
    const section = el.closest('section')?.id || (el.closest('dialog') ? 'work-dialog' : 'page');
    setContext({
      type: el.dataset.type,
      skill: el.dataset.skill,
      workId: el.dataset.workid,
      workTitle: el.dataset.worktitle,
      source: `${section}/${src}`,
    });
    // 弹层里的 CTA：先关弹层，让锚点正常滚到表单
    if (el.closest('dialog')) {
      if (dialogVideo) dialogVideo.pause();
      if (dialog?.close) dialog.close();
      else dialog?.removeAttribute('open');
    }
    window.setTimeout(() => {
      const first = $('#f-name');
      if (first && window.matchMedia('(min-width: 761px)').matches) first.focus({ preventScroll: true });
    }, 620);
  });

  const clearBtn = $('[data-context-clear]');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      setContext({});
      if (contextBar) contextBar.dataset.on = 'false';
      if (hidden.source) hidden.source.value = 'contact-form';
    });
  }

  /* ---------- 表单校验与提交 ---------- */
  const result = $('[data-result]');
  const submitBtn = $('[data-submit]');

  const fieldWrap = (name) => form?.querySelector(`[data-field="${name}"]`);
  const markInvalid = (name, invalid) => {
    const wrap = fieldWrap(name);
    if (wrap) {
      wrap.dataset.invalid = String(invalid);
      form.elements[name].setAttribute('aria-invalid', String(invalid));
    }
  };

  const validate = () => {
    const get = (n) => (form.elements[n]?.value || '').trim();
    const errors = [];
    const name = get('name');
    const contact = get('contact');
    const need = get('need');

    markInvalid('name', !name);
    markInvalid('contact', !contact);
    markInvalid('need', need.length < 6);

    if (!name) errors.push({ name: 'name', msg: '请填写称呼' });
    if (!contact) errors.push({ name: 'contact', msg: '请留下一种联系方式' });
    if (need.length < 6) errors.push({ name: 'need', msg: '请至少填写 6 个字' });
    return errors;
  };

  if (form) {
    form.addEventListener('input', (e) => {
      const wrap = e.target.closest('.field');
      if (wrap && wrap.dataset.invalid === 'true' && e.target.value.trim()) {
        markInvalid(e.target.name, e.target.name === 'need' && e.target.value.trim().length < 6);
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!result) return;
      result.dataset.state = '';
      result.textContent = '';

      const errors = validate();
      if (errors.length) {
        const first = fieldWrap(errors[0].name)?.querySelector('input, textarea');
        if (first) first.focus();
        result.dataset.state = 'error';
        result.textContent = errors[0].msg;
        return;
      }

      const payload = {
        name: form.elements.name.value.trim(),
        contact: form.elements.contact.value.trim(),
        company: form.elements.company.value.trim(),
        need: form.elements.need.value.trim(),
        budget: form.elements.budget.value,
        deadline: form.elements.deadline.value.trim(),
        productType: hidden.productType?.value || '待确认',
        skill: hidden.skill?.value || '',
        workId: hidden.workId?.value || '',
        source: hidden.source?.value || 'contact-form',
        website: form.elements.website?.value || '',
        utm,
      };

      const original = submitBtn.textContent;
      submitBtn.textContent = '提交中…';
      submitBtn.classList.add('is-busy');
      submitBtn.disabled = true;

      try {
        const res = await fetch('/api/leads', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '提交失败，请稍后再试');

        result.dataset.state = 'ok';
        result.innerHTML = `已收到，线索编号 <code>${esc(data.id)}</code>。我们会通过 <b>${esc(payload.contact)}</b> 人工联系你确认范围与报价，这一步不产生费用。`;
        form.reset();
        $('.form__optional').open = false;
        setContext({});
        if (contextBar) contextBar.dataset.on = 'false';
        if (hidden.source) hidden.source.value = 'contact-form';
      } catch (err) {
        result.dataset.state = 'error';
        result.textContent = err.message || '提交失败，请稍后再试，或稍后用同一联系方式再来一次。';
      } finally {
        submitBtn.textContent = original;
        submitBtn.classList.remove('is-busy');
        submitBtn.disabled = false;
      }
    });
  }
})();
