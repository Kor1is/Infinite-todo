'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_SETTINGS = {
  mode: 'desktop',
  launchAtLogin: false,
  hideCompleted: false,
  bounds: null,
  noteMode: false,
  noteBounds: null,
  calendarUrl: '',
  aiBaseUrl: '',
  aiModel: '',
  aiApiKey: '',
  aiApiKeyEnc: '',
  backdrop: null,
};

const BACKDROP_TYPES = ['image'];
const BACKDROP_FITS = ['cover', 'contain', 'fill', 'center', 'tile'];

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalizeBackdrop(value) {
  if (!value || typeof value !== 'object') return null;
  // Video backgrounds are no longer supported; such settings fall back to the starry sky.
  if (value.type && !BACKDROP_TYPES.includes(value.type)) return null;
  const type = 'image';
  const file = String(value.file || '').replace(/[\\/]/g, '').slice(0, 200);
  if (!file) return null;
  return {
    type,
    file,
    name: String(value.name || '背景').slice(0, 160),
    fit: BACKDROP_FITS.includes(value.fit) ? value.fit : 'cover',
    opacity: clampNumber(value.opacity, 0, 100, 100),
    zoom: clampNumber(value.zoom, 50, 200, 100),
    blur: clampNumber(value.blur, 0, 24, 0),
    dim: clampNumber(value.dim, 0, 100, 55),
    starsOverlay: value.starsOverlay !== false,
    addedAt: Number(value.addedAt) || Date.now(),
  };
}

function uid() {
  return crypto.randomBytes(8).toString('hex');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function localDateKey(value) {
  const d = value instanceof Date ? value : new Date(value || Date.now());
  if (Number.isNaN(d.getTime())) return localDateKey(new Date());
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function cleanDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
    ? String(value)
    : localDateKey(Date.now());
}

function cleanTime(value) {
  const text = String(value || '').trim();
  return /^\d{2}:\d{2}$/.test(text) ? text : '';
}

function normalizeTodo(t) {
  return {
    id: typeof t.id === 'string' && t.id ? t.id : uid(),
    title: String(t.title || '').slice(0, 240),
    done: Boolean(t.done),
    date: cleanDate(t.date),
    createdAt: Number(t.createdAt) || Date.now(),
    completedAt: t.done ? Number(t.completedAt) || Date.now() : null,
  };
}

function normalizeEvent(e) {
  const title = String(e.title || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!title) return null;
  return {
    id: typeof e.id === 'string' && e.id ? e.id : uid(),
    title,
    date: cleanDate(e.date),
    time: e.allDay ? '' : cleanTime(e.time),
    allDay: Boolean(e.allDay),
    source: 'ics',
  };
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.todosFile = path.join(dir, 'todos.json');
    this.settingsFile = path.join(dir, 'settings.json');
    this.eventsFile = path.join(dir, 'calendar-events.json');
    this.todos = [];
    this.events = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.load();
  }

  load() {
    fs.mkdirSync(this.dir, { recursive: true });
    this.todos = this.readJson(this.todosFile, []);
    if (!Array.isArray(this.todos)) this.todos = [];
    this.todos = this.todos
      .filter((t) => t && typeof t.title === 'string' && t.title.trim())
      .map(normalizeTodo);

    const events = this.readJson(this.eventsFile, []);
    this.events = Array.isArray(events)
      ? events.map(normalizeEvent).filter(Boolean).slice(0, 3000)
      : [];

    const saved = this.readJson(this.settingsFile, {});
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(saved && typeof saved === 'object' ? saved : {}),
    };
    if (!['desktop', 'top', 'normal'].includes(this.settings.mode)) {
      this.settings.mode = 'desktop';
    }
    this.settings.launchAtLogin = Boolean(this.settings.launchAtLogin);
    this.settings.hideCompleted = Boolean(this.settings.hideCompleted);
    this.settings.noteMode = Boolean(this.settings.noteMode);
    if (!this.settings.noteBounds || typeof this.settings.noteBounds !== 'object') {
      this.settings.noteBounds = null;
    }
    this.settings.calendarUrl = this.cleanUrl(this.settings.calendarUrl);
    this.settings.aiBaseUrl = String(this.settings.aiBaseUrl || '').trim().slice(0, 500);
    this.settings.aiModel = String(this.settings.aiModel || '').trim().slice(0, 120);
    this.settings.aiApiKey = String(this.settings.aiApiKey || '').trim().slice(0, 500);
    this.settings.aiApiKeyEnc = String(this.settings.aiApiKeyEnc || '').trim().slice(0, 4000);
    this.settings.backdrop = normalizeBackdrop(this.settings.backdrop);
  }

  cleanUrl(value) {
    const url = String(value || '').trim().slice(0, 2000);
    return /^https?:\/\//i.test(url) ? url : '';
  }

  readJson(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  writeJson(file, value) {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  addTodo(title, date) {
    const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!clean) return null;
    const todo = {
      id: uid(),
      title: clean,
      done: false,
      date: cleanDate(date),
      createdAt: Date.now(),
      completedAt: null,
    };
    this.todos.unshift(todo);
    this.saveTodos();
    return todo;
  }

  saveTodos(todos) {
    if (Array.isArray(todos)) {
      const fallback = localDateKey(Date.now());
      this.todos = todos
        .filter((t) => t && typeof t.title === 'string' && t.title.trim())
        .map((t) => normalizeTodo({ ...t, date: cleanDate(t.date || fallback) }));
    }
    this.writeJson(this.todosFile, this.todos);
    return this.todos;
  }

  saveEvents(events) {
    this.events = Array.isArray(events)
      ? events.map(normalizeEvent).filter(Boolean).slice(0, 3000)
      : [];
    this.writeJson(this.eventsFile, this.events);
    return this.events;
  }

  saveSettings(patch) {
    if (patch && typeof patch === 'object') {
      const next = { ...this.settings, ...patch };
      if (!['desktop', 'top', 'normal'].includes(next.mode)) next.mode = 'desktop';
      next.launchAtLogin = Boolean(next.launchAtLogin);
      next.hideCompleted = Boolean(next.hideCompleted);
      next.noteMode = Boolean(next.noteMode);
      if (next.noteBounds && typeof next.noteBounds !== 'object') next.noteBounds = null;
      next.calendarUrl = this.cleanUrl(next.calendarUrl);
      next.aiBaseUrl = String(next.aiBaseUrl || '').trim().slice(0, 500);
      next.aiModel = String(next.aiModel || '').trim().slice(0, 120);
      next.aiApiKey = String(next.aiApiKey || '').trim().slice(0, 500);
      next.aiApiKeyEnc = String(next.aiApiKeyEnc || '').trim().slice(0, 4000);
      next.backdrop = 'backdrop' in patch ? normalizeBackdrop(patch.backdrop) : normalizeBackdrop(next.backdrop);
      this.settings = next;
    }
    this.writeJson(this.settingsFile, this.settings);
    return this.settings;
  }

  saveBounds(bounds) {
    if (!bounds || typeof bounds !== 'object') return;
    const { x, y, width, height } = bounds;
    if (![x, y, width, height].every(Number.isFinite)) return;
    this.settings.bounds = { x, y, width, height };
    this.writeJson(this.settingsFile, this.settings);
  }
}

module.exports = {
  Store,
  DEFAULT_SETTINGS,
  uid,
  localDateKey,
  cleanDate,
  normalizeBackdrop,
  BACKDROP_FITS,
};