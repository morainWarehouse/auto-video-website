/* AI 视频工坊 · SKILL STUDIO 2026-12-30 改版交互
   数据来自 assets/works-data.js（原 /api/public/works 的 9 条样片，id / url / posterUrl 保留）
   本地预览（localhost / 127.0.0.1 / file: / ?preview）下：表单与查询只做校验，不向线上发送任何请求 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var works = (window.STUDIO_WORKS && window.STUDIO_WORKS.items) || [];
  var byId = {};
  works.forEach(function (w) { byId[w.id] = w; });
  var IS_LOCAL = location.protocol === 'file:' || ['localhost', '127.0.0.1', '::1', '[::1]'].indexOf(location.hostname) !== -1 || new URLSearchParams(location.search).has('preview');

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function durToSec(str) {
    var p = String(str || '0:00').split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + (p[1] || 0);
  }
  function fmtSec(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return pad2(m) + ':' + pad2(sec);
  }
  function workTitle(w) { return (w.shortTitle || w.title) + (w.sub ? ' ' + w.sub : ''); }
  function workType(w) { return w.kind === 'flow' ? '自动化流程' : '成品视频'; }
  function scrollToEl(el) {
    if (!el) return;
    var y = el.getBoundingClientRect().top + window.pageYOffset - 70;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }
  function lockScroll(on) { document.documentElement.style.overflow = on ? 'hidden' : ''; }

  /* ---------------- 顶栏 / 菜单 / 滚动进度 / 导航高亮 ---------------- */
  var menu = $('#mobileMenu');
  if (menu) {
    $('#menuToggle').addEventListener('click', function () { menu.showModal(); lockScroll(true); });
    $$('[data-menu-close]', menu).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var href = a.getAttribute('href') || '';
        if (href.charAt(0) === '#') e.preventDefault();
        menu.close(); lockScroll(false);
        if (href.charAt(0) === '#') setTimeout(function () { scrollToEl($(href)); }, 30);
      });
    });
    menu.addEventListener('close', function () { lockScroll(false); });
  }
  var readBar = $('#readBar');
  var navLinks = $$('.nav a[data-nav]');
  var sections = navLinks.map(function (a) { return document.getElementById(a.dataset.nav); }).filter(Boolean);
  function onScroll() {
    var doc = document.documentElement;
    var max = Math.max(1, doc.scrollHeight - window.innerHeight);
    if (readBar) readBar.style.width = Math.min(100, Math.max(0, (window.pageYOffset / max) * 100)) + '%';
    var pos = window.pageYOffset + 110, active = '';
    sections.forEach(function (s) { if (s.offsetTop <= pos) active = s.id; });
    navLinks.forEach(function (a) { if (a.dataset.nav === active) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- 样片筛选 GR05–GR08 ---------------- */
  var caseGroup = $('#caseGroup'), reelGroup = $('#reelGroup'), worksSummary = $('#worksSummary');
  $$('[data-filter]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var f = btn.dataset.filter;
      $$('[data-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      caseGroup.hidden = false;
      reelGroup.hidden = f === 'cases';
      worksSummary.textContent = f === 'cases'
        ? '正在查看用户案例 3 条；另有 6 条其他样片，合计 9 条。'
        : '本段 6 条，另有 3 条用户案例，合计 9 条。';
    });
  });

  /* ---------------- 播放器 G09–G14 ---------------- */
  var player = $('#playerDialog'), video = $('#playerVideo'), stage = $('#playerStage');
  var pPoster = $('#playerPoster'), pPosterImg = $('#playerPosterImg'), pMissing = $('#playerMissing');
  var pLoading = $('#playerLoading'), pFailed = $('#playerFailed'), pFailedDesc = $('#playerFailedDesc');
  var pStart = $('#playerStart'), pRetry = $('#playerRetry'), pMissingPlay = $('#playerMissingPlay');
  var pIndex = $('#playerIndex'), pTimeLabel = $('#playerTimeLabel');
  var currentWork = null, loadTimer = null, loadStart = 0, playbackStarted = false;

  function resetPlayerUI() {
    clearTimeout(loadTimer);
    if (pPosterImg) pPosterImg.hidden = false;
    if (pPoster) pPoster.style.display = '';
    if (pMissing) pMissing.classList.remove('show');
    if (pLoading) pLoading.classList.remove('show');
    if (pFailed) pFailed.classList.remove('show');
    video.pause();
    video.removeAttribute('src');
    try { video.load(); } catch (e) {}
    video.preload = 'none';
    playbackStarted = false;
  }
  function fillPlayer(w) {
    currentWork = w;
    pIndex.textContent = pad2(w.order || 1) + ' / ' + pad2(works.length);
    pTimeLabel.textContent = '00:00 / ' + w.duration;
    $('#playerTitle').textContent = workTitle(w);
    $('#playerPosterTitle').textContent = workTitle(w);
    var kicker = w.interactive ? '用户案例 / 展览导赏 / 上海美术馆' : (w.group === 'case' ? '用户案例 / ' + w.category : w.category + (w.kind === 'flow' ? ' / 仅供流程演示' : ''));
    $('#playerKicker').textContent = kicker;
    $('#playerDesc').textContent = w.description;
    $('#playerPosterImg').alt = w.posterAlt || workTitle(w);
    $('#playerDocent').hidden = !w.interactive;
    $('#playerAsk').textContent = w.kind === 'flow' ? '咨询流程搭建' : '咨询同款制作';
    pFailedDesc.textContent = '请检查网络后再试，或先咨询同款制作。';
    if (w.poster) {
      pPosterImg.src = w.poster;
    } else {
      pPosterImg.hidden = true; pMissing.classList.add('show');
    }
  }
  pPosterImg.addEventListener('error', function () {
    if (!currentWork) return;
    pPosterImg.hidden = true;
    pMissing.classList.add('show');
  });
  function showFailed(msg) {
    clearTimeout(loadTimer);
    pLoading.classList.remove('show');
    pFailed.classList.add('show');
    if (msg) pFailedDesc.textContent = msg;
  }
  function startPlayback() {
    if (!currentWork) return;
    clearTimeout(loadTimer);
    pFailed.classList.remove('show');
    pLoading.classList.add('show');
    pPoster.style.display = 'none';
    pMissing.classList.remove('show');
    playbackStarted = false;
    loadStart = Date.now();
    var url = currentWork.url + (currentWork.url.indexOf('?') === -1 ? '?' : '&') + 'play=' + Date.now();
    try { video.pause(); } catch (e) {}
    video.preload = 'auto';
    video.src = url;
    try { video.load(); } catch (e) {}
    var pr = video.play();
    if (pr && pr.catch) pr.catch(function () { /* error event 或超时统一处理 */ });
    loadTimer = setTimeout(function () {
      if (!playbackStarted && currentWork) showFailed('加载超时，请检查网络后重新加载。');
    }, 15000);
  }
  video.addEventListener('loadedmetadata', function () {
    if (currentWork && isFinite(video.duration) && video.duration > 0) {
      pTimeLabel.textContent = fmtSec(video.currentTime) + ' / ' + fmtSec(Math.round(video.duration));
    }
  });
  video.addEventListener('playing', function () {
    playbackStarted = true; clearTimeout(loadTimer);
    pLoading.classList.remove('show'); pFailed.classList.remove('show');
  });
  video.addEventListener('canplay', function () {
    if (playbackStarted || video.readyState >= 2) pLoading.classList.remove('show');
  });
  video.addEventListener('timeupdate', function () {
    if (!currentWork) return;
    var total = isFinite(video.duration) && video.duration > 0 ? fmtSec(Math.round(video.duration)) : currentWork.duration;
    pTimeLabel.textContent = fmtSec(video.currentTime) + ' / ' + total;
  });
  video.addEventListener('error', function () {
    if (!currentWork || !video.getAttribute('src')) return;
    showFailed();
  });
  video.addEventListener('stalled', function () {
    if (currentWork && !playbackStarted) loadStart = loadStart; // 交由超时兜底
  });

  function openPlayer(id) {
    var w = byId[id]; if (!w) return;
    resetPlayerUI();
    fillPlayer(w);
    if (!player.open) player.showModal();
    lockScroll(true);
    // 焦点落在播放按钮，键盘可直接回车播放
    setTimeout(function () { try { pStart.focus({ preventScroll: true }); } catch (e) {} }, 30);
  }
  player.addEventListener('close', function () {
    resetPlayerUI(); currentWork = null; lockScroll(false);
  });
  player.addEventListener('cancel', function (e) { e.preventDefault(); player.close(); });
  pStart.addEventListener('click', startPlayback);
  pMissingPlay.addEventListener('click', startPlayback);
  pRetry.addEventListener('click', startPlayback);
  $('#playerBack').addEventListener('click', function () {
    player.close();
    setTimeout(function () { scrollToEl($('#works')); }, 30);
  });
  $('#playerAsk').addEventListener('click', function () {
    var w = currentWork; if (!w) return;
    player.close();
    setTimeout(function () { inquireWork(w.id, workType(w)); }, 30);
  });
  $('#playerFailAsk').addEventListener('click', function () {
    var w = currentWork; if (!w) return;
    player.close();
    setTimeout(function () { inquireWork(w.id, workType(w)); }, 30);
  });
  $('#playerDocent').addEventListener('click', function () {
    var w = currentWork;
    player.close();
    if (w && w.interactive) setTimeout(openDocent, 30);
  });
  $('#playerPickSkill').addEventListener('click', function () {
    var w = currentWork;
    player.close();
    setTimeout(function () {
      if (w) { lastReference = { work: w, type: workType(w) }; setChecks([]); }
      scrollToEl($('#skills'));
      toast('选一个环节，可保留这条参考片号。');
    }, 30);
  });

  $$('[data-play-work]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      openPlayer(el.dataset.playWork);
    });
  });

  /* ---------------- 互动看展 G15/G16 ---------------- */
  var docent = $('#docentDialog');
  var SPOTS = {
    1: { name: '衣箱', text: '胡桃木色的旧衣箱托住整件装置，箱扣和提手还保留着旅行的痕迹。它把“远行”的记忆压在地面上，也给上方的机械鸟一个起点。' },
    2: { name: '细线', text: '从机械核心向两侧垂落的细线，在展厅灯光下时隐时现。它们把双翼牵在一起，也让静止的装置看起来像正被轻轻提起。' },
    3: { name: '双翼', text: '两侧铜色翼片像鸟张开翅膀，一高一低，仿佛正要离开衣箱。影片用运镜把这份“将飞未飞”的瞬间补成一段情景演绎。' }
  };
  function setSpot(n) {
    n = String(n);
    if (!SPOTS[n]) return;
    $$('[data-spot]', docent).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.spot === n)); });
    $('#docentCopy').innerHTML = '<h3>' + n + ' · ' + SPOTS[n].name + '</h3><p>' + SPOTS[n].text + '</p>';
  }
  function resetDocent() {
    setSpot(1);
    var photo = $('#exhibitPhoto'); photo.classList.remove('zoom');
    var slow = $('#docentSlow'); slow.setAttribute('aria-pressed', 'false');
    $('#quizAns').textContent = '';
    $$('[data-quiz]', docent).forEach(function (b) { b.classList.remove('on'); });
    stopSpeech();
  }
  function openDocent() {
    resetDocent();
    if (!docent.open) docent.showModal();
    lockScroll(true);
  }
  $$('[data-open-docent]').forEach(function (el) { el.addEventListener('click', openDocent); });
  $$('[data-spot]', docent).forEach(function (b) { b.addEventListener('click', function () { setSpot(b.dataset.spot); }); });
  docent.addEventListener('close', function () { stopSpeech(); lockScroll(false); var _ph = $('#exhibitPhoto'); if (_ph) _ph.classList.remove('zoom'); var _sl = $('#docentSlow'); if (_sl) _sl.setAttribute('aria-pressed', 'false'); });
  docent.addEventListener('cancel', function (e) { e.preventDefault(); docent.close(); });
  $('#docentSlow').addEventListener('click', function () {
    var on = !$('#exhibitPhoto').classList.contains('zoom');
    $('#exhibitPhoto').classList.toggle('zoom', on);
    this.setAttribute('aria-pressed', String(on));
  });
  var readBtn = $('#docentRead'), speaking = false;
  function stopSpeech() {
    speaking = false;
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    if (readBtn) { readBtn.textContent = '听完整讲解'; readBtn.setAttribute('aria-pressed', 'false'); }
  }
  readBtn.addEventListener('click', function () {
    if (speaking) { stopSpeech(); return; }
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      toast('当前浏览器不支持朗读，请直接阅读文字讲解。');
      return;
    }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    var text = '旧衣箱上的机械鸟。' + [1, 2, 3].map(function (n) { return SPOTS[n].name + '。' + SPOTS[n].text; }).join('');
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN'; u.rate = 0.95; u.pitch = 1.02;
    u.onend = function () { stopSpeech(); };
    u.onerror = function () { stopSpeech(); };
    speaking = true;
    readBtn.textContent = '停止讲解'; readBtn.setAttribute('aria-pressed', 'true');
    window.speechSynthesis.speak(u);
    toast('开始朗读讲解（内容为看展示意文案）。');
  });
  $$('[data-quiz]', docent).forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-quiz]', docent).forEach(function (x) { x.classList.toggle('on', x === b); });
      $('#quizAns').textContent = b.dataset.quiz === 'left'
        ? '答对了：原照中左侧翼尖更低，右侧翼尖更高。'
        : '再看一眼：原照中左侧翼尖更低，右边更高。';
    });
  });

  /* ---------------- 技能库 G19–G24 / G35–G36 ---------------- */
  var SKILLS = {
    '拆片分析': {
      lead: '把一条片拆开看，记下镜头和声音为什么有效。',
      provide: '一段成片或片段、目标平台与想解决的问题。',
      deliver: '镜头与声音笔记：按时码标注景别、节奏、人声与环境声。',
      extra: '适合先理解样片结构，再决定要不要做同款。'
    },
    '剧情编剧': {
      lead: '把想法写成能拍的分场剧本与对白。',
      provide: '故事梗概、人物关系或真实事件的事实清单。',
      deliver: '分场剧本与对白，标注每场目标与情绪转折。',
      extra: '可结合下方分镜示意，了解文字如何落到画面。'
    },
    '导演分镜与制作': {
      lead: '把剧本拆成一个个可执行的镜头。',
      provide: '剧本或需求说明、可用场景与素材。',
      deliver: '镜头表与拍摄提示，必要时附分镜示意。',
      extra: '分镜示意不附片；实际拍摄条件需人工确认。'
    },
    '后期剪辑与审片': {
      lead: '只修一处剪点，或完成剪辑、混音和字幕。',
      provide: '素材或现有成片、目标规格。修剪点时附时间线和想听清的那句原话。',
      deliver: '按需交成片或审片记录，写明问题时码和未验项。',
      extra: '声画同版验收后，再做发布预检。',
      cut: true
    },
    '发布与运营': {
      lead: '发布前逐项预检，留下可核对回执。',
      provide: '成片、目标平台与账号情况。',
      deliver: '投稿预检与回执：检查标题、封面、规格与发布前缺口。',
      extra: '换号、定时、付费生成和发布需另行授权；请勿提供密码或验证码。'
    },
    '电脑与浏览器操作': {
      lead: '把重复的电脑与浏览器步骤核对清楚并留痕。',
      provide: '要核对的目标步骤、现有工程文件与工具。',
      deliver: '核对与操作记录，写明做了什么、结果与未验项。',
      extra: '仅做约定范围内的操作；不代填密码或验证码。'
    }
  };
  var selected = [];
  var reference = null, lastReference = null;
  var skillBoxes = $$('#skillList [data-skill]');
  function checkedSkills() { return skillBoxes.filter(function (b) { return b.checked; }).map(function (b) { return b.dataset.skill; }); }
  function setChecks(names) {
    skillBoxes.forEach(function (b) { b.checked = names.indexOf(b.dataset.skill) !== -1; });
    selected = checkedSkills();
  }
  function numCN(n) { return n === 2 ? '两' : String(n); }

  function renderSkills(notice) {
    var n = selected.length;
    var status = '已选 0 项 · 不附片号';
    var hint = '可先勾选一个环节。单项可保留参考片号；多选或整套不附片。';
    if (n === 1) {
      status = reference ? '已选 1 项 · 保留参考片' : '已选 1 项';
      hint = '一次代办交本次成果，技能定制另交说明和样例。';
    } else if (n >= 2 && n < 6) {
      status = '已选 ' + n + ' 项 · 不附片号';
      hint = '已选' + numCN(n) + '项，按流程咨询，不附参考片号。需要带片时，请改选一个环节。' + (notice === 'dropped' ? '原参考片已放下。' : '') + '将一起确认交付物和' + (n === 2 ? '两个环节' : n + ' 个环节') + '的衔接方式。';
    } else if (n === 6) {
      status = '整套 6 项 · 不附片号';
      hint = '已选整套六项，按流程咨询，不附参考片号。将一起确认六项交付物与各环节的衔接方式。' + (notice === 'dropped' ? '原参考片已放下。' : '');
    }
    if (n === 1 && notice === 'restored') hint += '已恢复参考片号。';
    $('#skillStatus').textContent = status;
    $('#skillHint').textContent = hint;
    var refNote = $('#skillRefHiddenNote');
    if (n === 1 && reference) {
      refNote.hidden = false;
      refNote.textContent = '参考片：' + workTitle(reference.work) + '（' + reference.work.id + '）';
    } else {
      refNote.hidden = true; refNote.textContent = '';
    }
    $('#skillCta').textContent = n === 0 ? '咨询所选 0 项' : '咨询所选 ' + n + ' 项';
    $('#skillCta').disabled = n === 0;
    $('#skillClear').hidden = n === 0;
  }

  function onSkillChange() {
    selected = checkedSkills();
    var notice = '';
    var n = selected.length;
    if (n >= 2 && reference) {
      lastReference = reference; reference = null; notice = 'dropped';
    } else if (n === 1 && !reference && lastReference) {
      reference = lastReference; notice = 'restored';
    } else if (n === 0) {
      /* 保留 lastReference，方便重新选回一项时恢复 */
    }
    renderSkills(notice);
    if (n === 1) {
      syncSkillContext();
    } else if (n >= 2) {
      syncSkillContext();
    } else {
      // 0 项：回到未选状态，不覆盖用户从卡片带来的成品/流程咨询
      syncSkillContext();
    }
  }
  skillBoxes.forEach(function (b) { b.addEventListener('change', onSkillChange); });

  function skillContext() {
    var n = selected.length;
    if (n === 0) {
      if (reference) return { type: workType(reference.work), skill: '', workId: reference.work.id, note: '咨询同款制作。选单项可保留这条参考片号。' };
      return null;
    }
    if (n === 1) return { type: '单项 Skill', skill: selected[0], workId: reference ? reference.work.id : '', note: reference ? '带片咨询这一项：保留参考片号。' : '一次代办交本次成果，技能定制另交说明和样例。' };
    if (n === 6) return { type: '整套流程', skill: selected.join('、'), workId: '', note: '整套 6 项，不附参考片号。将一起确认六项交付物与各环节的衔接方式。' };
    return { type: '自动化流程', skill: selected.join('、'), workId: '', note: '已选' + numCN(n) + '项，按流程咨询，不附参考片号。将一起确认交付物和' + (n === 2 ? '两个环节' : n + ' 个环节') + '的衔接方式。' };
  }
  function syncSkillContext() {
    var sc = skillContext();
    if (!sc) { clearContextDOM(); return; }
    setInquiry(sc.type, sc.skill, sc.workId, sc.note, false, 'skills');
  }

  $('#skillClear').addEventListener('click', function () {
    setChecks([]); selected = []; reference = null; lastReference = null;
    renderSkills(); clearContextDOM(); toast('已清除选择。');
  });
  $('#skillCta').addEventListener('click', function () {
    if (!selected.length) return;
    var sc = skillContext(); if (!sc) return;
    setInquiry(sc.type, sc.skill, sc.workId, sc.note, true, 'skills');
    scrollToEl($('#contact'));
    setTimeout(function () { var f = $('#f-need'); if (f && !f.value) { try { f.focus({ preventScroll: true }); } catch (e) {} } }, 450);
  });

  $$('[data-pick-skill]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var name = btn.dataset.pickSkill;
      var box = skillBoxes.filter(function (b) { return b.dataset.skill === name; })[0];
      if (!box) return;
      box.checked = !box.checked;
      onSkillChange();
      scrollToEl($('#skills'));
      toast(box.checked ? '已加入「' + name + '」' : '已移除「' + name + '」');
    });
  });
  $('[data-guide-consult]').addEventListener('click', function () {
    setChecks(['拆片分析', '剧情编剧', '导演分镜与制作', '后期剪辑与审片']);
    onSkillChange();
    scrollToEl($('#skills'));
    toast('已按分镜示意选中 4 个环节，不附片号。');
  });

  /* 技能详情 */
  var skillDialog = $('#skillDialog'), skillDialogSkill = '后期剪辑与审片';
  function openSkillDetail(name) {
    var d = SKILLS[name]; if (!d) return;
    skillDialogSkill = name;
    $('#skillDialogCrumb').textContent = name;
    $('#skillDialogTitle').textContent = name;
    $('#skillDialogLead').textContent = d.lead;
    $('#skillDialogProvide').textContent = d.provide;
    $('#skillDialogDeliver').textContent = d.deliver;
    $('#skillDialogExtra').textContent = d.extra;
    $('#cutDemo').hidden = !d.cut;
    var refTitle = $('#skillDialogRefTitle'), refNote = $('#skillDialogRefNote');
    if (reference) {
      $('#refDemo').hidden = false;
      refTitle.textContent = workTitle(reference.work) + ' · ' + reference.work.id;
      refNote.textContent = '带片咨询这一项时，会在需求中保留这条参考片号；多选或整套不附片。';
      $('#skillDialogAsk').textContent = '带片咨询这一项';
    } else {
      $('#refDemo').hidden = true;
      $('#skillDialogAsk').textContent = '咨询这一项';
    }
    var isChecked = checkedSkills().indexOf(name) !== -1;
    $('#skillDialogToggle').textContent = isChecked ? '查看已选组合' : '加入多选组合';
    if (!skillDialog.open) skillDialog.showModal();
    lockScroll(true);
  }
  skillDialog.addEventListener('close', function () { lockScroll(false); });
  skillDialog.addEventListener('cancel', function (e) { e.preventDefault(); skillDialog.close(); });
  $$('[data-skill-detail]').forEach(function (b) { b.addEventListener('click', function () { openSkillDetail(b.dataset.skillDetail); }); });
  $('#skillDialogAsk').addEventListener('click', function () {
    var name = skillDialogSkill;
    setChecks([name]);
    selected = [name];
    if (lastReference) reference = lastReference;
    renderSkills();
    skillDialog.close();
    var sc = skillContext();
    if (sc) {
      setInquiry(sc.type, sc.skill, sc.workId, sc.note, true, 'skill-detail');
      scrollToEl($('#contact'));
      if (!reference) toast('已选择「' + name + '」。选样片可保留参考片号。');
      else toast('已选择「' + name + '」，保留参考片号。');
    }
  });
  $('#skillDialogToggle').addEventListener('click', function () {
    var name = skillDialogSkill;
    var box = skillBoxes.filter(function (b) { return b.dataset.skill === name; })[0];
    if (box) box.checked = true;
    onSkillChange();
    skillDialog.close();
    scrollToEl($('#skills'));
    toast('已加入技能库，可继续多选；多选不附片号。');
  });

  /* ---------------- 咨询上下文与表单 ---------------- */
  var form = $('#inquiryForm'), ctxBar = $('#ctxBar'), ctxType = $('#ctxType'), ctxTitle = $('#ctxTitle'), ctxCode = $('#ctxCode'), ctxNote = $('#ctxNote');
  var ctxPickSkill = $('#ctxPickSkill'), ctxDelivery = $('#ctxDelivery'), ctxDeliveryLabel = $('#ctxDeliveryLabel'), ctxClear = $('#ctxClear');
  var hidden = {
    productType: form.elements.productType,
    skill: form.elements.skill,
    workId: form.elements.workId,
    deliveryMode: form.elements.deliveryMode,
    source: form.elements.source
  };
  var deliveryMode = '';
  function clearContextDOM() {
    ctxBar.hidden = true;
    hidden.productType.value = '待确认'; hidden.skill.value = ''; hidden.workId.value = ''; hidden.source.value = 'contact-form';
    deliveryMode = ''; hidden.deliveryMode.value = '';
    ctxDeliveryLabel.hidden = true; ctxDeliveryLabel.textContent = '';
  }
  function setInquiry(type, skill, workId, note, keepDelivery, source) {
    var w = workId ? byId[workId] : null;
    hidden.productType.value = type || '待确认';
    hidden.skill.value = skill || '';
    hidden.workId.value = w ? w.id : '';
    hidden.source.value = source || 'contact';
    ctxBar.hidden = false;
    var showPick = false, showDelivery = false;
    if (type === '单项 Skill') {
      ctxType.textContent = w ? '单项服务 · ' + skill : '单项服务';
      ctxTitle.textContent = w ? workTitle(w) : skill;
      ctxCode.hidden = !w; ctxCode.textContent = w ? w.id + ' · ' + w.duration + ' · 带片咨询这一项' : '';
      ctxNote.textContent = note || '';
      showDelivery = true;
      if (!keepDelivery && !deliveryMode) { deliveryMode = ''; hidden.deliveryMode.value = ''; }
    } else if (type === '自动化流程') {
      var names = (skill || '').split('、').filter(Boolean);
      if (w) {
        ctxType.textContent = '自动化流程';
        ctxTitle.textContent = workTitle(w);
        ctxCode.hidden = false; ctxCode.textContent = w.id + ' · ' + w.duration + ' · 流程实录';
        ctxNote.textContent = note || '咨询流程搭建。带这条片选单项可保留这条参考片号；多选或整套不附片号。';
        showPick = true;
      } else {
        ctxType.textContent = '自动化流程 · 已选 ' + names.length + ' 项';
        ctxTitle.textContent = names.join(' × ');
        ctxCode.hidden = false; ctxCode.textContent = '不附参考片号';
        ctxNote.textContent = note || '';
      }
    } else if (type === '整套流程') {
      ctxType.textContent = '整套流程 · 6 项';
      ctxTitle.textContent = (skill || '').split('、').join(' × ');
      ctxCode.hidden = false; ctxCode.textContent = '不附参考片号';
      ctxNote.textContent = note || '';
    } else if (w) {
      ctxType.textContent = type || '成品视频';
      ctxTitle.textContent = workTitle(w);
      ctxCode.hidden = false; ctxCode.textContent = w.id + ' · ' + w.duration;
      ctxNote.textContent = note || (type === '自动化流程' ? '咨询流程搭建。' : '咨询同款制作。');
      showPick = true;
    } else {
      ctxType.textContent = type || '待确认';
      ctxTitle.textContent = type === '成品视频' ? '成品视频制作' : type === '自动化流程' ? '自动化流程搭建' : '还没确定，先沟通';
      ctxCode.hidden = true; ctxCode.textContent = '';
      ctxNote.textContent = note || '先用几句话描述目标、素材和期限，我们会人工联系确认范围。';
    }
    ctxPickSkill.hidden = !showPick;
    ctxDelivery.hidden = !showDelivery;
    ctxClear.textContent = w ? '清除参考' : '清除选择';
    if (!showDelivery) {
      deliveryMode = ''; hidden.deliveryMode.value = '';
      ctxDeliveryLabel.hidden = true; ctxDeliveryLabel.textContent = '';
    } else if (deliveryMode) {
      ctxDeliveryLabel.hidden = false; ctxDeliveryLabel.textContent = '交付方式：' + deliveryMode;
    } else {
      ctxDeliveryLabel.hidden = true; ctxDeliveryLabel.textContent = '';
    }
  }
  function inquireWork(id, type) {
    var w = byId[id]; if (!w) return;
    type = type || workType(w);
    lastReference = { work: w, type: type };
    reference = lastReference;
    setChecks([]); selected = [];
    renderSkills();
    deliveryMode = ''; hidden.deliveryMode.value = '';
    var note = type === '自动化流程' ? '咨询流程搭建。带这条片选单项可保留这条参考片号；多选或整套不附片号。' : '咨询同款制作。带这条片选单项可保留这条参考片号。';
    setInquiry(type, '', w.id, note, false, 'work-card');
    scrollToEl($('#contact'));
    toast('已带上参考片，补充需求即可。');
  }
  $$('[data-inquire-work]').forEach(function (b) {
    b.addEventListener('click', function () { inquireWork(b.dataset.inquireWork, b.dataset.type || undefined); });
  });
  $$('[data-inquire-type]').forEach(function (b) {
    b.addEventListener('click', function () {
      var type = b.dataset.inquireType || '待确认';
      reference = null; lastReference = null; deliveryMode = ''; hidden.deliveryMode.value = '';
      setChecks([]); selected = [];
      renderSkills();
      setInquiry(type, '', '', '', false, 'service-card');
      scrollToEl($('#contact'));
      if (type === '待确认') { try { $('#f-need').focus({ preventScroll: true }); } catch (e) {} }
    });
  });
  ctxClear.addEventListener('click', function () {
    reference = null; lastReference = null;
    setChecks([]); selected = [];
    renderSkills(); clearContextDOM();
    toast('已清除参考与选择。');
  });
  ctxPickSkill.addEventListener('click', function () {
    scrollToEl($('#skills'));
    toast('选一个环节，可保留这条参考片号。');
  });

  /* 交付方式 G44 */
  var deliveryDialog = $('#deliveryDialog');
  function openDelivery() {
    var crumb = [];
    if (selected.length === 1) crumb.push(selected[0]);
    if (reference) crumb.push(workTitle(reference.work));
    $('#deliveryCrumb').textContent = crumb.join(' · ') || '先沟通也可以';
    $$('input[name="deliveryChoice"]', deliveryDialog).forEach(function (r) {
      r.checked = r.value === (deliveryMode || '还没确定，先沟通');
    });
    if (!deliveryDialog.open) deliveryDialog.showModal();
    lockScroll(true);
  }
  ctxDelivery.addEventListener('click', openDelivery);
  deliveryDialog.addEventListener('close', function () { lockScroll(false); });
  deliveryDialog.addEventListener('cancel', function (e) { e.preventDefault(); deliveryDialog.close(); });
  $('#deliveryConfirm').addEventListener('click', function () {
    var checked = $('input[name="deliveryChoice"]:checked', deliveryDialog);
    deliveryMode = checked ? checked.value : '还没确定，先沟通';
    hidden.deliveryMode.value = deliveryMode;
    ctxDeliveryLabel.hidden = false; ctxDeliveryLabel.textContent = '交付方式：' + deliveryMode;
    deliveryDialog.close();
    toast('已记录交付方式，未提交需求。');
  });

  /* ---------------- 本地校验与提交 G45 ---------------- */
  var result = $('#studioResult'), submitBtn = $('#studioSubmit');
  var fields = {
    name: { input: $('#f-name'), err: $('#errName') },
    contact: { input: $('#f-contact'), err: $('#errContact') },
    need: { input: $('#f-need'), err: $('#errNeed') }
  };
  function mark(f, invalid) {
    f.input.setAttribute('aria-invalid', String(invalid));
    f.err.classList.toggle('show', invalid);
  }
  function validate() {
    var errors = [];
    var name = fields.name.input.value.trim();
    var contact = fields.contact.input.value.trim();
    var need = fields.need.input.value.trim();
    var badName = !name, badContact = !contact, badNeed = need.length < 6;
    mark(fields.name, badName); mark(fields.contact, badContact); mark(fields.need, badNeed);
    if (badName) errors.push({ field: 'name', msg: '请填写称呼。' });
    if (badContact) errors.push({ field: 'contact', msg: '请填写联系方式。' });
    if (badNeed) errors.push({ field: 'need', msg: '请至少填写 6 个字。' });
    return errors;
  }
  Object.keys(fields).forEach(function (k) {
    fields[k].input.addEventListener('input', function () {
      var f = fields[k];
      if (f.input.getAttribute('aria-invalid') === 'true') {
        var ok = k === 'need' ? f.input.value.trim().length >= 6 : f.input.value.trim().length > 0;
        if (ok) mark(f, false);
      }
      if (result.classList.contains('show') && result.dataset.state === 'error') {
        result.classList.remove('show'); result.dataset.state = '';
      }
    });
  });
  function showResult(state, html) {
    result.dataset.state = state;
    result.innerHTML = html;
    result.classList.add('show');
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    result.classList.remove('show'); result.dataset.state = ''; result.textContent = '';
    var errors = validate();
    if (errors.length) {
      showResult('error', errors.map(function (x) { return x.msg; }).join(' '));
      fields[errors[0].field].input.focus();
      return;
    }
    var payload = {
      name: fields.name.input.value.trim(),
      contact: fields.contact.input.value.trim(),
      company: form.elements.company.value.trim(),
      need: fields.need.input.value.trim(),
      budget: form.elements.budget.value,
      deadline: form.elements.deadline.value.trim(),
      productType: hidden.productType.value || '待确认',
      skill: hidden.skill.value || '',
      deliveryMode: hidden.deliveryMode.value || '',
      workId: hidden.workId.value || '',
      source: hidden.source.value || 'contact-form',
      website: form.elements.website.value || '',
      utm: ''
    };
    if (IS_LOCAL) {
      showResult('local', '<strong>本地预演：</strong>表单校验通过，没有发送到线上，也没有生成线索编号。' + (payload.workId ? ' 参考片号：' + payload.workId + '。' : ''));
      return;
    }
    var original = submitBtn.textContent;
    submitBtn.disabled = true; submitBtn.textContent = '提交中…';
    fetch('/api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (data) { if (!res.ok) throw new Error(data.error || '提交失败，请稍后再试'); return data; }); })
      .then(function (data) {
        function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
        showResult('ok', '已收到，线索编号 <code>' + esc(data.id) + '</code>。我们会通过 <b>' + esc(payload.contact) + '</b> 人工联系你确认范围与报价，这一步不产生费用。');
        form.reset(); clearContextDOM(); reference = null; lastReference = null; setChecks([]); selected = []; renderSkills();
      })
      .catch(function (err) {
        showResult('error', (err && err.message) || '提交失败，请稍后再试，或稍后用同一联系方式再来一次。');
      })
      .then(function () {
        submitBtn.disabled = false; submitBtn.textContent = original;
      });
  });

  /* 初始状态 */
  renderSkills();
  if (location.hash === '#options') {
    var opt = $('#options'); if (opt) { opt.open = true; }
  }
})();