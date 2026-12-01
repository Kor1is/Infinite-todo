'use strict';

const fs = require('fs');
const path = require('path');

/**
 * electron-builder afterPack hook:
 * - Keep only zh-CN.pak and en-US.pak under locales/
 * - Copy 使用说明.txt into the packed output directory
 */
exports.default = async function afterPack(context) {
  const appOutDir = context.appOutDir;
  const projectDir = context.packager && context.packager.projectDir
    ? context.packager.projectDir
    : path.join(__dirname, '..');

  const localesDir = path.join(appOutDir, 'locales');
  if (fs.existsSync(localesDir)) {
    const keep = new Set(['zh-CN.pak', 'en-US.pak']);
    for (const entry of fs.readdirSync(localesDir)) {
      if (!keep.has(entry)) {
        fs.rmSync(path.join(localesDir, entry), { force: true, recursive: true });
      }
    }
  }

  const guideSrc = path.join(projectDir, '使用说明.txt');
  const guideDst = path.join(appOutDir, '使用说明.txt');
  if (fs.existsSync(guideSrc)) {
    fs.copyFileSync(guideSrc, guideDst);
  }
};
