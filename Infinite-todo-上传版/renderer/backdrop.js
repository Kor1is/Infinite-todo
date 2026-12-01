'use strict';

/* Infinite Todo · custom backdrop (still image).
   The file itself is copied into the app data folder by the main process and
   served through the privileged moon-bg:// scheme, so the original can move. */

(() => {
  const root = document.getElementById('customBackdrop');
  const layer = document.getElementById('customBackdropLayer');
  const image = document.getElementById('customBackdropImage');
  if (!root || !layer || !image) return;

  const els = {
    pick: document.getElementById('bgPick'),
    clear: document.getElementById('bgClear'),
    title: document.getElementById('bgTitle'),
    sub: document.getElementById('bgSub'),
    thumb: document.getElementById('bgThumb'),
    format: document.getElementById('bgFormat'),
    fit: document.getElementById('bgFit'),
    zoom: document.getElementById('bgZoom'),
    blur: document.getElementById('bgBlur'),
    opacity: document.getElementById('bgOpacity'),
    dim: document.getElementById('bgDim'),
    zoomValue: document.getElementById('bgZoomValue'),
    blurValue: document.getElementById('bgBlurValue'),
    opacityValue: document.getElementById('bgOpacityValue'),
    dimValue: document.getElementById('bgDimValue'),
    stars: document.getElementById('bgStarsToggle'),
    message: document.getElementById('bgMessage'),
    frame: document.querySelector('.bg-frame'),
  };

  let backdrop = null;
  let busy = false;
  let messageTimer = 0;

  const clamp = (n, min, max, fallback) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.round(v)));
  };

  function srcFor(item) {
    return item && item.file ? 'moon-bg://local/' + encodeURIComponent(item.file) : '';
  }

  function say(text, kind = '') {
    if (!els.message) return;
    els.message.textContent = text || '';
    els.message.classList.toggle('is-error', kind === 'error');
    els.message.classList.toggle('is-ok', kind === 'ok');
    clearTimeout(messageTimer);
    if (!text) return;
    messageTimer = window.setTimeout(() => {
      els.message.textContent = '';
      els.message.classList.remove('is-error', 'is-ok');
    }, 4200);
  }

  const OBJECT_FIT = {
    cover: 'cover',
    contain: 'contain',
    fill: 'fill',
    center: 'none',
    tile: 'none',
  };

  function applyVars(item) {
    const fit = item && item.fit ? item.fit : 'cover';
    const opacity = item ? clamp(item.opacity, 0, 100, 100) / 100 : 1;
    const blur = item ? clamp(item.blur, 0, 24, 0) : 0;
    const zoom = item ? clamp(item.zoom, 50, 200, 100) / 100 : 1;
    const dim = item ? clamp(item.dim, 0, 100, 55) / 100 : 0.55;
    root.style.setProperty('--bg-fit', OBJECT_FIT[fit] || 'cover');
    root.style.setProperty('--bg-opacity', String(opacity));
    root.style.setProperty('--bg-blur', blur + 'px');
    root.style.setProperty('--bg-zoom', String(zoom));
    root.style.setProperty('--bg-dim', String(dim));

    const tiled = Boolean(item && fit === 'tile' && item.type === 'image');
    if (tiled) {
      layer.style.backgroundImage = 'url("' + srcFor(item) + '")';
      layer.style.backgroundSize = 'auto';
      layer.style.backgroundRepeat = 'repeat';
      layer.style.backgroundPosition = 'top left';

      image.hidden = true;
    } else {
      if (layer.dataset.tile) {
        layer.style.backgroundImage = '';
        layer.style.backgroundRepeat = 'no-repeat';
        layer.style.opacity = '';
        layer.style.filter = '';
      }
      if (item && item.type === 'image') image.hidden = false;
    }
    layer.dataset.tile = tiled ? '1' : '';
  }

  function showMedia(item) {
    const src = srcFor(item);
    if (!item || !src) {
      root.hidden = true;
      image.hidden = true;
      image.removeAttribute('src');
      layer.style.backgroundImage = '';
      layer.dataset.tile = '';
      for (const name of ['--bg-fit', '--bg-opacity', '--bg-zoom', '--bg-blur', '--bg-dim']) {
        root.style.removeProperty(name);
      }
      document.body.classList.remove('has-custom-backdrop', 'backdrop-stars');
      return;
    }
    root.hidden = false;
    document.body.classList.add('has-custom-backdrop');
    document.body.classList.toggle('backdrop-stars', item.starsOverlay !== false);

    image.hidden = false;
    if (image.getAttribute('src') !== src) image.src = src;
    image.alt = item.name || '自定义背景';
    applyVars(item);
  }

  function renderPanel(item) {
    const active = Boolean(item && item.file);
    if (els.title) els.title.textContent = active ? item.name || '自定义背景' : '流动星空';
    if (els.sub) {
      els.sub.textContent = active
        ? '静态图片 · 自适应窗口'
        : '默认动态背景 · 偶尔有流星';
    }
    if (els.thumb) {
      els.thumb.classList.toggle('has-media', active);
      els.thumb.dataset.type = active ? item.type : '';
      els.thumb.style.backgroundImage = active && item.type === 'image'
        ? 'url("' + srcFor(item) + '")'
        : '';
    }
    if (els.format) {
      els.format.textContent = active
        ? '图片背景 · 已存入本机'
        : '图片 · 自适应窗口';
    }
    if (els.fit) els.fit.value = active ? item.fit || 'cover' : 'cover';
    if (els.zoom) els.zoom.value = String(active ? clamp(item.zoom, 50, 200, 100) : 100);
    if (els.blur) els.blur.value = String(active ? clamp(item.blur, 0, 24, 0) : 0);
    if (els.opacity) els.opacity.value = String(active ? clamp(item.opacity, 0, 100, 100) : 100);
    if (els.dim) els.dim.value = String(active ? clamp(item.dim, 0, 100, 55) : 55);
    syncValueLabels();
    if (els.stars) {
      els.stars.hidden = !active;
      els.stars.setAttribute('aria-pressed', active && item.starsOverlay !== false ? 'true' : 'false');
    }
    if (els.clear) els.clear.disabled = !active;
    for (const control of [els.fit, els.zoom, els.blur, els.opacity, els.dim]) {
      if (control) control.disabled = !active;
    }
    if (els.pick) els.pick.textContent = active ? '更换' : '选择文件';
  }

  function syncValueLabels() {
    if (els.zoomValue && els.zoom) els.zoomValue.textContent = els.zoom.value + '%';
    if (els.blurValue && els.blur) els.blurValue.textContent = els.blur.value + 'px';
    if (els.opacityValue && els.opacity) els.opacityValue.textContent = els.opacity.value + '%';
    if (els.dimValue && els.dim) els.dimValue.textContent = els.dim.value + '%';
  }

  function apply(state) {
    const next = state && state.settings && state.settings.backdrop ? state.settings.backdrop : null;
    backdrop = next;
    showMedia(backdrop);
    renderPanel(backdrop);
  }

  async function refreshFromState() {
    if (window.moon && typeof window.moon.getState === 'function') {
      try {
        apply(await window.moon.getState());
        return;
      } catch {
        // fall through to the last known state
      }
    }
    apply({ settings: { backdrop } });
  }

  async function persist(patch) {
    if (!backdrop || !window.moon || typeof window.moon.backdropUpdate !== 'function') return;
    const optimistic = { ...backdrop, ...patch };
    backdrop = optimistic;
    showMedia(optimistic);
    renderPanel(optimistic);
    try {
      const response = await window.moon.backdropUpdate(patch);
      if (response && response.state) apply(response.state);
    } catch (err) {
      say('保存背景设置失败：' + (err.message || '未知错误'), 'error');
    }
  }

  async function pickFile() {
    if (busy) return;
    if (!window.moon || typeof window.moon.backdropPick !== 'function') {
      say('自定义背景仅在桌面版可用', 'error');
      return;
    }
    busy = true;
    if (els.pick) els.pick.disabled = true;
    say('正在导入…');
    try {
      const response = await window.moon.backdropPick();
      if (response && response.ok) {
        if (response.state) apply(response.state);
        say('背景已换好', 'ok');
      } else if (response && !response.canceled) {
        say((response && response.error) || '导入失败', 'error');
      } else {
        say('');
      }
    } catch (err) {
      say('导入失败：' + (err.message || '未知错误'), 'error');
    } finally {
      busy = false;
      if (els.pick) els.pick.disabled = false;
    }
  }

  async function importDropped(file) {
    if (!file || busy) return;
    if (!window.moon || typeof window.moon.backdropImport !== 'function') {
      say('自定义背景仅在桌面版可用', 'error');
      return;
    }
    const filePath = typeof window.moon.getPathForFile === 'function'
      ? window.moon.getPathForFile(file)
      : '';
    if (!filePath) {
      say('没有读到文件路径，请用「选择文件」按钮', 'error');
      return;
    }
    busy = true;
    say('正在导入…');
    try {
      const response = await window.moon.backdropImport(filePath);
      if (response && response.ok) {
        if (response.state) apply(response.state);
        say('背景已换好', 'ok');
      } else {
        say((response && response.error) || '导入失败', 'error');
      }
    } catch (err) {
      say('导入失败：' + (err.message || '未知错误'), 'error');
    } finally {
      busy = false;
    }
  }

  async function clearBackdrop() {
    if (!backdrop || !window.moon || typeof window.moon.backdropClear !== 'function') return;
    if (els.clear) els.clear.disabled = true;
    try {
      const response = await window.moon.backdropClear();
      if (response && response.state) apply(response.state);
      say('已恢复流动星空', 'ok');
    } catch (err) {
      say('恢复失败：' + (err.message || '未知错误'), 'error');
    }
  }

  if (els.pick) els.pick.addEventListener('click', pickFile);
  if (els.clear) els.clear.addEventListener('click', clearBackdrop);
  if (els.fit) els.fit.addEventListener('change', () => persist({ fit: els.fit.value }));
  if (els.stars) {
    els.stars.addEventListener('click', () => {
      const next = !(backdrop && backdrop.starsOverlay !== false);
      persist({ starsOverlay: next });
    });
  }
  const rangeTimers = new Map();
  function onRange(which, key, map = (v) => v) {
    const input = els[which];
    if (!input) return;
    input.addEventListener('input', () => {
      syncValueLabels();
      if (!backdrop) return;
      const value = map(Number(input.value));
      clearTimeout(rangeTimers.get(key));
      rangeTimers.set(key, window.setTimeout(() => {
        rangeTimers.delete(key);
        persist({ [key]: value });
      }, 140));
    });
  }
  onRange('zoom', 'zoom');
  onRange('blur', 'blur');
  onRange('opacity', 'opacity');
  onRange('dim', 'dim');

  if (els.frame) {
    els.frame.addEventListener('dragover', (event) => {
      event.preventDefault();
      els.frame.classList.add('is-dragging');
    });
    els.frame.addEventListener('dragleave', () => els.frame.classList.remove('is-dragging'));
    els.frame.addEventListener('drop', (event) => {
      event.preventDefault();
      els.frame.classList.remove('is-dragging');
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) importDropped(file);
    });
  }

  // Never let a stray file drop navigate the window.
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());

  document.addEventListener('moon:state-applied', (event) => {
    apply(event.detail);
  });

  window.MoonBackdrop = {
    apply,
    refresh: refreshFromState,
    get current() { return backdrop; },
  };

  refreshFromState();
})();
