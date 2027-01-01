const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const { safeTest } = require('../core/patcher');
const { countPatchMatches } = require('../core/scoped-ui');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');

// A previous localization can replace the very pattern under review. Only
// use originals when the current files and their backups match the manifest.
function verifiedOriginals(info) {
  if (!info.isPatched || !info.needsUpdate || !info.resourcesPath) return null;
  const meta = readMeta(info.resourcesPath);
  if (!meta.archives?.['ion-dist.asar']) return null;
  const files = baselineArtifacts(info.resourcesPath, meta);
  if (files.some(file => file.source === file.file || !file.record?.originalHash)) {
    throw Error('无法确认原版资源与当前安装一致，已停止兼容性检查。');
  }
  return Object.fromEntries(files.map(file => [file.name, file.source]));
}

// Examine exactly the modules visited by patchJsFiles. A pattern in one
// chunk must never borrow an anchor or a translated occurrence from another.
function readJsModules(resources, originals) {
  const modules = new Map();
  if (!resources) return modules;
  const archive = originals?.['ion-dist.asar'] ?? path.join(resources, 'ion-dist.asar');
  const assets = path.join(resources, 'ion-dist', 'assets', 'v1');
  if (fs.existsSync(archive)) {
    asar.uncacheAll();
    for (const entry of asar.listPackage(archive)) {
      const file = entry.replaceAll('\\', '/').replace(/^\//, '');
      if (/^assets\/v1\/[^/]+\.js$/.test(file)) {
        modules.set(path.posix.basename(file), asar.extractFile(archive, path.normalize(file)).toString('utf8'));
      }
    }
  } else if (fs.existsSync(assets)) {
    for (const file of fs.readdirSync(assets)) {
      if (file.endsWith('.js')) modules.set(file, fs.readFileSync(path.join(assets, file), 'utf8'));
    }
  }
  if (!modules.size) throw Error('未找到可核查的 Ion 界面模块。');
  return modules;
}

function patchStatus(patch, modules) {
  const sources = patch.files
    ? patch.files.filter(file => modules.has(file)).map(file => modules.get(file))
    : [...modules.values()];
  if (!sources.length) return 'OUTSIDE_MODULE_SCOPE';
  if (patch.unique) {
    let count = 0;
    for (const source of sources) {
      count += countPatchMatches(patch, source);
      if (count > 1) return 'DRIFTED';
    }
    if (!count) return 'DRIFTED';
  }
  const matches = (source, guard, pattern) => (!guard || source.includes(guard)) &&
    (!patch.anchors || patch.anchors.every(anchor => source.includes(anchor))) && safeTest(pattern, source);
  const applies = (guard, pattern) => {
    const test = text => matches(text, guard, pattern);
    return patch.files ? sources.every(test) : sources.some(test);
  };
  if (applies(patch.enGuard, patch.enPattern)) return 'MATCHED_UNPATCHED';
  if (applies(patch.zhGuard, patch.zhPattern)) return 'ACTIVE_PATCHED';
  return 'DRIFTED';
}

module.exports = { verifiedOriginals, readJsModules, patchStatus };
