/* 运营后台 — 七牛媒体库 */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const list = $('[data-media-list]');
  const state = $('[data-media-state]');
  const form = $('[data-media-form]');
  let managedUpload = false;
  let items = [];
  const progress = $('[data-upload-progress]');
  const submit = $('[data-submit]');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (msg, error = false) => {
    const el = $('[data-toast]'); el.textContent = msg; el.dataset.kind = error ? 'error' : 'ok'; el.dataset.on = 'true';
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.dataset.on = 'false'; }, 3200);
  };
  const request = async (url, options = {}) => {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
  };
  const authMessage = (status) => status === 401 ? '需要管理员凭证，请登录后台。' : status === 403 ? '后台仅允许本机访问，请在服务器配置管理员账号。' : `服务端返回 ${status}`;
  async function load() {
    state.hidden = false; state.textContent = '正在读取媒体库…'; list.innerHTML = '';
    try {
      const data = await request('/api/media');
      items = data.items;
      managedUpload = data.ecs || data.kodo;
      if (managedUpload) {
        form.elements.video.accept = 'video/mp4';
        form.elements.poster.accept = 'image/jpeg,image/png';
      }
      $('[data-storage-status]').textContent = data.kodo ? '七牛私有空间 · MP4 ≤ 200 MB · JPG / PNG ≤ 10 MB · 下架保留原文件' : data.ecs ? '阿里云 ECS 云盘 · MP4 ≤ 200 MB · JPG / PNG ≤ 10 MB · 下架保留原文件' : data.configured ? `存储已连接：${data.bucket} / ${data.prefix} · 私有空间` : '尚未配置七牛凭证。请在服务器 .env 中设置 QINIU_AK、QINIU_SK、QINIU_DOMAIN。';
      $('[data-auth-mode]').textContent = '管理员验证通过'; $('[data-auth-mode]').dataset.warn = 'false';
      $('[data-media-count]').textContent = `${data.items.length} 个作品 · ${data.bucket}`;
      if (!data.configured) { form.querySelectorAll('input,select,button').forEach((el) => { el.disabled = true; }); }
      if (!data.items.length) { state.textContent = data.configured ? '媒体库还是空的，可先上传草稿，预览后再发布。' : '媒体库尚无作品，完成七牛配置后即可上传。'; return; }
      state.hidden = true;
      list.innerHTML = data.items.map((item) => `
        <article class="media-admin-card" data-id="${esc(item.id)}">
          <div class="media-admin-card__preview">${item.posterUrl ? `<img src="${esc(item.posterUrl)}" alt="${esc(item.title)}封面">` : `<video src="${esc(item.url)}#t=0.1" preload="metadata" muted playsinline></video>`}</div>
          <div class="media-admin-card__body"><div class="media-admin-card__meta"><span>${esc(item.category)}</span><span data-published="${item.published}">${item.published ? '已发布' : '草稿'}</span></div><h3>${esc(item.title)}</h3><p>${esc(item.description || '暂无简介')}</p><small>${esc(item.key)}</small><div class="media-admin-card__actions"><a class="btn btn--ghost btn--sm" href="${esc(item.url)}" target="_blank" rel="noopener">预览</a><button class="btn btn--ghost btn--sm" type="button" data-toggle="${esc(item.id)}">${item.published ? '撤回为草稿' : '发布到网站'}</button></div></div>
        </article>`).join('');
    } catch (err) {
      state.innerHTML = `<b>读取媒体库失败</b>${esc(err.message)}`;
      $('[data-auth-mode]').textContent = '需要管理员验证'; $('[data-auth-mode]').dataset.warn = 'true';
    }
  }
  async function uploadFile(file, slot = 'video') {
    if (!file) return '';
    if (managedUpload) return (await request('/api/media/files/' + slot, { method: 'PUT', body: file })).key;
    const ticket = await request('/api/media/upload-token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filename: file.name }) });
    const body = new FormData(); body.append('token', ticket.token); body.append('key', ticket.key); body.append('file', file, file.name);
    const res = await fetch(ticket.uploadUrl, { method: 'POST', body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.key) throw new Error(data.error || `文件上传失败（${res.status}）`);
    return data.key;
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const video = form.elements.video.files[0];
    const poster = form.elements.poster.files[0];
    if (!video) return;
    submit.disabled = true;
    try {
      progress.textContent = '正在上传视频…';
      const key = await uploadFile(video);
      let posterKey = '';
      if (poster) { progress.textContent = '正在上传封面…'; posterKey = await uploadFile(poster, 'cover'); }
      progress.textContent = '正在保存作品信息…';
      await request('/api/media', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, posterKey, title: form.elements.title.value, category: form.elements.category.value, duration: form.elements.duration.value, description: form.elements.description.value, published: form.elements.published.checked }) });
      form.reset(); progress.textContent = '';
      toast('作品已保存'); await load();
    } catch (err) { progress.textContent = ''; toast(err.message, true); }
    finally { submit.disabled = false; }
  });
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-toggle]'); if (!button) return;
    const item = items.find(row => row.id === button.dataset.toggle);
    if (!item) return;
    const published = !item.published;
    if (!window.confirm(published ? '确认已获得公开授权并发布到网站？' : '从网站撤回并保留为私有草稿？')) return;
    button.disabled = true;
    try {
      const { id, key, posterKey, title, category, duration, description } = item;
      await request('/api/media', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, key, posterKey, title, category, duration, description, published }) });
      toast(published ? '作品已发布' : '已撤回为草稿');
      await load();
    }
    catch (err) { button.disabled = false; toast(err.message, true); }
  });
  $('[data-refresh]').addEventListener('click', load);
  load();
})();
