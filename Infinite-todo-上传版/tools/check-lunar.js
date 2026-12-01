'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

/**
 * Validate pre-generated offline lunar calendar data in renderer/lunar-data.js.
 */
const lunarPath = path.join(__dirname, '..', 'renderer', 'lunar-data.js');
const code = fs.readFileSync(lunarPath, 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(code, sandbox);

const data = sandbox.window.LUNAR_DATA;
if (!data || typeof data.lunar !== 'object') {
  console.error('Invalid LUNAR_DATA structure in renderer/lunar-data.js');
  process.exit(1);
}
const keys = Object.keys(data.lunar).sort();
console.log(`[ok] lunar-data.js loaded: ${keys.length} days (${keys[0]} .. ${keys[keys.length - 1]})`);
