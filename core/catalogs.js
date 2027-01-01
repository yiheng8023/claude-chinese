const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
const { readMeta, baselineArtifacts, integrityRecords } = require('./asar-transaction');
const policy = require('../dict/catalog-policy.json');

// Windows and Linux ship the same messages in different ASAR files.
// Match original bytes, even when reviewing a copy from another platform.
function catalogPolicy(layer, headerSha256) {
  const rule = policy[layer];
  if (!headerSha256 || !rule?.headerSha256) return {};
  if (!Object.values(rule.headerSha256).includes(headerSha256)) return {};
  // Some messages ship inline on Windows but in the locale files on Linux.
  if (rule.win32ExtraIds && rule.headerSha256.win32 === headerSha256) {
    return { ...rule, extraIds: [...rule.extraIds, ...rule.win32ExtraIds] };
  }
  return rule;
}

// Preserve native fallback text. With a reviewed archive only include keys
// shipped by this platform or referenced separately by its JS bundles.
function mergeTranslations(base, translated, extraIds, extraTranslations = translated) {
  if (!extraIds) return { ...base, ...translated };
  const merged = { ...base };
  for (const id of Object.keys(base)) {
    if (Object.hasOwn(translated, id)) merged[id] = translated[id];
  }
  for (const id of extraIds) {
    if (!Object.hasOwn(base, id) && Object.hasOwn(extraTranslations, id)) merged[id] = extraTranslations[id];
  }
  return merged;
}

function inlineIonTranslations(activeKeys, translated, policy) {
  if (!policy.extraIds) return { ...translated };
  const merged = {};
  for (const id of [...activeKeys, ...policy.extraIds]) {
    if (Object.hasOwn(translated, id)) merged[id] = translated[id];
  }
  return merged;
}

// Read the same original messages in the drift report, ICU checks and full
// audit. A parse failure or a reused ID with two source strings is actionable.
function extractInlineMessages(archive, entries, knownIds) {
  const { collectMessages } = require('../tools/ui-coverage');
  const dictionary = {};
  for (const entry of entries) {
    if (!/^assets\/v1\/[^/]+\.js$/.test(entry)) continue;
    const source = asar.extractFile(archive, path.normalize(entry)).toString('utf8');
    if (!source.includes('defaultMessage') && !/["'\x60][A-Za-z0-9+/]{10}["'\x60]/.test(source)) continue;
    for (const [id, text] of Object.entries(collectMessages(source, {}, knownIds))) {
      if (Object.hasOwn(dictionary, id) && dictionary[id] !== text) {
        throw Error('不同模块中的英文原文冲突: ' + id);
      }
      dictionary[id] = text;
    }
  }
  return dictionary;
}

function extractArchiveIonCatalog(archive, entries) {
  const idsFor = pattern => {
    const entry = [...entries].find(file => pattern.test(file));
    if (!entry) return [];
    return Object.keys(JSON.parse(asar.extractFile(archive, path.normalize(entry)).toString('utf8')));
  };
  const activeKeys = idsFor(/^i18n\/(?!zh-CN(?:\.overrides)?\.json$)[^/]+\.json$/);
  const frameKeys = idsFor(/^i18n\/frame-shell\/(?!zh-CN)[^/]+\.json$/);
  const dictionary = extractInlineMessages(archive, entries, new Set([...activeKeys, ...frameKeys]));
  if (!Object.keys(dictionary).length) throw Error('未识别到主界面英文消息，无法检查此版本的词库。');
  return {
    dictionary, activeKeys, frameKeys,
    source: archive + ' [assets/v1 defaultMessage]',
    scope: 'installed-client-source'
  };
}

// Both exported dictionaries must match the original module's import paths.
function renderGatedModule(messages) {
  return '"use strict";var e=' + JSON.stringify(messages) + ';exports.default=e,exports.keptHere=e;\n';
}

/** Read the matching installed English catalog, including current ASAR layouts. */
function readOfficialCatalog(info, layer = 'ion') {
  if (!info?.resourcesPath) return null;
  const resources = info.resourcesPath;
  const archiveName = layer === 'shell' ? 'app.asar' : 'ion-dist.asar';
  const entry = layer === 'shell' ? path.join('resources', 'i18n', 'en-US.json') :
    layer === 'dynamic' ? path.join('i18n', 'dynamic', 'en-US.json') : path.join('i18n', 'en-US.json');
  let archive = path.join(resources, archiveName);
  if (fs.existsSync(archive)) {
    // Resolve all originals as one set, including the executable on Windows.
    if (info.isPatched) {
      const meta = readMeta(resources);
      const baseline = baselineArtifacts(resources, meta);
      const item = baseline.find(item => item.name === archiveName);
      const exe = baseline.find(item => item.name === 'claude.exe');
      if (item) archive = item.source;
      if (exe) {
        const records = integrityRecords(exe.source);
        asar.uncacheAll();
        const actual = crypto.createHash('sha256').update(asar.getRawHeader(archive).headerString).digest('hex');
        if (records[archiveName] !== actual) throw new Error('英文基线备份完整性不匹配。');
      }
    }
    asar.uncacheAll();
    const entries = new Set(asar.listPackage(archive).map(file => file.replace(/\\/g, '/').replace(/^\//, '')));
    const normalizedEntry = entry.replace(/\\/g, '/');
    if (entries.has(normalizedEntry)) {
      const policy = layer === 'ion' ? catalogPolicy('ion', crypto.createHash('sha256').update(asar.getRawHeader(archive).headerString).digest('hex')) : {};
      return { dictionary: JSON.parse(asar.extractFile(archive, entry).toString('utf8')), extraIds: policy.extraIds, source: `${archive} [${entry}]`, scope: 'installed-client' };
    }
    if (layer === 'ion') return extractArchiveIonCatalog(archive, entries);
    return null;
  }
  const file = layer === 'shell' ? path.join(resources, 'en-US.json') : path.join(resources, 'ion-dist', entry);
  return fs.existsSync(file) ? { dictionary: JSON.parse(fs.readFileSync(file, 'utf8')), source: file, scope: 'installed-client' } : null;
}

module.exports = { readOfficialCatalog, extractInlineMessages, renderGatedModule, catalogPolicy, mergeTranslations, inlineIonTranslations };
