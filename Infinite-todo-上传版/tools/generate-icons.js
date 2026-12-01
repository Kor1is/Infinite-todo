'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Verify icon assets required by package.json and tray menu.
 */
const ROOT = path.join(__dirname, '..');
const REQUIRED_ASSETS = ['assets/icon.png', 'assets/icon.ico', 'assets/tray.png'];

for (const rel of REQUIRED_ASSETS) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.error(`Missing asset: ${rel}`);
    process.exit(1);
  }
  const stat = fs.statSync(full);
  console.log(`[ok] ${rel} (${stat.size} bytes)`);
}
