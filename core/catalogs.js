const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
const { readMeta, baselineArtifacts, integrityRecords } = require('./asar-transaction');
const retirements = require('../dict/catalog-retirements.json');
const variants = require('../dict/ion-source-variants.json');

// The same ID can describe different products across desktop versions.
// Only use a revised translation for the exact English text we reviewed, or
// for explicit variantIds bound to a verified archive header without en-US.json.
function matchIonTranslations(english, translations, variantIds = []) {
  const result = { ...translations };
  const pinned = new Set(variantIds);
  for (const [id, variant] of Object.entries(variants)) {
    if (Object.hasOwn(english, id)) {
      if (english[id] === variant.english) result[id] = variant.translation;
    } else if (pinned.has(id)) {
      result[id] = variant.translation;
    }
  }
  return result;
}

// Older snapshots use retirement deltas. Full reviews list only extra IDs
// referenced outside the English catalogs. Never inherit archive headers.
const snapshots = new Map();
for (const row of retirements) {
  const snapshot = { ...row };
  if (row.inheritIds) {
    const previous = snapshots.get(row.previousVersion);
    if (!previous) throw Error(`Missing retirement baseline for ${row.clientVersion}`);
    for (const layer of ['shell', 'ion']) {
      const ids = new Set([...previous[layer].ids, ...row[layer].ids]);
      for (const id of row[layer].restoredIds || []) ids.delete(id);
      snapshot[layer] = { ...row[layer], ids: [...ids] };
    }
  }
  snapshots.set(row.clientVersion, snapshot);
}

/** Apply each retirement list only to verified original archives. */
function retiredTranslations(layer, headerSha256) {
  for (const snapshot of snapshots.values()) {
    const record = snapshot[layer];
    if (headerSha256 && (record?.headerSha256 === headerSha256 ||
      record?.compatibleHeaderSha256s?.includes(headerSha256))) return record;
  }
  return { ids: [], helpHashes: [] };
}

function mergeTranslations(base, translated, retiredIds = [], extraIds) {
  if (extraIds) {
    const merged = { ...base };
    for (const id of [...Object.keys(base), ...extraIds]) {
      if (Object.hasOwn(translated, id)) merged[id] = translated[id];
    }
    return merged;
  }
  const merged = { ...base, ...translated };
  for (const id of retiredIds) {
    if (!Object.hasOwn(base, id)) delete merged[id];
  }
  return merged;
}

// English is inline in recent renderers. Keep the same set of messages in
// the installer and in the source audit, including conditional, JS-only IDs.
function inlineIonTranslations(activeKeys, translated, policy) {
  const matched = matchIonTranslations({}, translated, policy.variantIds);
  if (!policy.extraIds) {
    for (const id of policy.ids || []) delete matched[id];
    return matched;
  }
  const allowed = new Set([...activeKeys, ...policy.extraIds]);
  const merged = {};
  for (const [id, text] of Object.entries(matched)) {
    if (allowed.has(id)) merged[id] = text;
  }
  return merged;
}

function extractArchiveIonCatalog(archive) {
  const { collectMessages } = require('../tools/ui-coverage');
  const entries = asar.listPackage(archive).map(file => file.replace(/\\/g, '/').replace(/^\//, ''));
  const refEntry = entries.find(file => /^i18n\/(?!zh-CN(?:\.overrides)?\.json$)[^/]+\.json$/.test(file));
  const activeKeys = refEntry
    ? Object.keys(JSON.parse(asar.extractFile(archive, path.normalize(refEntry)).toString('utf8')))
    : [];
  const activeIdSet = new Set(activeKeys);
  const dictionary = {};
  const jsEntries = entries.filter(file => /^assets\/v1\/[^/]+\.js$/.test(file));
  for (const entry of jsEntries) {
    const source = asar.extractFile(archive, path.normalize(entry)).toString('utf8');
    if (!source.includes('defaultMessage') && !/"[A-Za-z0-9+/]{10}"/.test(source)) continue;
    try {
      const messages = collectMessages(source, {}, activeIdSet);
      for (const [id, text] of Object.entries(messages)) {
        if (!Object.hasOwn(dictionary, id)) dictionary[id] = text;
      }
    } catch (_) {
      // Skip bundles with unkeyed dynamic descriptors during best-effort source extraction.
    }
  }
  return {
    dictionary,
    activeKeys,
    source: `${archive} [assets/v1 defaultMessage]`,
    scope: 'installed-client-source'
  };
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
    const meta = readMeta(resources);
    // Older releases overwrote en-US; only use a coherent original backup set.
    if (info.isPatched && meta.mode === 'asar_repack' && !meta.archives) {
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
      return { dictionary: JSON.parse(asar.extractFile(archive, entry).toString('utf8')), source: `${archive} [${entry}]`, scope: 'installed-client' };
    }
    // 19.56994.1+ removed i18n/en-US.json from ion-dist.asar and ships English inline.
    if (layer === 'ion') {
      const sourceArchive = info.isPatched && fs.existsSync(archive + '.orig.bak') ? archive + '.orig.bak' : archive;
      asar.uncacheAll();
      return extractArchiveIonCatalog(sourceArchive);
    }
    return null;
  }
  const file = layer === 'shell' ? path.join(resources, 'en-US.json') : path.join(resources, 'ion-dist', entry);
  return fs.existsSync(file) ? { dictionary: JSON.parse(fs.readFileSync(file, 'utf8')), source: file, scope: 'installed-client' } : null;
}

module.exports = { readOfficialCatalog, retiredTranslations, mergeTranslations, matchIonTranslations, inlineIonTranslations };
