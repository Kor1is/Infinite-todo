'use strict';

/* Infinite Todo · minimal dark calendar renderer */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_NAMES = [
  '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
];

const query = new URLSearchParams(location.search);
const forcedMonth = /^\d{4}-\d{2}$/.test(query.get('month') || '') ? query.get('month') : '';
const forcedToday = /^\d{4}-\d{2}-\d{2}$/.test(query.get('today') || '') ? query.get('today') : '';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDate(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(key, n) {
  const d = parseDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

function todayKey() {
  return dateKey(new Date());
}

function monthKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function monthTitle(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

function weekdayName(key) {
  return WEEKDAYS[parseDate(key).getDay()];
}

function isSameMonth(key, monthDate) {
  return key.slice(0, 7) === monthKey(monthDate);
}

function buildMonthGrid(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const start = new Date(year, monthIndex, 1 - first.getDay());
  const out = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    out.push(dateKey(d));
  }
  return out;
}

function lunarInfo(key) {
  return (window.LUNAR_DATA && window.LUNAR_DATA.lunar && window.LUNAR_DATA.lunar[key]) || null;
}

function subParts(key, outside) {
  const data = window.LUNAR_DATA || {};
  const lunar = lunarInfo(key);
  const festival = data.festivals && data.festivals[key];
  const term = data.terms && data.terms[key];
  const workday = data.workdays && data.workdays[key];

  if (!outside && festival) {
    const parts = [{ text: festival.label, cls: 'is-festival' }];
    if (festival.off) parts.push({ text: '·休', cls: 'is-off' });
    return parts;
  }
  if (!outside && term) {
    return [{ text: term, cls: 'is-term' }];
  }
  if (!outside && workday && lunar) {
    return [{ text: lunar.d, cls: '' }, { text: '·班', cls: 'is-work' }];
  }
  if (lunar) {
    return [{ text: `${lunar.m}${lunar.d}`, cls: '' }];
  }
  return [{ text: '', cls: '' }];
}

function subText(key) {
  return subParts(key, false).map((p) => p.text).join('');
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function iconCheck() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M2.2 6.2l2.4 2.4 5.2-5.2');
  svg.appendChild(path);
  return svg;
}

const state = {
  todos: [],
  events: [],
  settings: {
    mode: 'desktop',
    launchAtLogin: false,
    hideCompleted: false,
  },
  meta: {
    version: '1.0.0',
    desktopSupported: true,
    notice: '',
    calendar: { url: '', status: 'idle', lastSync: null, error: '', count: 0 },
    ai: {
      configured: false, baseUrl: '', model: '', hasKey: false, encryption: false,
      defaultBaseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat',
    },
  },
  currentMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDate: null,
  focusDate: null,
  today: forcedToday || todayKey(),
  noteDate: forcedToday || todayKey(),
  dayOpen: false,
  settingsOpen: false,
  clockOpen: false,
  toolsOpen: false,
};

if (forcedMonth) {
  const [y, m] = forcedMonth.split('-').map(Number);
  state.currentMonth = new Date(y, m - 1, 1);
}
state.focusDate =
  state.selectedDate ||
  (isSameMonth(state.today, state.currentMonth) ? state.today : dateKey(state.currentMonth));

const els = {
  monthTitle: $('#monthTitle'),
  calendar: $('#calendar'),
  prev: $('#prevMonth'),
  next: $('#nextMonth'),
  today: $('#todayBtn'),
  openSettings: $('#openSettings'),
  dayOverlay: $('#dayOverlay'),
  dayTitle: $('#dayTitle'),
  dayMeta: $('#dayMeta'),
  dayEvents: $('#dayEvents'),
  dayTodos: $('#dayTodos'),
  eventCount: $('#eventCount'),
  todoCount: $('#todoCount'),
  closeDay: $('#closeDay'),
  todoForm: $('#todoForm'),
  todoInput: $('#todoInput'),
  settingsOverlay: $('#settingsOverlay'),
  closeSettings: $('#closeSettings'),
  modeList: $('#modeList'),
  modeNote: $('#modeNote'),
  launchToggle: $('#launchToggle'),
  calendarUrl: $('#calendarUrl'),
  calendarStatus: $('#calendarStatus'),
  connectCalendar: $('#connectCalendar'),
  refreshCalendar: $('#refreshCalendar'),
  disconnectCalendar: $('#disconnectCalendar'),
  versionText: $('#versionText'),
  hideWindow: $('#hideWindow'),
  toast: $('#toast'),
  calendarView: $('#calendarView'),
  noteView: $('#noteView'),
  noteModeBtn: $('#noteModeBtn'),
  noteModeLabel: $('#noteModeLabel'),
  noteDate: $('#noteDate'),
  noteWeekday: $('#noteWeekday'),
  noteLunar: $('#noteLunar'),
  noteEvents: $('#noteEvents'),
  noteTodos: $('#noteTodos'),
  noteEventCount: $('#noteEventCount'),
  noteTodoCount: $('#noteTodoCount'),
  notePrev: $('#notePrev'),
  noteNext: $('#noteNext'),
  noteToday: $('#noteToday'),
  noteTodoForm: $('#noteTodoForm'),
  noteTodoInput: $('#noteTodoInput'),
  noteExpand: $('#noteExpand'),
  immersionBtn: $('#immersionBtn'),
  countdownBtn: $('#countdownBtn'),
  immersiveView: $('#immersiveView'),
  toolsView: $('#toolsView'),
  toolsBtn: $('#toolsBtn'),
  aiStatus: $('#aiStatus'),
  aiCryptoNote: $('#aiCryptoNote'),
  aiBaseUrl: $('#aiBaseUrl'),
  aiModel: $('#aiModel'),
  aiKey: $('#aiKey'),
  aiSave: $('#aiSave'),
  aiTest: $('#aiTest'),
  aiClearKey: $('#aiClearKey'),
  aiMessage: $('#aiMessage'),
};

let toastTimer = null;
let lastFocused = null;

/* ---------- data helpers ---------- */

function todosFor(key) {
  return state.todos.filter((t) => t.date === key);
}

function eventsFor(key) {
  return state.events
    .filter((e) => e.date === key)
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return String(a.time || '').localeCompare(String(b.time || ''));
    });
}

function countFor(key) {
  return { todos: todosFor(key), events: eventsFor(key) };
}

/* ---------- calendar ---------- */

function renderCalendar() {
  const year = state.currentMonth.getFullYear();
  const month = state.currentMonth.getMonth();
  const grid = buildMonthGrid(year, month);
  const frag = document.createDocumentFragment();

  els.monthTitle.textContent = monthTitle(state.currentMonth);
  els.calendar.setAttribute('aria-label', `${monthTitle(state.currentMonth)}月历`);

  for (const key of grid) {
    const outside = !isSameMonth(key, state.currentMonth);
    const selected = state.selectedDate === key;
    const today = state.today === key;
    const { todos, events } = countFor(key);

    const cell = el('button', 'day');
    cell.type = 'button';
    cell.dataset.date = key;
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-label', [
      `${key.slice(0, 4)}年${Number(key.slice(5, 7))}月${Number(key.slice(8, 10))}日`,
      weekdayName(key),
      subText(key),
      events.length ? `${events.length}个日程` : '',
      todos.length ? `${todos.length}条待办` : '',
    ].filter(Boolean).join('，'));
    cell.setAttribute('aria-selected', selected ? 'true' : 'false');
    if (today) cell.setAttribute('aria-current', 'date');
    if (outside) cell.classList.add('is-outside');
    if (selected) cell.classList.add('is-selected');
    if (today) cell.classList.add('is-today');
    cell.tabIndex = state.focusDate === key ? 0 : -1;

    const num = el('span', 'day-num', String(Number(key.slice(8, 10))));
    const sub = el('span', 'day-sub');
    for (const part of subParts(key, outside)) {
      sub.appendChild(el('span', part.cls, part.text));
    }
    cell.appendChild(num);
    cell.appendChild(sub);

    if (events.length || todos.length) {
      const status = el('span', 'day-status');
      status.setAttribute('aria-hidden', 'true');
      if (events.length) {
        const dots = el('span', 'event-dots');
        for (let i = 0; i < Math.min(events.length, 3); i += 1) dots.appendChild(el('i'));
        status.appendChild(dots);
      }
      if (todos.length) {
        const done = todos.filter((t) => t.done).length;
        const badge = el('span', 'todo-badge');
        if (done === todos.length) {
          badge.classList.add('is-done');
          badge.appendChild(iconCheck());
        } else if (done > 0) {
          badge.classList.add('is-partial');
        }
        status.appendChild(badge);
      }
      cell.appendChild(status);
    }

    cell.addEventListener('click', () => {
      openDay(key);
    });
    frag.appendChild(cell);
  }

  els.calendar.replaceChildren(frag);
}

function focusCell(key, { select = false } = {}) {
  state.focusDate = key;
  if (select) state.selectedDate = key;
  const cell = $(`.day[data-date="${key}"]`);
  if (cell) {
    $$('.day', els.calendar).forEach((d) => {
      d.tabIndex = d === cell ? 0 : -1;
    });
    cell.focus({ preventScroll: true });
  }
}

function moveFocus(delta) {
  const base = state.focusDate || state.selectedDate || state.today;
  const next = addDays(base, delta);
  state.focusDate = next;
  if (!isSameMonth(next, state.currentMonth)) {
    state.currentMonth = new Date(parseDate(next).getFullYear(), parseDate(next).getMonth(), 1);
    renderCalendar();
  }
  focusCell(next);
}

/* ---------- day detail ---------- */

function openDay(key) {
  state.selectedDate = key;
  state.focusDate = key;
  lastFocused = document.activeElement;

  if (!isSameMonth(key, state.currentMonth)) {
    const d = parseDate(key);
    state.currentMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  renderCalendar();
  renderDay();

  els.dayOverlay.hidden = false;
  state.dayOpen = true;
  els.closeDay.focus({ preventScroll: true });
}

function closeDay() {
  if (els.dayOverlay.hidden) return;
  els.dayOverlay.hidden = true;
  state.dayOpen = false;
  state.selectedDate = null;
  renderCalendar();
  if (lastFocused && document.contains(lastFocused)) lastFocused.focus({ preventScroll: true });
}

function renderDay() {
  const key = state.selectedDate;
  if (!key) return;
  const d = parseDate(key);
  const yearPrefix = d.getFullYear() !== new Date(state.today).getFullYear()
    ? `${d.getFullYear()}年`
    : '';
  els.dayTitle.textContent = `${yearPrefix}${d.getMonth() + 1}月${d.getDate()}日`;

  const meta = [weekdayName(key), `农历${subText(key)}`];
  const data = window.LUNAR_DATA || {};
  if (data.terms && data.terms[key]) meta[1] = data.terms[key];
  if (data.festivals && data.festivals[key]) meta[1] = data.festivals[key].label;
  els.dayMeta.textContent = meta.join(' · ');

  const events = eventsFor(key);
  els.dayEvents.replaceChildren();
  els.eventCount.textContent = events.length ? `${events.length} 项` : '';
  if (!events.length) {
    els.dayEvents.appendChild(el('div', 'event-empty', '这一天没有日程'));
  } else {
    for (const event of events) {
      const row = el('div', 'event-row');
      row.appendChild(el('span', 'event-time', event.allDay ? '全天' : event.time || ''));
      row.appendChild(el('span', 'event-title', event.title));
      els.dayEvents.appendChild(row);
    }
  }

  const todos = todosFor(key);
  const done = todos.filter((t) => t.done).length;
  els.todoCount.textContent = todos.length ? `${done}/${todos.length}` : '';
  els.dayTodos.replaceChildren();
  if (!todos.length) {
    els.dayTodos.appendChild(el('div', 'todo-empty', '还没有待办，下面添加一条。'));
  } else {
    for (const todo of todos) {
      const row = el('div', `todo-row${todo.done ? ' is-done' : ''}`);
      const check = el('button', 'todo-check');
      check.type = 'button';
      check.setAttribute('aria-label', todo.done ? `标记“${todo.title}”为未完成` : `完成“${todo.title}”`);
      check.setAttribute('aria-pressed', todo.done ? 'true' : 'false');
      check.appendChild(iconCheck());
      check.addEventListener('click', () => toggleTodo(todo.id));
      row.appendChild(check);

      const title = el('span', 'todo-title', todo.title);
      row.appendChild(title);

      const del = el('button', 'todo-del', '×');
      del.type = 'button';
      del.setAttribute('aria-label', `删除“${todo.title}”`);
      del.addEventListener('click', () => deleteTodo(todo.id));
      row.appendChild(del);
      els.dayTodos.appendChild(row);
    }
  }
}

async function toggleTodo(id) {
  const todo = state.todos.find((t) => t.id === id);
  if (!todo) return;
  const next = state.todos.map((t) => {
    if (t.id !== id) return t;
    const done = !t.done;
    return { ...t, done, completedAt: done ? Date.now() : null };
  });
  state.todos = next;
  renderCalendar();
  renderDay();
  if (state.settings.noteMode) renderNote();
  await persistTodos(next);
}

async function deleteTodo(id) {
  const todo = state.todos.find((t) => t.id === id);
  if (!todo) return;
  const next = state.todos.filter((t) => t.id !== id);
  state.todos = next;
  renderCalendar();
  renderDay();
  if (state.settings.noteMode) renderNote();
  await persistTodos(next);
  toast('已删除一条待办');
}

async function addTodo(title, dateOverride = null) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  const targetDate = dateOverride || state.selectedDate;
  if (!clean || !targetDate) return;
  const todo = {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: clean,
    done: false,
    date: targetDate,
    createdAt: Date.now(),
    completedAt: null,
  };
  const next = [todo, ...state.todos];
  state.todos = next;
  renderCalendar();
  renderDay();
  if (state.settings.noteMode) renderNote();
  els.todoInput.value = '';
  els.todoInput.focus();
  await persistTodos(next);
}

async function persistTodos(next) {
  if (!window.moon || typeof window.moon.saveTodos !== 'function') return;
  try {
    const response = await window.moon.saveTodos(next);
    applyState(response, { keepView: true });
  } catch (err) {
    toast(`保存失败：${err.message || '未知错误'}`);
  }
}

/* ---------- month navigation ---------- */

function changeMonth(delta) {
  const d = state.currentMonth;
  state.currentMonth = new Date(d.getFullYear(), d.getMonth() + delta, 1);
  state.selectedDate = null;
  state.focusDate = isSameMonth(state.today, state.currentMonth)
    ? state.today
    : dateKey(state.currentMonth);
  if (state.dayOpen) closeDay();
  renderCalendar();
}

function goToday() {
  const d = parseDate(state.today);
  state.currentMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  state.selectedDate = state.today;
  state.focusDate = state.today;
  renderCalendar();
  if (state.dayOpen) {
    renderDay();
  } else {
    focusCell(state.today, { select: true });
  }
}

/* ---------- settings ---------- */

function calendarMeta() {
  return state.meta.calendar || { url: '', status: 'idle', lastSync: null, error: '', count: 0 };
}

function openSettings() {
  if (!state.settingsOpen) lastFocused = document.activeElement;
  state.settingsOpen = true;
  renderSettings();
  els.settingsOverlay.hidden = false;
  els.closeSettings.focus({ preventScroll: true });
}

function closeSettings() {
  if (els.settingsOverlay.hidden) return;
  els.settingsOverlay.hidden = true;
  state.settingsOpen = false;
  if (lastFocused && document.contains(lastFocused)) lastFocused.focus({ preventScroll: true });
}

function renderSettings() {
  for (const row of $$('.mode-row', els.modeList)) {
    const active = row.dataset.mode === state.settings.mode;
    row.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  els.launchToggle.setAttribute('aria-pressed', state.settings.launchAtLogin ? 'true' : 'false');
  els.versionText.textContent = `Infinite Todo v${state.meta.version || '1.0.0'}`;
  els.modeNote.textContent = state.meta.notice || '';

  const cal = calendarMeta();
  els.calendarUrl.value = cal.url || '';
  els.calendarStatus.classList.remove('is-error');
  if (cal.status === 'syncing') {
    els.calendarStatus.textContent = '正在同步…';
  } else if (cal.status === 'ok') {
    els.calendarStatus.textContent = cal.lastSync
      ? `已同步 · ${cal.count || 0} 个日程 · ${formatClock(cal.lastSync)}`
      : `已同步 · ${cal.count || 0} 个日程`;
  } else if (cal.status === 'error') {
    els.calendarStatus.textContent = `同步失败：${cal.error || '请检查链接'}`;
    els.calendarStatus.classList.add('is-error');
  } else if (cal.url) {
    els.calendarStatus.textContent = '等待同步';
  } else {
    els.calendarStatus.textContent = '未连接';
  }

  const hasUrl = Boolean(cal.url);
  els.connectCalendar.textContent = hasUrl ? '保存' : '连接';
  els.refreshCalendar.hidden = !hasUrl;
  els.disconnectCalendar.hidden = !hasUrl;

  renderAiSettings();
}

function aiMeta() {
  return state.meta.ai || {
    configured: false, baseUrl: '', model: '', hasKey: false, encryption: false,
    defaultBaseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat',
  };
}

function renderAiSettings() {
  if (!els.aiStatus) return;
  const ai = aiMeta();
  const baseUrl = ai.baseUrl || ai.defaultBaseUrl || '';
  const model = ai.model || ai.defaultModel || '';
  if (document.activeElement !== els.aiBaseUrl) els.aiBaseUrl.value = baseUrl;
  if (document.activeElement !== els.aiModel) els.aiModel.value = model;
  if (els.aiKey && document.activeElement !== els.aiKey) els.aiKey.value = '';
  els.aiKey.placeholder = ai.hasKey ? '已保存 · 留空即保留' : 'sk-…（只存本机）';
  els.aiStatus.textContent = ai.configured
    ? 'AI 已连接 · ' + (ai.model || '未知模型')
    : (ai.hasKey ? '还没填完整，当前仍是本地基础模式' : '本地基础模式 · 无需 Key 也能用');
  els.aiStatus.classList.toggle('is-error', Boolean(ai.hasKey && !ai.configured));
  if (els.aiCryptoNote) {
    els.aiCryptoNote.textContent = ai.hasKey
      ? (ai.encryption === false ? 'Key 未加密存储（系统不支持）' : 'Key 已加密存储')
      : '';
    els.aiCryptoNote.hidden = !ai.hasKey;
  }
  if (els.aiClearKey) els.aiClearKey.disabled = !ai.hasKey;
}

function setAiMessage(message, kind = '') {
  if (!els.aiMessage) return;
  els.aiMessage.textContent = message || '';
  els.aiMessage.classList.toggle('is-ok', kind === 'ok');
  els.aiMessage.classList.toggle('is-error', kind === 'error');
}

function adoptAiResponse(response) {
  if (!response) return;
  const info = response.config || (response.state && response.state.meta && response.state.meta.ai);
  if (info) state.meta.ai = { ...aiMeta(), ...info };
  if (response.state) applyState(response.state, { keepView: true });
  else renderAiSettings();
  if (window.MoonTools && typeof window.MoonTools.refreshAi === 'function') window.MoonTools.refreshAi();
}

async function saveAiConfig() {
  if (!window.moon || typeof window.moon.aiSaveConfig !== 'function') return;
  const baseUrl = String(els.aiBaseUrl.value || '').trim();
  const model = String(els.aiModel.value || '').trim();
  const apiKey = String(els.aiKey.value || '').trim();
  els.aiSave.disabled = true;
  setAiMessage('正在保存…');
  try {
    const patch = { baseUrl, model };
    if (apiKey) patch.apiKey = apiKey;
    const response = await window.moon.aiSaveConfig(patch);
    adoptAiResponse(response);
    els.aiKey.value = '';
    if (response && response.ok) {
      const ai = aiMeta();
      setAiMessage(ai.configured ? '已保存，AI 模式已开启。' : '已保存。填完地址、模型和 Key 后即可使用 AI。', 'ok');
      toast('AI 配置已保存');
    } else {
      setAiMessage((response && response.error && response.error.message) || '保存失败', 'error');
    }
    renderAiSettings();
  } catch (err) {
    setAiMessage('保存失败：' + (err.message || '未知错误'), 'error');
  } finally {
    els.aiSave.disabled = false;
  }
}

async function clearAiKey() {
  if (!window.moon || typeof window.moon.aiSaveConfig !== 'function') return;
  els.aiClearKey.disabled = true;
  try {
    const response = await window.moon.aiSaveConfig({ clearKey: true, apiKey: '' });
    adoptAiResponse(response);
    setAiMessage('Key 已清除，回到本地基础模式。', 'ok');
    renderAiSettings();
  } catch (err) {
    setAiMessage('清除失败：' + (err.message || '未知错误'), 'error');
  } finally {
    els.aiClearKey.disabled = false;
  }
}

async function testAiConfig() {
  if (!window.moon || typeof window.moon.aiTestConfig !== 'function') return;
  els.aiTest.disabled = true;
  setAiMessage('正在测试连接…');
  try {
    const response = await window.moon.aiTestConfig();
    if (response && response.ok) {
      setAiMessage('连接正常' + (response.latencyMs ? ' · ' + response.latencyMs + 'ms' : '') + (response.message ? ' · ' + response.message : ''), 'ok');
    } else {
      setAiMessage((response && response.error && response.error.message) || '连接失败', 'error');
    }
  } catch (err) {
    setAiMessage('连接失败：' + (err.message || '未知错误'), 'error');
  } finally {
    els.aiTest.disabled = false;
  }
}


function formatClock(ts) {
  try {
    return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

async function saveSettings(patch) {
  if (!window.moon || typeof window.moon.saveSettings !== 'function') {
    state.settings = { ...state.settings, ...patch };
    renderSettings();
    return;
  }
  try {
    const response = await window.moon.saveSettings(patch);
    if (response && response.state) {
      applyState(response.state, { keepView: true });
      if (response.warning) toast(response.warning, 2600);
    }
    renderSettings();
  } catch (err) {
    toast(`设置失败：${err.message || '未知错误'}`);
  }
}

async function connectCalendar() {
  const url = els.calendarUrl.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    toast('请填入以 http:// 或 https:// 开头的 ICS 订阅地址', 2600);
    els.calendarUrl.focus();
    return;
  }
  if (!window.moon || typeof window.moon.calendarConnect !== 'function') {
    toast('日历同步仅在桌面版可用');
    return;
  }
  els.connectCalendar.disabled = true;
  els.connectCalendar.textContent = '连接中…';
  try {
    const response = await window.moon.calendarConnect(url);
    if (response && response.state) applyState(response.state, { keepView: true });
    renderSettings();
    if (response && response.ok) toast('日历已连接');
    else toast(`连接失败：${(response && response.error) || '请检查链接'}`, 3000);
  } catch (err) {
    toast(`连接失败：${err.message || '未知错误'}`, 3000);
  } finally {
    els.connectCalendar.disabled = false;
    renderSettings();
  }
}

async function refreshCalendar() {
  if (!window.moon || typeof window.moon.calendarRefresh !== 'function') return;
  els.refreshCalendar.disabled = true;
  try {
    const response = await window.moon.calendarRefresh();
    if (response && response.state) applyState(response.state, { keepView: true });
    renderSettings();
    if (response && response.ok) toast('日程已更新');
  } catch (err) {
    toast(`刷新失败：${err.message || '未知错误'}`, 3000);
  } finally {
    els.refreshCalendar.disabled = false;
    renderSettings();
  }
}

async function disconnectCalendar() {
  if (!window.moon || typeof window.moon.calendarDisconnect !== 'function') return;
  try {
    const response = await window.moon.calendarDisconnect();
    if (response && response.state) applyState(response.state, { keepView: true });
    renderSettings();
    toast('已断开日历');
  } catch (err) {
    toast(`断开失败：${err.message || '未知错误'}`);
  }
}

/* ---------- immersive clock view ---------- */

function syncViewVisibility() {
  const tools = Boolean(state.toolsOpen);
  const clock = Boolean(state.clockOpen) && !tools;
  const note = Boolean(state.settings.noteMode) && !clock && !tools;
  document.body.classList.toggle('is-note-mode', note);
  document.body.classList.toggle('is-clock-mode', clock);
  if (els.calendarView) els.calendarView.hidden = note || clock || tools;
  if (els.noteView) els.noteView.hidden = !note;
  if (els.immersiveView) els.immersiveView.hidden = !clock;
  if (els.toolsView) els.toolsView.hidden = !tools;
  if (els.noteModeBtn) els.noteModeBtn.setAttribute('aria-pressed', note ? 'true' : 'false');
  if (els.noteModeLabel) els.noteModeLabel.textContent = note ? '小纸条中' : '小纸条';
  if (els.immersionBtn) els.immersionBtn.setAttribute('aria-pressed', clock ? 'true' : 'false');
  if (!clock && els.immersionBtn) els.immersionBtn.removeAttribute('aria-pressed');
  if (els.toolsBtn) els.toolsBtn.setAttribute('aria-pressed', tools ? 'true' : 'false');
  if (tools && window.MoonTools && !window.MoonTools.getState().open) window.MoonTools.open();
}

async function enterTools() {
  closeSettings();
  closeDay();
  if (window.MoonClock && window.MoonClock.isPanelOpen()) window.MoonClock.closePanel();
  if (state.clockOpen) setClockVisible(false);
  if (state.settings.noteMode) await toggleNoteMode();
  state.toolsOpen = true;
  syncViewVisibility();
  if (window.MoonTools) window.MoonTools.open();
}

function closeTools() {
  const toolState = window.MoonTools && typeof window.MoonTools.getState === 'function' ? window.MoonTools.getState() : null;
  if (!state.toolsOpen && !(toolState && toolState.open)) return;
  state.toolsOpen = false;
  if (window.MoonTools) window.MoonTools.close();
  syncViewVisibility();
  if (els.toolsBtn) els.toolsBtn.focus({ preventScroll: true });
}

function setClockVisible(enabled, { mode = 'clock', panel = false } = {}) {
  const on = Boolean(enabled);
  if (on) {
    closeDay();
    closeSettings();
    closeTools();
  }
  state.clockOpen = on;
  syncViewVisibility();
  if (on) {
    if (window.MoonClock) {
      window.MoonClock.activate({ mode, panel: Boolean(panel) });
    }
  } else if (window.MoonClock) {
    window.MoonClock.deactivate();
  }
}

async function enterClock(options = {}) {
  if (state.settings.noteMode) {
    await toggleNoteMode();
  }
  setClockVisible(true, options);
}

function openCountdown() {
  if (state.clockOpen) {
    if (window.MoonClock) {
      window.MoonClock.setMode('countdown');
      window.MoonClock.showCountdownPanel();
    }
    return;
  }
  enterClock({ mode: 'countdown', panel: true });
}

/* ---------- compact note ---------- */

function setNoteVisible(enabled) {
  const on = Boolean(enabled);
  if (!on && document.body.classList.contains('is-note-mode')) {
    const key = state.noteDate || state.today;
    state.selectedDate = key;
    state.focusDate = key;
    state.currentMonth = new Date(parseDate(key).getFullYear(), parseDate(key).getMonth(), 1);
    renderCalendar();
  }
  if (on && state.clockOpen) setClockVisible(false);
  if (on && state.toolsOpen) closeTools();
  state.settings.noteMode = on;
  syncViewVisibility();
  if (on) renderNote();
}

function noteLunarLabel(key) {
  const data = window.LUNAR_DATA || {};
  if (data.festivals && data.festivals[key]) {
    return '农历' + subText(key) + ' · ' + data.festivals[key].label;
  }
  if (data.terms && data.terms[key]) return data.terms[key];
  return '农历' + subText(key);
}

function renderNote() {
  const key = state.noteDate || state.today;
  const d = parseDate(key);
  els.noteDate.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
  els.noteWeekday.textContent = weekdayName(key);
  els.noteLunar.textContent = noteLunarLabel(key);

  const events = eventsFor(key);
  els.noteEvents.replaceChildren();
  els.noteEventCount.textContent = events.length ? String(events.length) : '';
  if (!events.length) {
    els.noteEvents.appendChild(el('div', 'note-empty', '今天没有日程，留一点空白。'));
  } else {
    for (const event of events) {
      const row = el('div', 'note-event-row');
      row.appendChild(el('span', 'note-event-time', event.allDay ? '全天' : event.time || ''));
      row.appendChild(el('span', 'note-event-title', event.title));
      els.noteEvents.appendChild(row);
    }
  }

  const todos = todosFor(key);
  const done = todos.filter((t) => t.done).length;
  els.noteTodoCount.textContent = todos.length ? done + '/' + todos.length : '';
  els.noteTodos.replaceChildren();
  if (!todos.length) {
    els.noteTodos.appendChild(el('div', 'note-empty', '还没有待办，写一件小事吧。'));
  } else {
    for (const todo of todos) {
      const row = el('div', 'note-todo-row' + (todo.done ? ' is-done' : ''));
      const check = el('button', 'note-todo-check');
      check.type = 'button';
      check.setAttribute('aria-label', todo.done ? '标记“' + todo.title + '”为未完成' : '完成“' + todo.title + '”');
      check.setAttribute('aria-pressed', todo.done ? 'true' : 'false');
      check.appendChild(iconCheck());
      check.addEventListener('click', () => toggleTodo(todo.id));
      row.appendChild(check);
      row.appendChild(el('span', 'note-todo-title', todo.title));
      const del = el('button', 'note-todo-del', '×');
      del.type = 'button';
      del.setAttribute('aria-label', '删除“' + todo.title + '”');
      del.addEventListener('click', () => deleteTodo(todo.id));
      row.appendChild(del);
      els.noteTodos.appendChild(row);
    }
  }
}

function stepNoteDay(delta) {
  state.noteDate = addDays(state.noteDate || state.today, delta);
  renderNote();
}

async function toggleNoteMode() {
  if (state.clockOpen) setClockVisible(false);
  if (window.moon && typeof window.moon.toggleNoteMode === 'function') {
    try {
      const response = await window.moon.toggleNoteMode();
      if (response && response.state) applyState(response.state, { keepView: true });
    } catch (err) {
      toast('切换小纸条失败：' + (err.message || '未知错误'), 2600);
    }
    return;
  }
  const next = !state.settings.noteMode;
  if (next) state.noteDate = state.selectedDate || state.today;
  state.settings.noteMode = next;
  setNoteVisible(next);
}

/* ---------- state ---------- */

function applyState(next, { keepView = true } = {}) {
  if (!next || typeof next !== 'object') return;
  if (Array.isArray(next.todos)) state.todos = next.todos;
  if (Array.isArray(next.events)) state.events = next.events;
  if (next.settings && typeof next.settings === 'object') {
    state.settings = { ...state.settings, ...next.settings };
  }
  if (next.meta && typeof next.meta === 'object') {
    state.meta = { ...state.meta, ...next.meta };
    state.meta.calendar = {
      ...{ url: '', status: 'idle', lastSync: null, error: '', count: 0 },
      ...(next.meta.calendar || {}),
    };
  }
  if (!keepView && next.currentMonth) {
    state.currentMonth = new Date(next.currentMonth);
  }
  renderCalendar();
  if (state.dayOpen) renderDay();
  if (state.settingsOpen) renderSettings();
  syncViewVisibility();
  document.dispatchEvent(new CustomEvent('moon:state-applied', { detail: state }));
}

function toast(message, duration = 1800) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.hidden = false;
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, duration);
}

/* ---------- events ---------- */

function bindEvents() {
  els.prev.addEventListener('click', () => changeMonth(-1));
  els.next.addEventListener('click', () => changeMonth(1));
  els.today.addEventListener('click', goToday);
  els.openSettings.addEventListener('click', openSettings);
  els.closeSettings.addEventListener('click', closeSettings);
  els.closeDay.addEventListener('click', closeDay);

  els.dayOverlay.addEventListener('click', (event) => {
    if (event.target === els.dayOverlay) closeDay();
  });
  els.settingsOverlay.addEventListener('click', (event) => {
    if (event.target === els.settingsOverlay) closeSettings();
  });

  els.todoForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addTodo(els.todoInput.value);
  });

  els.modeList.addEventListener('click', (event) => {
    const row = event.target.closest('.mode-row');
    if (!row) return;
    saveSettings({ mode: row.dataset.mode });
  });

  els.launchToggle.addEventListener('click', () => {
    saveSettings({ launchAtLogin: !state.settings.launchAtLogin });
  });

  els.connectCalendar.addEventListener('click', connectCalendar);
  els.refreshCalendar.addEventListener('click', refreshCalendar);
  els.disconnectCalendar.addEventListener('click', disconnectCalendar);
  els.hideWindow.addEventListener('click', () => {
    if (window.moon && typeof window.moon.windowAction === 'function') {
      window.moon.windowAction('hide');
    }
  });

  els.noteModeBtn.addEventListener('click', toggleNoteMode);
  if (els.toolsBtn) {
    els.toolsBtn.addEventListener('click', () => {
      if (state.toolsOpen) closeTools();
      else enterTools();
    });
  }
  document.addEventListener('moon:request-tools-close', closeTools);
  if (els.immersionBtn) {
    els.immersionBtn.addEventListener('click', () => {
      if (state.clockOpen) setClockVisible(false);
      else enterClock({ mode: 'clock' });
    });
  }
  if (els.countdownBtn) els.countdownBtn.addEventListener('click', openCountdown);
  document.addEventListener('moon:request-clock-close', () => {
    setClockVisible(false);
  });
  els.noteExpand.addEventListener('click', toggleNoteMode);
  els.notePrev.addEventListener('click', () => stepNoteDay(-1));
  els.noteNext.addEventListener('click', () => stepNoteDay(1));
  els.noteToday.addEventListener('click', () => {
    state.noteDate = state.today;
    renderNote();
  });
  els.noteTodoForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addTodo(els.noteTodoInput.value, state.noteDate);
    els.noteTodoInput.value = '';
    els.noteTodoInput.focus();
  });

  if (els.aiSave) els.aiSave.addEventListener('click', saveAiConfig);
  if (els.aiClearKey) els.aiClearKey.addEventListener('click', clearAiKey);
  if (els.aiTest) els.aiTest.addEventListener('click', testAiConfig);
  if (els.aiKey) {
    els.aiKey.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); saveAiConfig(); }
    });
  }

  function setWindowChrome(info) {
    const maximized = Boolean(info && (info.maximized || info.fullscreen));
    document.body.classList.toggle('is-maximized', maximized);
    const button = document.querySelector('.win-control[data-window-action="zoom"]');
    if (button) {
      button.setAttribute('aria-label', maximized ? '还原窗口' : '最大化');
      button.title = maximized ? '还原窗口' : '最大化';
    }
  }

  for (const button of $$('[data-window-action]')) {
    button.addEventListener('click', async () => {
      if (!window.moon || typeof window.moon.windowAction !== 'function') return;
      const result = await window.moon.windowAction(button.dataset.windowAction);
      if (button.dataset.windowAction === 'zoom' && result && typeof result.maximized === 'boolean') {
        setWindowChrome({ maximized: result.maximized });
      }
    });
  }

  // Double-clicking the drag bar toggles maximize, like a native title bar.
  const bar = document.getElementById('windowBar');
  if (bar) {
    bar.addEventListener('dblclick', (event) => {
      if (event.target.closest('button, input, select, a')) return;
      if (window.moon && typeof window.moon.windowAction === 'function') {
        window.moon.windowAction('zoom').then((result) => {
          if (result && typeof result.maximized === 'boolean') setWindowChrome({ maximized: result.maximized });
        });
      }
    });
  }

  if (window.moon && typeof window.moon.onWindowChrome === 'function') {
    window.moon.onWindowChrome(setWindowChrome);
  }

  els.calendar.addEventListener('keydown', (event) => {
    const map = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (map[event.key]) {
      event.preventDefault();
      moveFocus(map[event.key]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(-parseDate(state.focusDate || state.today).getDay());
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(6 - parseDate(state.focusDate || state.today).getDay());
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.settingsOverlay.hidden) closeSettings();
      else if (!els.dayOverlay.hidden) closeDay();
      else if (window.MoonClock && window.MoonClock.isPanelOpen()) window.MoonClock.closePanel();
      else if (state.toolsOpen) closeTools();
      else if (state.clockOpen) setClockVisible(false);
    }
    if ((event.ctrlKey || event.metaKey) && event.key === ',') {
      event.preventDefault();
      openSettings();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't') {
      event.preventDefault();
      goToday();
    }
  });
}

/* ---------- boot ---------- */

async function boot() {
  bindEvents();
  renderCalendar();
  if (window.moon && typeof window.moon.onState === 'function') {
    window.moon.onState((next) => applyState(next, { keepView: true }));
  }
  if (window.moon && typeof window.moon.onOpenSettings === 'function') {
    window.moon.onOpenSettings(openSettings);
  }

  if (window.moon && typeof window.moon.getState === 'function') {
    try {
      applyState(await window.moon.getState(), { keepView: true });
    } catch (err) {
      toast(`读取数据失败：${err.message || '未知错误'}`, 3000);
    }
  }

  const cal = calendarMeta();
  if (cal.status === 'error' && cal.error) {
    toast(`日历同步失败：${cal.error}`, 3000);
  }

  const d = parseDate(state.today);
  const current = new Date();
  if (d.getFullYear() !== current.getFullYear() || d.getMonth() !== current.getMonth()) {
    // Screenshot / demo time can legitimately differ; keep the requested month.
  }
}

setInterval(() => {
  const next = todayKey();
  if (next !== state.today && !forcedToday) {
    state.today = next;
    renderCalendar();
    if (state.dayOpen) renderDay();
  }
}, 30000);

window.__moonSetMonth = (key) => {
  if (!/^\d{4}-\d{2}$/.test(key)) return;
  const [y, m] = key.split('-').map(Number);
  state.currentMonth = new Date(y, m - 1, 1);
  state.selectedDate = null;
  state.focusDate = isSameMonth(state.today, state.currentMonth)
    ? state.today
    : dateKey(state.currentMonth);
  closeDay();
  closeSettings();
  renderCalendar();
};

window.__moonOpenDay = (key) => openDay(key);
window.__moonEnterClock = (mode = 'clock') => enterClock({ mode, panel: mode === 'countdown' });
window.__moonExitClock = () => setClockVisible(false);
window.__moonOpenCountdown = () => openCountdown();
window.__moonClockSnapshot = () => (window.MoonClock ? window.MoonClock.getSnapshot() : null);
window.__moonSetCountdown = (seconds) => {
  if (!window.MoonClock) return false;
  const total = Math.max(1, Math.min(359999, Math.floor(Number(seconds) || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hs = document.getElementById('cdHours');
  const ms = document.getElementById('cdMinutes');
  const ss = document.getElementById('cdSeconds');
  if (!hs || !ms || !ss) return false;
  hs.value = String(h);
  ms.value = String(m);
  ss.value = String(s);
  document.getElementById('cdStart').click();
  return true;
};
window.__moonSetNote = (on) => {
  if (on) state.noteDate = state.selectedDate || state.noteDate || state.today;
  state.settings.noteMode = Boolean(on);
  setNoteVisible(Boolean(on));
};

boot();