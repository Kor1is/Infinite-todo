'use strict';

/* Infinite Todo - immersive flip clock and countdown.
   Local wall-clock time, split-flap animation, no network assets. */

(() => {
  const root = document.getElementById('immersiveView');
  if (!root) return;

  const flipClock = document.getElementById('flipClock');
  const clockDay = document.getElementById('clockDay');
  const clockSub = document.getElementById('clockSub');
  const clockStatusText = document.getElementById('clockStatusText');
  const clockA11y = document.getElementById('clockA11y');
  const countdownPanel = document.getElementById('countdownPanel');
  const countdownCard = countdownPanel ? countdownPanel.querySelector('.countdown-card') : null;
  const cdHours = document.getElementById('cdHours');
  const cdMinutes = document.getElementById('cdMinutes');
  const cdSeconds = document.getElementById('cdSeconds');
  const cdStart = document.getElementById('cdStart');
  const cdReset = document.getElementById('cdReset');
  const cdClose = document.getElementById('cdClose');
  const cdPause = document.getElementById('cdPause');
  const cdDockReset = document.getElementById('cdDockReset');
  const cdEdit = document.getElementById('cdEdit');
  const countdownDock = document.getElementById('countdownDock');
  const clockModeBtn = document.getElementById('clockModeBtn');
  const countdownModeBtn = document.getElementById('countdownModeBtn');
  const clockExitBtn = document.getElementById('clockExitBtn');
  const countdownChip = document.getElementById('countdownChip');

  if (!flipClock) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const digits = [];
  let active = false;
  let mode = 'clock';
  let shownText = '';
  let ticker = 0;
  let metaStamp = '';
  let audioCtx = null;

  const STORAGE_KEY = 'moonClock.lastCountdownMs';
  const DEFAULT_COUNTDOWN_MS = 5 * 60 * 1000;
  const MAX_COUNTDOWN_MS = ((99 * 60 + 59) * 60 + 59) * 1000;

  const pad2 = (n) => String(n).padStart(2, '0');
  const clampInt = (value, min, max, fallback) => {
    const n = Number.parseInt(value, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  function readSavedCountdown() {
    try {
      const n = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(n) && n >= 1000 && n <= MAX_COUNTDOWN_MS) return Math.floor(n / 1000) * 1000;
    } catch {
      // local storage may be unavailable; the default remains usable
    }
    return DEFAULT_COUNTDOWN_MS;
  }

  function saveCountdown(ms) {
    try {
      localStorage.setItem(STORAGE_KEY, String(ms));
    } catch {
      // ignore
    }
  }

  const countdown = {
    totalMs: readSavedCountdown(),
    remainingMs: readSavedCountdown(),
    endAt: 0,
    running: false,
    done: false,
  };

  /* ---------- flip cards ---------- */

  function makeDigit() {
    const card = document.createElement('div');
    card.className = 'flip-digit';
    card.setAttribute('aria-hidden', 'true');

    const upper = document.createElement('div');
    upper.className = 'flip-half flip-upper';
    const upperGlyph = document.createElement('span');
    upperGlyph.className = 'flip-glyph';
    upper.appendChild(upperGlyph);

    const lower = document.createElement('div');
    lower.className = 'flip-half flip-lower';
    const lowerGlyph = document.createElement('span');
    lowerGlyph.className = 'flip-glyph';
    lower.appendChild(lowerGlyph);

    const flapUpper = document.createElement('div');
    flapUpper.className = 'flip-half flap-upper';
    const flapUpperGlyph = document.createElement('span');
    flapUpperGlyph.className = 'flip-glyph';
    flapUpper.appendChild(flapUpperGlyph);

    const flapLower = document.createElement('div');
    flapLower.className = 'flip-half flap-lower';
    const flapLowerGlyph = document.createElement('span');
    flapLowerGlyph.className = 'flip-glyph';
    flapLower.appendChild(flapLowerGlyph);

    const hinge = document.createElement('i');
    hinge.className = 'flip-hinge';

    card.append(upper, lower, flapUpper, flapLower, hinge);
    card._parts = {
      upper: upperGlyph,
      lower: lowerGlyph,
      flapUpper: flapUpperGlyph,
      flapLower: flapLowerGlyph,
      flapUpperEl: flapUpper,
      flapLowerEl: flapLower,
    };
    card._value = '';
    card._timers = [];
    card._token = 0;
    setDigit(card, '0', false);
    return card;
  }

  function clearDigitTimers(card) {
    for (const timer of card._timers) clearTimeout(timer);
    card._timers = [];
    const parts = card._parts;
    for (const el of [parts.flapUpperEl, parts.flapLowerEl]) {
      for (const anim of el.getAnimations()) anim.cancel();
    }
  }

  function idleDigit(card) {
    const parts = card._parts;
    parts.upper.textContent = card._value;
    parts.lower.textContent = card._value;
    parts.flapUpper.textContent = card._value;
    parts.flapLower.textContent = card._value;
    parts.flapUpperEl.style.opacity = '0';
    parts.flapLowerEl.style.opacity = '0';
  }

  function setDigit(card, next, animate) {
    if (card._value === next) return;
    const previous = card._value;
    card._value = next;
    const parts = card._parts;

    if (!animate || motion.matches) {
      clearDigitTimers(card);
      idleDigit(card);
      return;
    }

    clearDigitTimers(card);
    const token = ++card._token;

    parts.upper.textContent = next;
    parts.lower.textContent = previous;
    parts.flapUpper.textContent = previous;
    parts.flapLower.textContent = next;
    parts.flapUpperEl.style.opacity = '1';
    parts.flapLowerEl.style.opacity = '1';

    const upperFall = parts.flapUpperEl.animate(
      [
        { transform: 'rotateX(0deg)' },
        { transform: 'rotateX(-92deg)' },
      ],
      {
        duration: 250,
        easing: 'cubic-bezier(.36,.04,.6,1)',
        fill: 'forwards',
      }
    );
    const lowerRise = parts.flapLowerEl.animate(
      [
        { transform: 'rotateX(92deg)' },
        { transform: 'rotateX(0deg)' },
      ],
      {
        duration: 285,
        delay: 225,
        easing: 'cubic-bezier(.2,.72,.32,1)',
        fill: 'forwards',
      }
    );

    // Reveal the new bottom half just as the lower flap starts to rise.
    card._timers.push(
      setTimeout(() => {
        if (card._token !== token) return;
        parts.lower.textContent = next;
      }, 225)
    );
    card._timers.push(
      setTimeout(() => {
        if (card._token !== token) return;
        parts.lower.textContent = next;
        parts.upper.textContent = next;
        idleDigit(card);
        upperFall.cancel();
        lowerRise.cancel();
      }, 530)
    );
  }

  function buildClock() {
    const groups = [];
    const sequence = [];
    for (let groupIndex = 0; groupIndex < 3; groupIndex += 1) {
      const group = document.createElement('div');
      group.className = 'flip-group';
      for (let i = 0; i < 2; i += 1) {
        const digit = makeDigit();
        digits.push(digit);
        group.appendChild(digit);
        sequence.push(digit);
      }
      groups.push(group);
      if (groupIndex < 2) {
        const colon = document.createElement('div');
        colon.className = 'flip-colon';
        colon.setAttribute('aria-hidden', 'true');
        colon.append(document.createElement('i'), document.createElement('i'));
        groups.push(colon);
      }
    }
    flipClock.replaceChildren(...groups);
  }

  function setClockText(text, animate) {
    if (text === shownText) return;
    shownText = text;
    for (let i = 0; i < 6; i += 1) setDigit(digits[i], text[i] || '0', animate);
    if (clockA11y) clockA11y.textContent = text;
  }

  /* ---------- time formatting ---------- */

  function localClockText(date) {
    return pad2(date.getHours()) + pad2(date.getMinutes()) + pad2(date.getSeconds());
  }

  function countdownText(remainingMs) {
    const seconds = Math.max(0, Math.floor(remainingMs / 1000));
    const h = Math.min(99, Math.floor(seconds / 3600));
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return pad2(h) + pad2(m) + pad2(s);
  }

  function countdownParts(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return {
      hours: Math.min(99, Math.floor(seconds / 3600)),
      minutes: Math.floor((seconds % 3600) / 60),
      seconds: seconds % 60,
    };
  }

  function dateLabel(now) {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      }).format(now);
    } catch {
      return '';
    }
  }

  function zoneLabel() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return zone ? `本地时间 · ${zone}` : '本地时间 · 与系统同步';
    } catch {
      return '本地时间 · 与系统同步';
    }
  }

  /* ---------- countdown state ---------- */

  function updateDock() {
    if (!countdownDock) return;
    countdownDock.hidden = mode !== 'countdown';
    if (cdPause) {
      cdPause.textContent = countdown.done
        ? '再来一次'
        : countdown.running
          ? '暂停'
          : '继续';
    }
    root.classList.toggle('is-countdown-running', mode === 'countdown' && countdown.running);
    root.classList.toggle('is-countdown-done', mode === 'countdown' && countdown.done);
  }

  function updateModeChrome() {
    if (clockModeBtn) clockModeBtn.setAttribute('aria-pressed', mode === 'clock' ? 'true' : 'false');
    if (countdownModeBtn) {
      countdownModeBtn.setAttribute('aria-pressed', mode === 'countdown' ? 'true' : 'false');
    }
    if (clockStatusText) {
      clockStatusText.textContent =
        mode === 'countdown'
          ? countdown.done
            ? '倒计时 · 已完成'
            : countdown.running
              ? '倒计时 · 进行中'
              : '倒计时 · 已暂停'
          : '本地时钟 · 与系统同步';
    }
    if (clockSub) {
      clockSub.textContent =
        mode === 'countdown'
          ? countdown.done
            ? '倒计时结束'
            : countdown.running
              ? '倒计时进行中'
              : '倒计时已暂停'
          : zoneLabel();
    }
    updateDock();
  }

  function refreshMeta() {
    if (!clockDay) return;
    const now = new Date();
    const stamp = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${mode}`;
    if (stamp === metaStamp) return;
    metaStamp = stamp;
    clockDay.textContent = dateLabel(now);
  }

  function syncCountdownFromClock() {
    if (!countdown.running) return;
    countdown.remainingMs = Math.max(0, countdown.endAt - Date.now());
  }

  function finishCountdown() {
    if (countdown.done) return;
    countdown.running = false;
    countdown.done = true;
    countdown.remainingMs = 0;
    updateModeChrome();
    playCompletionChime();
    document.dispatchEvent(new CustomEvent('moon:countdown-done'));
  }

  function playCompletionChime() {
    if (motion.matches) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const start = audioCtx.currentTime + 0.02;
      const notes = [
        { at: 0, freq: 659.25 },
        { at: 0.18, freq: 783.99 },
        { at: 0.36, freq: 1046.5 },
      ];
      for (const note of notes) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = note.freq;
        gain.gain.setValueAtTime(0.0001, start + note.at);
        gain.gain.exponentialRampToValueAtTime(0.09, start + note.at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + note.at + 0.5);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(start + note.at);
        osc.stop(start + note.at + 0.55);
      }
    } catch {
      // audio is a small bonus; silence is acceptable
    }
  }

  /* ---------- ticker ---------- */

  function tick() {
    const now = new Date();
    refreshMeta();

    if (mode === 'countdown') {
      if (countdown.running) {
        countdown.remainingMs = Math.max(0, countdown.endAt - now.getTime());
        if (countdown.remainingMs <= 0) finishCountdown();
      }
      const text = countdownText(countdown.remainingMs);
      setClockText(text, active);
      if (countdown.done) clockStatusText && (clockStatusText.textContent = '倒计时 · 已完成');
      return;
    }

    setClockText(localClockText(now), active);
  }

  function ensureTicker() {
    if (ticker) return;
    ticker = window.setInterval(tick, 90);
    tick();
  }

  /* ---------- panel ---------- */

  function fillInputsFrom(ms) {
    const parts = countdownParts(ms);
    if (cdHours) cdHours.value = String(parts.hours);
    if (cdMinutes) cdMinutes.value = String(parts.minutes);
    if (cdSeconds) cdSeconds.value = String(parts.seconds);
  }

  function readInputs() {
    const h = clampInt(cdHours && cdHours.value, 0, 99, 0);
    const m = clampInt(cdMinutes && cdMinutes.value, 0, 59, 0);
    const s = clampInt(cdSeconds && cdSeconds.value, 0, 59, 0);
    return Math.min(MAX_COUNTDOWN_MS, ((h * 60 + m) * 60 + s) * 1000);
  }

  function shakePanel() {
    if (!countdownCard) return;
    countdownCard.classList.remove('is-shaking');
    void countdownCard.offsetWidth;
    countdownCard.classList.add('is-shaking');
    setTimeout(() => countdownCard.classList.remove('is-shaking'), 700);
  }

  function openPanel() {
    if (!countdownPanel) return;
    fillInputsFrom(mode === 'countdown' && !countdown.running && !countdown.done && countdown.remainingMs > 0
      ? countdown.remainingMs
      : countdown.totalMs);
    countdownPanel.hidden = false;
    root.classList.add('is-countdown-panel-open');
    setTimeout(() => {
      if (!countdownPanel.hidden && cdHours) {
        cdHours.focus({ preventScroll: true });
        cdHours.select();
      }
    }, 230);
  }

  function closePanel() {
    if (!countdownPanel) return;
    countdownPanel.hidden = true;
    root.classList.remove('is-countdown-panel-open');
  }

  function startCountdownFromInputs() {
    const ms = readInputs();
    if (!ms) {
      shakePanel();
      return;
    }
    countdown.totalMs = ms;
    countdown.remainingMs = ms;
    countdown.endAt = Date.now() + ms;
    countdown.running = true;
    countdown.done = false;
    mode = 'countdown';
    saveCountdown(ms);
    closePanel();
    updateModeChrome();
    shownText = '';
    tick();
  }

  function togglePause() {
    if (countdown.done) {
      countdown.remainingMs = countdown.totalMs;
      countdown.endAt = Date.now() + countdown.totalMs;
      countdown.running = true;
      countdown.done = false;
      root.classList.remove('is-countdown-done');
      updateModeChrome();
      shownText = '';
      tick();
      return;
    }
    if (countdown.running) {
      syncCountdownFromClock();
      countdown.running = false;
    } else {
      if (countdown.remainingMs <= 0) countdown.remainingMs = countdown.totalMs;
      countdown.endAt = Date.now() + countdown.remainingMs;
      countdown.running = true;
      countdown.done = false;
    }
    updateModeChrome();
    tick();
  }

  function resetCountdown() {
    countdown.running = false;
    countdown.done = false;
    countdown.remainingMs = countdown.totalMs;
    root.classList.remove('is-countdown-done');
    updateModeChrome();
    shownText = '';
    tick();
  }

  /* ---------- public view controls ---------- */

  function setMode(nextMode, { panel = false } = {}) {
    mode = nextMode === 'countdown' ? 'countdown' : 'clock';
    if (mode === 'countdown' && !countdown.running && !countdown.done && countdown.remainingMs <= 0) {
      countdown.remainingMs = countdown.totalMs;
    }
    closePanel();
    updateModeChrome();
    shownText = '';
    ensureTicker();
    tick();
    if (panel && mode === 'countdown') openPanel();
  }

  function activate(options = {}) {
    active = true;
    const requested = options.mode === 'countdown' ? 'countdown' : 'clock';
    setMode(requested, { panel: Boolean(options.panel) });
  }

  function deactivate() {
    active = false;
    closePanel();
  }

  function showCountdownPanel() {
    mode = 'countdown';
    updateModeChrome();
    ensureTicker();
    tick();
    openPanel();
  }

  function getSnapshot() {
    return {
      active,
      mode,
      text: shownText,
      panelOpen: Boolean(countdownPanel && !countdownPanel.hidden),
      countdownRunning: countdown.running,
      countdownDone: countdown.done,
      remainingMs: Math.round(countdown.remainingMs),
      totalMs: countdown.totalMs,
    };
  }

  /* ---------- events ---------- */

  function bind() {
    buildClock();
    fillInputsFrom(countdown.totalMs);
    updateModeChrome();
    ensureTicker();

    if (clockModeBtn) clockModeBtn.addEventListener('click', () => setMode('clock'));
    if (countdownModeBtn) countdownModeBtn.addEventListener('click', () => setMode('countdown'));
    if (countdownChip) countdownChip.addEventListener('click', showCountdownPanel);
    if (clockExitBtn) {
      clockExitBtn.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('moon:request-clock-close'));
      });
    }
    if (cdClose) cdClose.addEventListener('click', closePanel);
    if (countdownPanel) {
      countdownPanel.addEventListener('click', (event) => {
        if (event.target === countdownPanel) closePanel();
      });
    }
    if (cdStart) cdStart.addEventListener('click', startCountdownFromInputs);
    if (cdReset) {
      cdReset.addEventListener('click', () => {
        fillInputsFrom(DEFAULT_COUNTDOWN_MS);
        countdown.totalMs = DEFAULT_COUNTDOWN_MS;
        saveCountdown(DEFAULT_COUNTDOWN_MS);
      });
    }
    if (countdownPanel) {
      countdownPanel.addEventListener('click', (event) => {
        const preset = event.target.closest('[data-countdown-seconds]');
        if (!preset) return;
        const seconds = Number(preset.dataset.countdownSeconds);
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        fillInputsFrom(seconds * 1000);
      });
    }
    for (const input of [cdHours, cdMinutes, cdSeconds]) {
      if (!input) continue;
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          startCountdownFromInputs();
        }
      });
      input.addEventListener('focus', () => input.select());
    }
    if (cdPause) cdPause.addEventListener('click', togglePause);
    if (cdDockReset) cdDockReset.addEventListener('click', resetCountdown);
    if (cdEdit) cdEdit.addEventListener('click', openPanel);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
    window.addEventListener('focus', tick);
    window.addEventListener('resize', () => {
      const snapshot = getSnapshot();
      if (snapshot.active) tick();
    });
  }

  window.MoonClock = {
    activate,
    deactivate,
    setMode,
    showCountdownPanel,
    closePanel,
    resetCountdown,
    getSnapshot,
    isPanelOpen: () => Boolean(countdownPanel && !countdownPanel.hidden),
  };

  bind();
})();