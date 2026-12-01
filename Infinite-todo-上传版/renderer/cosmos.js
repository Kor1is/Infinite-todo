'use strict';

/* Infinite Todo · a slow cosmic current behind the calendar.
   Two canvas layers of drifting stars and an occasional meteor. */

(() => {
  const canvas = document.getElementById('cosmosCanvas');
  if (!(canvas instanceof HTMLCanvasElement)) return;

  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!ctx) return;

  const TAU = Math.PI * 2;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TINTS = [
    [255, 255, 255],
    [208, 228, 255],
    [255, 236, 205],
    [218, 207, 255],
    [186, 226, 238],
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let meteors = [];
  let raf = 0;
  let running = false;
  let lastFrame = 0;
  let nextMeteor = 0;

  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const rgba = (tint, alpha) => `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${alpha})`;

  function makeStar() {
    // Bias toward faint, distant stars: the near layer gives the drift its depth.
    const depth = Math.pow(Math.random(), 1.7);
    const tint = pick(TINTS);
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      depth,
      radius: 0.55 + depth * 2.15,
      vx: -(2.1 + depth * 10.5),
      vy: 0.45 + depth * 2.7,
      alpha: 0.26 + depth * 0.74,
      phase: rand(0, TAU),
      pulse: rand(0.32, 1.05),
      tint,
      halo: depth > 0.8 && Math.random() < 0.5,
      sparkle: depth > 0.92 && Math.random() < 0.4,
    };
  }

  function buildStars() {
    // 1232x704 lands around 400 stars; big screens stay below 520.
    const count = Math.round(Math.min(520, Math.max(210, (width * height) / 2100)));
    stars = Array.from({ length: count }, makeStar);
  }

  function resetMeteorClock(now) {
    nextMeteor = now + rand(2400, 5200);
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    meteors = [];
    if (!running) draw(performance.now());
  }

  function spawnMeteor() {
    const fromRight = Math.random() < 0.58;
    const angle = fromRight ? Math.PI - rand(0.2, 0.46) : rand(0.2, 0.46);
    const speed = rand(680, 1080);
    const len = rand(110, Math.min(280, width * 0.26));
    const tint = Math.random() < 0.7 ? [226, 240, 255] : [255, 233, 196];
    meteors.push({
      x: fromRight ? width + rand(24, 120) : -rand(24, 120),
      y: rand(-height * 0.1, height * 0.52),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      speed,
      len,
      width: rand(1.45, 2.45),
      glow: rand(10, 17),
      tint,
      age: 0,
      maxAge: rand(1.35, 1.9),
      opacity: 0,
    });
  }

  function update(dt, now) {
    for (const star of stars) {
      star.x += star.vx * dt;
      star.y += star.vy * dt;
      if (star.x < -4) star.x += width + 8;
      if (star.y > height + 4) star.y -= height + 8;
    }

    if (now >= nextMeteor) {
      spawnMeteor();
      nextMeteor = now + rand(6200, 13800);
      // Now and then a second, smaller meteor follows a breath later.
      if (Math.random() < 0.14) {
        setTimeout(() => {
          if (running) spawnMeteor();
        }, rand(140, 320));
      }
    }

    for (const meteor of meteors) {
      meteor.x += meteor.vx * dt;
      meteor.y += meteor.vy * dt;
      meteor.age += dt;
      const fadeIn = Math.min(1, meteor.age / 0.08);
      const fadeOut = Math.min(1, Math.max(0, (meteor.maxAge - meteor.age) / 0.4));
      meteor.opacity = fadeIn * fadeOut;
    }

    meteors = meteors.filter((meteor) => {
      const pad = meteor.len + 48;
      return (
        meteor.age < meteor.maxAge &&
        meteor.x > -pad &&
        meteor.x < width + pad &&
        meteor.y > -pad &&
        meteor.y < height + pad
      );
    });
  }

  function drawStar(star, now) {
    const twinkle = 0.72 + 0.28 * Math.sin(now * star.pulse + star.phase);
    const alpha = Math.max(0, star.alpha * twinkle);

    if (star.halo) {
      ctx.globalAlpha = alpha * 0.13;
      ctx.fillStyle = rgba(star.tint, 1);
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius * 5, 0, TAU);
      ctx.fill();
    }

    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = rgba(star.tint, 1);
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.radius, 0, TAU);
    ctx.fill();

    if (star.sparkle) {
      const arm = star.radius * 3.4;
      ctx.globalAlpha = alpha * 0.4;
      ctx.strokeStyle = rgba(star.tint, 1);
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(star.x - arm, star.y);
      ctx.lineTo(star.x + arm, star.y);
      ctx.moveTo(star.x, star.y - arm);
      ctx.lineTo(star.x, star.y + arm);
      ctx.stroke();
    }
  }

  function drawMeteor(meteor) {
    const tailX = meteor.x - meteor.cos * meteor.len;
    const tailY = meteor.y - meteor.sin * meteor.len;
    const opacity = meteor.opacity;

    const trail = ctx.createLinearGradient(tailX, tailY, meteor.x, meteor.y);
    trail.addColorStop(0, rgba(meteor.tint, 0));
    trail.addColorStop(0.45, rgba(meteor.tint, 0.16 * opacity));
    trail.addColorStop(0.88, rgba(meteor.tint, 0.78 * opacity));
    trail.addColorStop(1, `rgba(255, 255, 255, ${0.98 * opacity})`);

    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(meteor.x, meteor.y);

    // A wide, soft wake under the crisp core.
    ctx.lineWidth = meteor.width * 7.5;
    ctx.strokeStyle = rgba(meteor.tint, 0.07 * opacity);
    ctx.stroke();

    ctx.lineWidth = meteor.width * 2.6;
    ctx.strokeStyle = rgba(meteor.tint, 0.16 * opacity);
    ctx.stroke();

    ctx.lineWidth = meteor.width;
    ctx.strokeStyle = trail;
    ctx.stroke();

    const glow = ctx.createRadialGradient(
      meteor.x,
      meteor.y,
      0,
      meteor.x,
      meteor.y,
      meteor.glow
    );
    glow.addColorStop(0, `rgba(255, 255, 255, ${0.96 * opacity})`);
    glow.addColorStop(0.2, rgba(meteor.tint, 0.62 * opacity));
    glow.addColorStop(1, rgba(meteor.tint, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(meteor.x, meteor.y, meteor.glow, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 0.92 * opacity;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(meteor.x, meteor.y, meteor.width * 0.72, 0, TAU);
    ctx.fill();
  }

  function draw(now) {
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const star of stars) drawStar(star, now);
    for (const meteor of meteors) drawMeteor(meteor);
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    update(dt, now);
    draw(now);
    raf = window.requestAnimationFrame(frame);
  }

  function start() {
    if (running || motion.matches) return;
    running = true;
    lastFrame = performance.now();
    resetMeteorClock(lastFrame);
    raf = window.requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    window.cancelAnimationFrame(raf);
    raf = 0;
  }

  function syncMotion() {
    stop();
    if (motion.matches) {
      meteors = [];
      draw(performance.now());
    } else if (!document.hidden) {
      start();
    }
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!motion.matches) start();
  });

  if (typeof motion.addEventListener === 'function') {
    motion.addEventListener('change', syncMotion);
  } else if (typeof motion.addListener === 'function') {
    motion.addListener(syncMotion);
  }

  // Used by the local screenshot harness to catch a meteor at a known moment.
  window.__moonCosmosBurst = (count = 1) => {
    const n = Math.max(1, Math.min(4, Number(count) || 1));
    for (let i = 0; i < n; i += 1) spawnMeteor();
    if (!running && !motion.matches) start();
  };

  resize();
  syncMotion();
})();