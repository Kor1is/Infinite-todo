'use strict';

const ICAL = require('ical.js');

const MAX_EVENTS = 3000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateKeyFromParts(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function dateKeyFromJs(date) {
  return dateKeyFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function cleanTitle(value) {
  return String(value || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function normalizeUrl(value) {
  const raw = String(value || '').trim();
  if (/^webcal:\/\//i.test(raw)) return raw.replace(/^webcal:\/\//i, 'https://');
  return raw;
}

async function fetchIcs(url, { timeout = 15000 } = {}) {
  const target = normalizeUrl(url);
  if (!/^https?:\/\//i.test(target)) {
    throw new Error('订阅地址必须以 http:// 或 https:// 开头');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(target, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'InfiniteTodo/1.0 (+desktop calendar)',
        Accept: 'text/calendar, text/plain, */*',
      },
    });
    if (!response.ok) throw new Error(`服务器返回 HTTP ${response.status}`);
    const text = await response.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      throw new Error('这个地址不是有效的 ICS 日历');
    }
    return text;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('连接超时，请检查网络或订阅地址');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function parseIcs(text, { start, end } = {}) {
  const rangeStart = start instanceof Date ? start : new Date(Date.now() - 180 * 86400000);
  const rangeEnd = end instanceof Date ? end : new Date(Date.now() + 365 * 86400000);
  const out = [];
  const seen = new Set();
  let calendar;
  const clean = String(text || '').replace(/^\uFEFF/, '');

  try {
    calendar = new ICAL.Component(ICAL.parse(clean));
  } catch {
    throw new Error('ICS 内容解析失败');
  }

  const vevents = calendar.getAllSubcomponents('vevent');
  for (const vevent of vevents) {
    let event;
    try {
      event = new ICAL.Event(vevent);
    } catch {
      continue;
    }
    const title = cleanTitle(event.summary);
    if (!title) continue;
    const uid = String(event.uid || vevent.getFirstPropertyValue('uid') || title);

    const push = (startTime, startJs) => {
      const allDay = Boolean(startTime && startTime.isDate);
      const date = allDay
        ? dateKeyFromParts(startTime.year, startTime.month, startTime.day)
        : dateKeyFromJs(startJs);
      const time = allDay
        ? ''
        : `${pad2(startJs.getHours())}:${pad2(startJs.getMinutes())}`;
      const key = `${uid}|${date}|${time}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (out.length < MAX_EVENTS) {
        out.push({ id: key, title, date, time, allDay });
      }
    };

    try {
      if (event.isRecurring()) {
        const iterator = event.iterator();
        let next;
        let guard = 0;
        while ((next = iterator.next()) && guard < 4000) {
          guard += 1;
          const js = next.toJSDate();
          if (js > rangeEnd) break;
          if (js >= rangeStart) push(next, js);
        }
      } else {
        const startTime = event.startDate;
        if (!startTime) continue;
        const js = startTime.toJSDate();
        if (js >= rangeStart && js <= rangeEnd) push(startTime, js);
      }
    } catch {
      // Skip malformed events rather than failing the whole calendar.
    }
  }

  out.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.time.localeCompare(b.time);
  });
  return out;
}

function defaultRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - 12, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 24, 0, 23, 59, 59);
  return { start, end };
}

module.exports = { fetchIcs, parseIcs, defaultRange, normalizeUrl };