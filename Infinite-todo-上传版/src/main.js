'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  globalShortcut,
  dialog,
  protocol,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pathToFileURL } = require('url');

const { Store } = require('./store');
const desktop = require('./desktop');
const calendar = require('./calendar');
const ai = require('./ai');
const tools = require('./tools');

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(1);
const isScreenshot = argv.includes('--screenshot') || argv.includes('--capture-shots');
const isDev = argv.includes('--dev');
const sizeArg = argv.find((arg) => /^--size=\d+x\d+$/.test(arg));
const shotSize = sizeArg
  ? sizeArg.slice('--size='.length).split('x').map(Number)
  : null;
const pkg = require('../package.json');

const DESIGN_W = 1556;
const DESIGN_H = 1136;
const SHOTS = app.isPackaged
  ? path.join(app.getPath('temp'), 'infinite-todo-shots')
  : path.join(ROOT, 'shots');

let store = null;
let mainWin = null;
let splashWin = null;
let tray = null;
let quitting = false;
let splashDone = false;
let saveTimer = null;
let pinTimer = null;
let notice = '';
let shotLog = null;
let calendarBusy = false;
let calendarState = { status: 'idle', lastSync: null, error: '' };
let noteNormalBounds = null;

// Respect Windows display scaling. Forcing a scale factor made the calendar
// physically large on a 100% desktop but tiny on a scaled laptop/RDP session.
if (process.env.MOON_FORCE_SCALE === '1') {
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
}
nativeTheme.themeSource = 'dark';

const BACKDROP_IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp']);
const BACKDROP_MAX_BYTES = 320 * 1024 * 1024;
const BACKDROP_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'moon-bg',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

if (isScreenshot) {
  const baseProfile = path.join(SHOTS, 'profile');
  let profile = baseProfile;
  if (fs.existsSync(baseProfile)) {
    try {
      fs.rmSync(baseProfile, { recursive: true, force: true });
    } catch {
      // Chromium leaves a deny-delete ACE on its profile; use a fresh folder.
      profile = path.join(SHOTS, `profile-${Date.now()}`);
    }
  }
  fs.mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
}

if (!isScreenshot && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath(
    'userData',
    path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'InfiniteProgress')
  );
}

const gotLock = isScreenshot ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.show();
      mainWin.focus();
    }
  });
}

function log(...parts) {
  const line = `[${new Date().toISOString()}] ${parts.join(' ')}`;
  console.log(line);
  if (isScreenshot) {
    try {
      if (!shotLog) shotLog = path.join(SHOTS, 'run.log');
      fs.mkdirSync(SHOTS, { recursive: true });
      fs.appendFileSync(shotLog, line + '\n');
    } catch {
      // ignore
    }
  }
}

function seedDemo() {
  const now = Date.now();
  const todos = [
    ['把提案最后三页改完', '2026-01-02', false],
    ['给窗台的薄荷浇水', '2026-01-02', true],
    ['预约周六的牙医', '2026-01-05', false],
    ['回复设计评论', '2026-01-06', true],
    ['交水电费', '2026-01-12', false],
    ['准备评审材料', '2026-01-20', false],
    ['买腊八粥材料', '2026-01-26', true],
  ];
  store.saveTodos(
    todos.map(([title, date, done], index) => ({
      id: `demo-${index + 1}`,
      title,
      date,
      done,
      createdAt: now - index * 3600000,
      completedAt: done ? now - index * 1800000 : null,
    }))
  );
  store.saveEvents([
    { id: 'ev-1', title: '产品评审', date: '2026-01-02', time: '14:00', allDay: false },
    { id: 'ev-2', title: '和周老师同步', date: '2026-01-04', time: '10:00', allDay: false },
    { id: 'ev-3', title: '发版检查', date: '2026-01-05', time: '', allDay: true },
    { id: 'ev-4', title: '设计周会', date: '2026-01-20', time: '09:00', allDay: false },
    { id: 'ev-5', title: '和妈妈吃饭', date: '2026-01-12', time: '19:30', allDay: false },
    { id: 'ev-6', title: '牙医', date: '2026-01-26', time: '18:00', allDay: false },
  ]);
  store.saveSettings({ mode: 'normal', hideCompleted: false, launchAtLogin: false });
}

function backdropRoot() {
  return path.join(app.getPath('userData'), 'backdrops');
}

function backdropPath(file) {
  const name = path.basename(String(file || ''));
  if (!/^[a-f0-9]{16}\.[a-z0-9]{2,5}$/i.test(name)) return null;
  const root = backdropRoot();
  const full = path.join(root, name);
  if (!full.startsWith(root + path.sep)) return null;
  try {
    return fs.statSync(full).isFile() ? full : null;
  } catch {
    return null;
  }
}

function backdropMime(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return BACKDROP_MIME[ext] || 'application/octet-stream';
}

function removeBackdropFile(file) {
  const full = backdropPath(file);
  if (!full) return;
  try {
    fs.rmSync(full, { force: true });
  } catch (err) {
    log('backdrop cleanup failed:', err.message);
  }
}

function registerBackdropProtocol() {
  protocol.handle('moon-bg', async (request) => {
    try {
      const url = new URL(request.url);
      const file = backdropPath(decodeURIComponent(url.pathname.replace(/^\/+/, '')));
      if (!file) return new Response('Not found', { status: 404 });
      const stat = fs.statSync(file);
      const mime = backdropMime(file);
      const headers = {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      };
      const range = request.headers.get('range');
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (match) {
          let start = match[1] ? Number(match[1]) : 0;
          let end = match[2] ? Number(match[2]) : stat.size - 1;
          if (!Number.isFinite(start) || !Number.isFinite(end)) {
            start = 0;
            end = stat.size - 1;
          }
          start = Math.max(0, Math.min(start, stat.size - 1));
          end = Math.max(start, Math.min(end, stat.size - 1));
          const stream = fs.createReadStream(file, { start, end });
          return new Response(Readable.toWeb(stream), {
            status: 206,
            headers: {
              ...headers,
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Content-Length': String(end - start + 1),
            },
          });
        }
      }
      return new Response(Readable.toWeb(fs.createReadStream(file)), {
        status: 200,
        headers: { ...headers, 'Content-Length': String(stat.size) },
      });
    } catch (err) {
      log('backdrop stream failed:', err.message);
      return new Response('Error', { status: 500 });
    }
  });
}

function calendarMeta() {
  return {
    url: store.settings.calendarUrl || '',
    status: calendarState.status,
    lastSync: calendarState.lastSync,
    error: calendarState.error,
    count: store.events.length,
  };
}

function publicState() {
  return {
    todos: store.todos,
    events: store.events,
    settings: {
      mode: store.settings.mode,
      noteMode: Boolean(store.settings.noteMode),
      hideCompleted: store.settings.hideCompleted,
      launchAtLogin: store.settings.launchAtLogin,
      backdrop: store.settings.backdrop || null,
    },
    meta: {
      version: pkg.version,
      platform: process.platform,
      desktopSupported: desktop.isSupported(),
      notice,
      calendar: calendarMeta(),
      ai: ai.publicInfo(store),
    },
  };
}

function sendState() {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('state:update', publicState());
  }
  rebuildTrayMenu();
}

function applyMode(mode, { persist = true, focus = false, announce = false } = {}) {
  if (!mainWin || mainWin.isDestroyed()) return { mode };
  if (store.settings.noteMode) {
    leaveNoteMode({ persist: true, announce: false, focus: false, reapply: false });
  }
  const requested = ['desktop', 'top', 'normal'].includes(mode) ? mode : 'normal';
  let actual = requested;
  let warning = '';

  if (pinTimer) {
    clearInterval(pinTimer);
    pinTimer = null;
  }
  desktop.release();
  mainWin.setAlwaysOnTop(false);
  mainWin.setSkipTaskbar(false);

  if (requested === 'top') {
    mainWin.setAlwaysOnTop(true, 'floating');
    mainWin.setSkipTaskbar(true);
    if (focus) mainWin.focus();
  } else if (requested === 'desktop') {
    mainWin.setSkipTaskbar(true);
    const result = desktop.pin(mainWin);
    if (!result.ok) {
      actual = 'normal';
      mainWin.setSkipTaskbar(false);
      warning = `桌面钉住不可用（${result.reason || '系统限制'}），已切换为普通窗口。`;
      log('desktop pin failed:', result.reason || 'unknown');
    } else {
      mainWin.setAlwaysOnTop(false);
      if (focus) mainWin.focus();
      // Re-assert gently when the widget is idle; never fight the user while
      // the window is focused.
      pinTimer = setInterval(() => {
        if (
          store.settings.mode === 'desktop' &&
          mainWin &&
          !mainWin.isDestroyed() &&
          !mainWin.isFocused()
        ) {
          desktop.pin(mainWin);
        }
      }, 4000);
    }
  } else {
    if (focus) {
      mainWin.show();
      mainWin.focus();
    }
  }

  if (persist || actual !== store.settings.mode) {
    store.saveSettings({ mode: actual });
  }
  store.settings.mode = actual;
  notice = warning;
  if (announce) sendState();
  return { mode: actual, warning };
}

function noteBounds() {
  const work = screen.getPrimaryDisplay().workArea;
  const width = 390;
  const height = Math.min(560, Math.max(420, work.height - 72));
  return {
    width,
    height,
    x: Math.round(work.x + work.width - width - 28),
    y: Math.round(work.y + 42),
  };
}

function validNoteBounds(saved) {
  if (!saved) return null;
  const work = screen.getPrimaryDisplay().workArea;
  const fits =
    saved.width >= 320 &&
    saved.width <= 720 &&
    saved.height >= 360 &&
    saved.height <= 900 &&
    saved.x + 80 < work.x + work.width &&
    saved.y + 60 < work.y + work.height &&
    saved.x + saved.width > work.x + 40 &&
    saved.y + saved.height > work.y + 20;
  return fits ? { ...saved } : null;
}

function enterNoteMode({ persist = true, focus = true, announce = true } = {}) {
  if (!mainWin || mainWin.isDestroyed()) return { noteMode: false };
  if (!store.settings.noteMode) {
    noteNormalBounds = mainWin.getContentBounds();
    store.saveBounds(noteNormalBounds);
  }
  const bounds = validNoteBounds(store.settings.noteBounds) || noteBounds();
  if (pinTimer) {
    clearInterval(pinTimer);
    pinTimer = null;
  }
  desktop.release();
  mainWin.setMinimumSize(320, 360);
  mainWin.setMaximizable(false);
  mainWin.setResizable(true);
  mainWin.setAlwaysOnTop(true, 'floating');
  mainWin.setSkipTaskbar(true);
  mainWin.setBounds(bounds);
  if (persist) store.saveSettings({ noteMode: true });
  store.settings.noteMode = true;
  if (focus) {
    mainWin.show();
    mainWin.focus();
  }
  if (announce) sendState();
  return { noteMode: true };
}

function leaveNoteMode({ persist = true, focus = true, announce = true, reapply = true } = {}) {
  if (!mainWin || mainWin.isDestroyed()) return { noteMode: false };
  if (!store.settings.noteMode) return { noteMode: false };
  store.saveSettings({ noteBounds: mainWin.getContentBounds() });
  mainWin.setMaximizable(true);
  mainWin.setMinimumSize(960, 620);
  if (persist) store.saveSettings({ noteMode: false });
  store.settings.noteMode = false;
  const restored = noteNormalBounds || restoreBounds();
  noteNormalBounds = null;
  mainWin.setBounds(restored);
  if (reapply) {
    applyMode(store.settings.mode, { persist: false, focus, announce });
  } else {
    mainWin.setSkipTaskbar(false);
    mainWin.setAlwaysOnTop(false);
    if (focus) {
      mainWin.show();
      mainWin.focus();
    }
    if (announce) sendState();
  }
  return { noteMode: false };
}

function toggleNoteMode(options = {}) {
  return store.settings.noteMode ? leaveNoteMode(options) : enterNoteMode(options);
}

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const mode = store ? store.settings.mode : 'normal';
  const noteMode = Boolean(store && store.settings.noteMode);
  const visible = Boolean(mainWin && !mainWin.isDestroyed() && mainWin.isVisible());
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: visible ? '隐藏 Infinite Todo' : '显示 Infinite Todo',
        click: () => toggleWindow(),
      },
      { type: 'separator' },
      {
        label: '小纸条模式（置顶）',
        type: 'checkbox',
        checked: noteMode,
        click: () => {
          toggleNoteMode({ announce: true, focus: true });
        },
      },
      {
        label: '悬浮置顶（总在最前）',
        type: 'radio',
        checked: mode === 'top',
        click: () => {
          applyMode('top', { announce: true, focus: true });
        },
      },
      {
        label: '钉在桌面',
        type: 'radio',
        checked: mode === 'desktop',
        click: () => {
          applyMode('desktop', { announce: true });
        },
      },
      {
        label: '普通窗口',
        type: 'radio',
        checked: mode === 'normal',
        click: () => {
          applyMode('normal', { announce: true, focus: true });
        },
      },
      { type: 'separator' },
      {
        label: '设置…',
        click: () => {
          showWindow();
          mainWin.webContents.send('open-settings');
        },
      },
      { type: 'separator' },
      {
        label: '退出 Infinite Todo',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ])
  );
}

function createTray() {
  const iconPath = path.join(ROOT, 'assets', 'tray.png');
  if (!fs.existsSync(iconPath)) return;
  try {
    const image = nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) return;
    tray = new Tray(image.resize({ width: 16, height: 16 }));
    tray.setToolTip('Infinite Todo · 今天要做的事');
    tray.on('double-click', () => showWindow());
    rebuildTrayMenu();
  } catch (err) {
    log('tray unavailable:', err.message);
  }
}

function showWindow() {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
  rebuildTrayMenu();
}

function hideWindow() {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.hide();
  rebuildTrayMenu();
}

function toggleWindow() {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isVisible() && !mainWin.isMinimized()) hideWindow();
  else showWindow();
}

function defaultBounds() {
  if (isScreenshot) {
    return {
      x: 0,
      y: 0,
      width: shotSize ? Math.max(960, shotSize[0]) : DESIGN_W,
      height: shotSize ? Math.max(620, shotSize[1]) : DESIGN_H,
    };
  }
  const work = screen.getPrimaryDisplay().workArea;
  const width = Math.min(DESIGN_W, Math.max(1000, work.width - 48));
  const height = Math.min(DESIGN_H, Math.max(680, work.height - 48));
  return {
    width,
    height,
    x: Math.round(work.x + (work.width - width) / 2),
    y: Math.round(work.y + (work.height - height) / 2),
  };
}

function restoreBounds() {
  if (isScreenshot) return defaultBounds();
  const work = screen.getPrimaryDisplay().workArea;
  const saved = store.settings.bounds;
  let bounds = defaultBounds();

  if (saved) {
    const fits =
      saved.width >= 960 &&
      saved.height >= 620 &&
      saved.x + 80 < work.x + work.width &&
      saved.y + 60 < work.y + work.height &&
      saved.x + saved.width > work.x + 40 &&
      saved.y + saved.height > work.y + 20;
    if (fits) bounds = { ...saved };
  }

  bounds.width = Math.min(Math.max(bounds.width, 960), DESIGN_W);
  bounds.height = Math.min(Math.max(bounds.height, 620), DESIGN_H);
  bounds.x = Math.min(Math.max(bounds.x, work.x), work.x + work.width - 120);
  bounds.y = Math.min(Math.max(bounds.y, work.y), work.y + work.height - 80);
  return bounds;
}

function scheduleBoundsSave() {
  if (!mainWin || mainWin.isDestroyed()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (store.settings.noteMode) store.saveSettings({ noteBounds: mainWin.getContentBounds() });
    else store.saveBounds(mainWin.getContentBounds());
  }, 450);
}

function createSplash() {
  const display = screen.getPrimaryDisplay();
  const w = 460;
  const h = 500;
  splashWin = new BrowserWindow({
    width: w,
    height: h,
    x: Math.round(display.bounds.x + (display.bounds.width - w) / 2),
    y: Math.round(display.bounds.y + (display.bounds.height - h) / 2),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWin.loadFile(path.join(ROOT, 'renderer', 'splash.html'));
  splashWin.once('ready-to-show', () => {
    splashWin.show();
    log('splash shown');
    splashWin.webContents
      .executeJavaScript('window.moonSplashStart && window.moonSplashStart()', true)
      .catch((err) => log('splash start failed:', err.message));
    if (isScreenshot) {
      // Stage the CSS at exact phases: transparent-window captures race the
      // compositor, so live timing is not reliable for stills.
      setTimeout(async () => {
        for (let i = 0; i < 2; i += 1) {
          try {
            await splashWin.webContents.capturePage();
          } catch {
            // ignore
          }
          await new Promise((r) => setTimeout(r, 220));
        }
        const phases = [
          ['splash-01-bright.png', 114, 1.03, 0.95, 0.9, 0, '望月 · 100%'],
          ['splash-02-half.png', 50, 0.86, 0.68, 0.6, 38, '凸月 · 62%'],
          ['splash-03-crescent.png', 36, 0.68, 0.4, 0.3, 76, '残月 · 20%'],
          ['splash-04-dark.png', -2, 0.52, 0.22, 0.12, 100, '新月 · 0%'],
        ];
        for (const [name, shift, bright, halo, rim, progress, label] of phases) {
          await stageSplash({ shift, bright, halo, rim, progress, label });
          await capture(splashWin, name);
        }
      }, 700);
    }
    // Keep the moon animation whole: the card itself fades in for ~0.85s
    // after the window is first composited.
    setTimeout(finishSplash, isScreenshot ? 6200 : store.settings.launchAtLogin ? 2900 : 3300);
  });
  splashWin.on('closed', () => {
    splashWin = null;
  });
}

function createMain() {
  const bounds = restoreBounds();
  mainWin = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    transparent: true,
    thickFrame: false,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    hasShadow: true,
    backgroundColor: '#00000000',
    show: false,
    skipTaskbar: false,
    autoHideMenuBar: true,
    useContentSize: true,
    title: 'Infinite Todo',
    icon: path.join(ROOT, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWin.setMenuBarVisibility(false);

  const loadOptions = isScreenshot
    ? { query: { month: '2026-01', today: '2026-01-21' } }
    : undefined;
  mainWin.loadFile(path.join(ROOT, 'renderer', 'index.html'), loadOptions);
  mainWin.on('move', scheduleBoundsSave);
  mainWin.on('resize', scheduleBoundsSave);
  mainWin.on('blur', () => {
    if (store.settings.mode === 'desktop') {
      setTimeout(() => {
        if (mainWin && !mainWin.isDestroyed() && !mainWin.isFocused()) desktop.pin(mainWin);
      }, 120);
    }
  });
  mainWin.on('maximize', () => sendWindowChrome());
  mainWin.on('unmaximize', () => sendWindowChrome());
  mainWin.on('enter-full-screen', () => sendWindowChrome());
  mainWin.on('leave-full-screen', () => sendWindowChrome());
  mainWin.on('show', rebuildTrayMenu);
  mainWin.on('hide', rebuildTrayMenu);
  mainWin.on('closed', () => {
    mainWin = null;
    if (!quitting) app.quit();
  });
  mainWin.webContents.on('did-finish-load', () => log('main loaded'));
  mainWin.webContents.on('did-fail-load', (_e, code, desc) => log('main failed:', code, desc));
  mainWin.webContents.on('console-message', (event) => {
    log('console', event.level, `${event.sourceId}:${event.lineNumber}`, event.message);
  });
  mainWin.webContents.on('render-process-gone', (_e, details) => {
    log('renderer gone:', JSON.stringify(details));
  });
  if (isDev) mainWin.webContents.openDevTools({ mode: 'detach' });
}

function sendWindowChrome() {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.webContents.send('window:chrome', {
    maximized: mainWin.isMaximized(),
    fullscreen: mainWin.isFullScreen(),
  });
}

function finishSplash() {
  if (splashDone) return;
  splashDone = true;
  log('splash finishing');
  if (mainWin && !mainWin.isDestroyed()) {
    const mode = isScreenshot ? 'normal' : store.settings.mode;
    // Show first, then apply the z-order. Pinning a hidden HWND to HWND_BOTTOM
    // can be undone by the first show, so the order matters.
    if (isScreenshot) mainWin.show();
    else mainWin.showInactive();
    log('main shown');
    if (!isScreenshot && store.settings.noteMode) {
      enterNoteMode({ persist: false, focus: false, announce: false });
    } else {
      applyMode(mode, { persist: false, focus: false });
    }
  }
  if (splashWin && !splashWin.isDestroyed()) {
    splashWin.webContents.executeJavaScript(
      "document.documentElement.classList.add('is-leaving')",
      true
    ).catch(() => {});
    setTimeout(() => {
      if (splashWin && !splashWin.isDestroyed()) splashWin.close();
    }, 360);
  }
if (isScreenshot) {
    setTimeout(runScreenshotSequence, 1100);
  }
}

async function capture(win, name) {
  if (!win || win.isDestroyed()) return;
  try {
    await new Promise((resolve) => setTimeout(resolve, 120));
    const image = await win.webContents.capturePage();
    fs.mkdirSync(SHOTS, { recursive: true });
    const file = path.join(SHOTS, name);
    fs.writeFileSync(file, image.toPNG());
    log('captured', name, `${image.getSize().width}x${image.getSize().height}`);
  } catch (err) {
    log('capture failed', name, err.message);
  }
}

async function stageSplash({ shift, bright, halo, rim, progress, label }) {
  if (!splashWin || splashWin.isDestroyed()) return;
  await splashWin.webContents.executeJavaScript(
    `(() => {
      for (const a of document.getAnimations()) a.pause();
      const card = document.getElementById('splash');
      card.style.animation = 'none';
      card.style.opacity = '1';
      card.style.transform = 'none';
      card.style.filter = 'none';
      const shadow = document.querySelector('.moon-shadow');
      shadow.style.animation = 'none';
      shadow.style.transform = 'translateX(${Number(shift)}%)';
      const body = document.querySelector('.moon-body');
      body.style.animation = 'none';
      body.style.filter = 'brightness(${Number(bright)}) saturate(0.9)';
      const haloEl = document.querySelector('.halo');
      haloEl.style.animation = 'none';
      haloEl.style.opacity = '${Number(halo)}';
      const rimEl = document.querySelector('.moon-rim');
      rimEl.style.animation = 'none';
      rimEl.style.opacity = '${Number(rim)}';
      const fill = document.querySelector('.progress-track i');
      fill.style.animation = 'none';
      fill.style.width = '${Number(progress)}%';
      const t = document.getElementById('phaseText');
      if (t) t.textContent = ${JSON.stringify(label)};
      return true;
    })()`,
    true
  );
  await new Promise((r) => setTimeout(r, 160));
}

async function collectMetrics(tag) {
  if (!mainWin || mainWin.isDestroyed()) return;
  const metrics = await mainWin.webContents.executeJavaScript(
    `(() => {
      const rect = (sel) => {
        const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          display: cs.display, color: cs.color, fontSize: cs.fontSize, fontWeight: cs.fontWeight,
          radius: cs.borderRadius
        };
      };
      const cells = [...document.querySelectorAll('#calendar .day')];
      const first = cells[0] || null;
      const title = document.getElementById('monthTitle');
      return {
        viewport: [innerWidth, innerHeight],
        dpr: devicePixelRatio,
        app: rect('#app'),
        topbar: rect('.topbar'),
        monthTitle: rect('#monthTitle'),
        nav: rect('.nav'),
        weekdays: rect('.weekdays'),
        calendar: rect('#calendar'),
        firstCell: rect(first),
        lastCell: rect(cells[cells.length - 1]),
        cellNum: rect(first && first.querySelector('.day-num')),
        cellSub: rect(first && first.querySelector('.day-sub')),
        dayPanel: rect('#dayOverlay:not([hidden]) .day-panel'),
        settingsPanel: rect('#settingsOverlay:not([hidden]) .settings-panel'),
        bodyScroll: [document.body.scrollWidth, document.body.scrollHeight],
        appScroll: [document.getElementById('app').scrollWidth, document.getElementById('app').scrollHeight],
        counts: {
          cells: cells.length,
          outside: document.querySelectorAll('#calendar .day.is-outside').length,
          selected: document.querySelectorAll('#calendar .day.is-selected').length,
          events: document.querySelectorAll('#calendar .day-status .event-dots').length,
          todos: document.querySelectorAll('#calendar .day-status .todo-badge').length,
        },
        text: {
          title: title ? title.textContent : '',
          font: title ? getComputedStyle(title).fontFamily : '',
          day: document.getElementById('dayTitle').textContent,
          calendarStatus: document.getElementById('calendarStatus').textContent
        },
        modes: [...document.querySelectorAll('.mode-row')].map((r) => ({
          mode: r.dataset.mode, pressed: r.getAttribute('aria-pressed')
        }))
      };
    })()`,
    true
  );
  fs.writeFileSync(path.join(SHOTS, `metrics-${tag}.json`), JSON.stringify(metrics, null, 2));
  log(`metrics-${tag}`, JSON.stringify(metrics));
}

async function runScreenshotSequence() {
  fs.mkdirSync(SHOTS, { recursive: true });
  await capture(mainWin, 'main-01-calendar.png');
  await collectMetrics('calendar');

  await mainWin.webContents.executeJavaScript("document.querySelector('#openSettings').click()", true);
  await new Promise((r) => setTimeout(r, 420));
  await capture(mainWin, 'main-02-settings.png');
  await collectMetrics('settings');

  await mainWin.webContents.executeJavaScript("document.querySelector('#closeSettings').click()", true);
  await new Promise((r) => setTimeout(r, 280));

  await mainWin.webContents.executeJavaScript(
    "document.querySelector('.day[data-date=\"2026-01-02\"]').click()",
    true
  );
  await new Promise((r) => setTimeout(r, 420));
  await capture(mainWin, 'main-03-day.png');
  await collectMetrics('day');

  log('screenshot sequence complete');
  quitting = true;
  setTimeout(() => app.quit(), 300);
}

async function refreshCalendar({ silent = false } = {}) {
  const url = store.settings.calendarUrl;
  if (!url) {
    calendarState = { status: 'idle', lastSync: null, error: '' };
    if (!silent) sendState();
    return { ok: false, error: '还没有连接日历' };
  }
  if (calendarBusy) return { ok: false, error: '正在同步中' };
  calendarBusy = true;
  calendarState = { ...calendarState, status: 'syncing', error: '' };
  sendState();
  try {
    const text = await calendar.fetchIcs(url);
    const { start, end } = calendar.defaultRange();
    const events = calendar.parseIcs(text, { start, end });
    store.saveEvents(events);
    calendarState = { status: 'ok', lastSync: Date.now(), error: '' };
    sendState();
    return { ok: true, count: events.length };
  } catch (err) {
    calendarState = {
      status: 'error',
      lastSync: calendarState.lastSync,
      error: err.message || '同步失败',
    };
    sendState();
    return { ok: false, error: calendarState.error };
  } finally {
    calendarBusy = false;
  }
}

function registerIpc() {
  ipcMain.handle('state:get', () => publicState());

  ipcMain.handle('calendar:connect', async (_event, rawUrl) => {
    const url = calendar.normalizeUrl(rawUrl);
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, error: '请填入有效的 http(s) 订阅地址', state: publicState() };
    }
    store.saveSettings({ calendarUrl: url });
    store.saveEvents([]);
    calendarState = { status: 'syncing', lastSync: null, error: '' };
    sendState();
    const result = await refreshCalendar();
    return { ...result, state: publicState() };
  });

  ipcMain.handle('calendar:refresh', async () => {
    const result = await refreshCalendar();
    return { ...result, state: publicState() };
  });

  ipcMain.handle('calendar:disconnect', () => {
    store.saveSettings({ calendarUrl: '' });
    store.saveEvents([]);
    calendarState = { status: 'idle', lastSync: null, error: '' };
    sendState();
    return { ok: true, state: publicState() };
  });

  ipcMain.handle('todos:save', (_event, todos) => {
    if (!Array.isArray(todos)) return publicState();
    store.saveTodos(todos);
    return publicState();
  });

  ipcMain.handle('settings:save', (_event, patch) => {
    if (!patch || typeof patch !== 'object') return { state: publicState() };
    const clean = {};
    if ('hideCompleted' in patch) clean.hideCompleted = Boolean(patch.hideCompleted);
    if ('noteMode' in patch) clean.noteMode = Boolean(patch.noteMode);
    if ('launchAtLogin' in patch) clean.launchAtLogin = Boolean(patch.launchAtLogin);
    if ('mode' in patch) clean.mode = patch.mode;

    if ('launchAtLogin' in clean) {
      try {
        const login = { openAtLogin: clean.launchAtLogin, path: process.execPath };
        if (!app.isPackaged) login.args = [app.getAppPath()];
        app.setLoginItemSettings(login);
      } catch (err) {
        log('login item failed:', err.message);
      }
    }

    const wantsNote = 'noteMode' in clean;
    delete clean.noteMode;
    store.saveSettings(clean);
    let result = { mode: store.settings.mode };
    if ('mode' in clean) {
      result = applyMode(clean.mode, { persist: true, announce: true });
    }
    if (wantsNote) {
      result = patch.noteMode
        ? enterNoteMode({ persist: true, focus: true, announce: true })
        : leaveNoteMode({ persist: true, focus: true, announce: true });
    }
    return { state: publicState(), mode: result.mode, warning: result.warning || '' };
  });

  ipcMain.handle('window:action', (_event, action) => {
    if (!mainWin || mainWin.isDestroyed()) return { ok: false };
    if (action === 'hide') hideWindow();
    else if (action === 'minimize') {
      mainWin.minimize();
    } else if (action === 'zoom') {
      if (mainWin.isMaximized()) mainWin.unmaximize();
      else mainWin.maximize();
    } else if (action === 'close') {
      quitting = true;
      app.quit();
    }
    return { ok: true, maximized: mainWin.isMaximized() };
  });

  ipcMain.handle('note:toggle', () => {
    const result = toggleNoteMode({ persist: true, focus: true, announce: true });
    return { ...result, state: publicState() };
  });

  function commitBackdropSource(source) {
    const ext = path.extname(source).slice(1).toLowerCase();
    if (!BACKDROP_IMAGE_EXT.has(ext)) {
      return { ok: false, error: '不支持的格式，请选择 PNG / JPG / WebP / GIF / AVIF / BMP 图片' };
    }
    let stat = null;
    try {
      stat = fs.statSync(source);
    } catch {
      return { ok: false, error: '无法读取这个文件' };
    }
    if (!stat.isFile() || stat.size <= 0) {
      return { ok: false, error: '文件为空或不可读' };
    }
    if (stat.size > BACKDROP_MAX_BYTES) {
      return { ok: false, error: '文件超过 320MB，换一个小一点的吧' };
    }
    try {
      const root = backdropRoot();
      fs.mkdirSync(root, { recursive: true });
      const previous = store.settings.backdrop;
      const file = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
      fs.copyFileSync(source, path.join(root, file));
      const backdrop = {
        type: 'image',
        file,
        name: path.basename(source).slice(0, 160),
        fit: previous && previous.fit ? previous.fit : 'cover',
        opacity: previous ? previous.opacity : 100,
        zoom: previous && previous.zoom ? previous.zoom : 100,
        blur: previous ? previous.blur : 0,
        dim: previous && previous.dim !== undefined ? previous.dim : 55,
        starsOverlay: previous ? previous.starsOverlay !== false : true,
        addedAt: Date.now(),
      };
      store.saveSettings({ backdrop });
      if (previous && previous.file && previous.file !== file) removeBackdropFile(previous.file);
      sendState();
      return { ok: true, state: publicState() };
    } catch (err) {
      log('backdrop copy failed:', err.message);
      return { ok: false, error: '复制文件失败：' + (err.message || '未知错误') };
    }
  }

  ipcMain.handle('backdrop:pick', async () => {
    if (!mainWin || mainWin.isDestroyed()) return { ok: false, error: '窗口不可用' };
    const result = await dialog.showOpenDialog(mainWin, {
      title: '选择背景图片',
      buttonLabel: '用作背景',
      properties: ['openFile'],
      filters: [
        { name: '图片', extensions: [...BACKDROP_IMAGE_EXT] },
      ],
    });
    if (result.canceled || !result.filePaths || !result.filePaths[0]) {
      return { ok: false, canceled: true, state: publicState() };
    }
    return { ...commitBackdropSource(result.filePaths[0]), state: publicState() };
  });

  ipcMain.handle('backdrop:import', (_event, source) => {
    if (typeof source !== 'string' || !source) {
      return { ok: false, error: '没有拿到文件路径', state: publicState() };
    }
    return { ...commitBackdropSource(source), state: publicState() };
  });

  ipcMain.handle('backdrop:update', (_event, patch) => {
    if (!patch || typeof patch !== 'object' || !store.settings.backdrop) {
      return { ok: false, state: publicState() };
    }
    const current = store.settings.backdrop;
    const next = { ...current };
    if ('fit' in patch) next.fit = patch.fit;
    if ('opacity' in patch) next.opacity = patch.opacity;
    if ('zoom' in patch) next.zoom = patch.zoom;
    if ('blur' in patch) next.blur = patch.blur;
    if ('dim' in patch) next.dim = patch.dim;
    if ('starsOverlay' in patch) next.starsOverlay = Boolean(patch.starsOverlay);
    store.saveSettings({ backdrop: next });
    sendState();
    return { ok: true, state: publicState() };
  });

  ipcMain.handle('backdrop:clear', () => {
    const previous = store.settings.backdrop;
    store.saveSettings({ backdrop: null });
    if (previous && previous.file) removeBackdropFile(previous.file);
    sendState();
    return { ok: true, state: publicState() };
  });

  ipcMain.handle('ai:get-config', () => ai.publicInfo(store));

  ipcMain.handle('ai:save-config', (_event, patch) => {
    try {
      const info = ai.saveConfig(store, patch || {});
      return { ok: true, config: info, state: publicState() };
    } catch (err) {
      return {
        ok: false,
        error: { code: err.code || 'BAD_CONFIG', message: err.message || '保存失败' },
        config: ai.publicInfo(store),
      };
    }
  });

  ipcMain.handle('ai:test', async () => {
    const info = ai.publicInfo(store);
    if (!info.configured) {
      return { ok: false, error: { code: 'NO_CONFIG', message: '先填完整模型地址、模型名和 API Key' } };
    }
    try {
      const result = await ai.testConfig({
        baseUrl: info.baseUrl,
        model: info.model,
        apiKey: ai.keyFor(store),
      });
      return { ok: true, ...result };
    } catch (err) {
      return {
        ok: false,
        error: { code: err.code || 'AI_FAILED', message: err.message || '连接测试失败' },
      };
    }
  });

  ipcMain.handle('ai:run', async (_event, payload) => {
    try {
      return await tools.runTool(store, payload || {});
    } catch (err) {
      return { error: { code: err.code || 'TOOL_FAILED', message: err.message || '工具运行失败' } };
    }
  });
}

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  if (isScreenshot) seedDemo();

  registerBackdropProtocol();
  registerIpc();
  createSplash();
  createMain();
  if (!isScreenshot) createTray();
  if (!isScreenshot && store.settings.calendarUrl) {
    refreshCalendar({ silent: true });
  }

  splashDone = false;
  // finishSplash is scheduled from splashWin's ready-to-show so the moon
  // animation always gets its full run regardless of Electron boot time.

  if (isScreenshot) {
    // Sequence starts from finishSplash once the main window is shown.
  } else {
    try {
      globalShortcut.register('Alt+Shift+M', toggleWindow);
    } catch (err) {
      log('hotkey failed:', err.message);
    }
  }

  app.on('activate', showWindow);
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('will-quit', () => {
  if (pinTimer) clearInterval(pinTimer);
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (isScreenshot) app.quit();
});

process.on('uncaughtException', (err) => {
  log('uncaught:', err.stack || err.message);
});
process.on('unhandledRejection', (err) => {
  log('unhandled rejection:', err && (err.stack || err.message));
});