'use strict';

/**
 * Windows-only helper for "钉在桌面" mode.
 *
 * The widget stays a normal top-level window (so it remains clickable and can
 * receive keyboard input) but is pushed to the bottom of the application
 * z-order with SetWindowPos(HWND_BOTTOM). It therefore floats just above the
 * wallpaper and desktop icons, below every ordinary app, much like a desktop
 * gadget. Whenever the window is blurred we push it back down.
 *
 * The native layer is optional: if koffi cannot load, the app still runs and
 * desktop mode degrades to a skip-taskbar window.
 */

let SetWindowPos = null;
let loadError = null;

const HWND_BOTTOM = 1n;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOACTIVATE = 0x0010;
const SWP_NOOWNERZORDER = 0x0200;

function load() {
  if (SetWindowPos || loadError) return Boolean(SetWindowPos);
  if (process.platform !== 'win32') {
    loadError = new Error('仅 Windows 支持桌面钉住');
    return false;
  }
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    SetWindowPos = user32.func(
      'bool __stdcall SetWindowPos(void *hwnd, void *after, int x, int y, int cx, int cy, uint flags)'
    );
    return true;
  } catch (err) {
    loadError = err;
    SetWindowPos = null;
    return false;
  }
}

function hwndOf(win) {
  const buf = win.getNativeWindowHandle();
  return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
}

/** Push the window to the very bottom of the normal window stack (above desktop). */
function pin(win) {
  if (process.platform !== 'win32') return { ok: false, reason: '仅 Windows 支持桌面钉住' };
  if (!load()) return { ok: false, reason: loadError ? loadError.message : '原生调用不可用' };

  try {
    const hwnd = hwndOf(win);
    const ok = SetWindowPos(
      hwnd,
      HWND_BOTTOM,
      0,
      0,
      0,
      0,
      SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
    );
    return { ok: Boolean(ok) };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

function release() {
  return { ok: true };
}

function isSupported() {
  return process.platform === 'win32' && load();
}

module.exports = { pin, release, isSupported };