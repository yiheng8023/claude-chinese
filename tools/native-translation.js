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

/** A retired fallback needs evidence that the client actually uses the native labels. */
function hasNativeTranslation(patch, source, en, zh, dynamicEn, dynamicZh) {
  if (patch.intlMessages) {
    const entries = Object.entries(patch.intlMessages);
    if (!entries.length || !entries.every(([id, label]) =>
      en[id] === label && zh[id]?.trim() && zh[id] !== label)) return false;
    const fields = entries.map(([id, label]) => {
      const key = label === 'Default' ? 'default' : label;
      return `${key}:{defaultMessage:"${label}",id:"${id}"}`;
    });
    // The 19.28495 compiler emits a flat list of field, text and ID triples.
    const triples = entries.flatMap(([id, label]) => [label === 'Default' ? 'default' : label, label, id]);
    return source.includes('{' + fields.join(',') + '}') ||
      source.includes('(' + triples.map(value => JSON.stringify(value)).join(',') + ')');
  }
  const key = patch.intlKey;
  if (!key) return false;
  if (patch.intlLayer === 'dynamic') return Boolean(dynamicEn[key] && dynamicZh[key]);
  // Builds without i18n/en-US.json still embed descriptor IDs or compiled calls in JS bundles.
  return Boolean(zh[key] && (en[key] || source.includes(`id:"${key}"`) || source.includes(`id:'${key}'`) || source.includes(`,"${key}")`)));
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

function patchStatus(patch, modules, en = {}, zh = {}, dynamicEn = {}, dynamicZh = {}) {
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
  if ((patch.intlMessages || patch.intlKey) &&
      sources.some(src => hasNativeTranslation(patch, src, en, zh, dynamicEn, dynamicZh))) {
    return 'UPSTREAM_STANDARDIZED';
  }
  return 'DRIFTED';
}

module.exports = { hasNativeTranslation, verifiedOriginals, readJsModules, patchStatus };
