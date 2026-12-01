'use strict';

const splash = document.getElementById('splash');
const stars = document.getElementById('stars');
const phaseText = document.getElementById('phaseText');

const PHASES = [
  { min: 0.985, label: '望月' },
  { min: 0.78, label: '亏凸月' },
  { min: 0.42, label: '下弦月' },
  { min: 0.12, label: '残月' },
  { min: 0, label: '新月' },
];

let seed = 20261121;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

function buildStars() {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < 46; i += 1) {
    const star = document.createElement('i');
    const size = random() > 0.9 ? 2.2 : random() > 0.6 ? 1.4 : 1;
    star.style.width = `${size}px`;
    star.style.height = `${size}px`;
    star.style.left = `${3 + random() * 94}%`;
    star.style.top = `${3 + random() * 88}%`;
    star.style.opacity = String(0.16 + random() * 0.6);
    star.style.animationDuration = `${2.8 + random() * 4.6}s`;
    star.style.animationDelay = `${random() * 3}s`;
    if (random() > 0.86) star.style.background = '#efe0c2';
    fragment.appendChild(star);
  }
  stars.appendChild(fragment);
}

function phaseLabel(illum) {
  return PHASES.find((phase) => illum >= phase.min)?.label || '新月';
}

buildStars();

// Electron can take a second to composite the transparent splash window.
// Hold every animation at frame zero until the main process says the window
// is actually on screen, so the moon never wanes while still invisible.
function freeze() {
  for (const animation of document.getAnimations()) {
    animation.currentTime = 0;
    animation.pause();
  }
}
freeze();

let started = false;

function play() {
  if (started) return;
  started = true;

  for (const animation of document.getAnimations()) {
    if (animation.playState === 'paused') animation.play();
  }

  const DURATION = 2680;
  const begin = performance.now();
  let last = '';

  const tick = (now) => {
    const t = Math.min(1, (now - begin) / DURATION);
    const eased = 1 - Math.pow(1 - t, 2.6);
    const illum = Math.max(0, 1 - eased);
    const percent = Math.round(illum * 100);
    const text = `${phaseLabel(illum)} · ${percent}%`;

    if (text !== last) {
      phaseText.textContent = text;
      last = text;
    }

    if (t < 1) requestAnimationFrame(tick);
    else phaseText.textContent = '新月 · 0%';
  };

  requestAnimationFrame(tick);
  // Let the full moon linger for a breath before the card dissolves.
  setTimeout(() => splash.classList.add('is-ready'), 3060);
}

window.moonSplashStart = play;