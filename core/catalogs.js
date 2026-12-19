const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const { readMeta, baselineArtifacts, integrityRecords } = require('./asar-transaction');
const retirements = require('../dict/catalog-retirements.json');
const variants = require('../dict/ion-source-variants.json');

// The same ID can describe different products across desktop versions.
// Only use a revised translation for the exact English text we reviewed.
function matchIonTranslations(english, translations) {
  const result = { ...translations };
  for (const [id, variant] of Object.entries(variants)) {
    if (english[id] === variant.english) result[id] = variant.translation;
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
        const crypto = require('node:crypto');
        asar.uncacheAll();
        const actual = crypto.createHash('sha256').update(asar.getRawHeader(archive).headerString).digest('hex');
        if (records[archiveName] !== actual) throw new Error('英文基线备份完整性不匹配。');
      }
    }
    asar.uncacheAll();
    return { dictionary: JSON.parse(asar.extractFile(archive, entry).toString('utf8')), source: `${archive} [${entry}]`, scope: 'installed-client' };
  }
  const file = layer === 'shell' ? path.join(resources, 'en-US.json') : path.join(resources, 'ion-dist', entry);
  return fs.existsSync(file) ? { dictionary: JSON.parse(fs.readFileSync(file, 'utf8')), source: file, scope: 'installed-client' } : null;
}

module.exports = { readOfficialCatalog, retiredTranslations, mergeTranslations, matchIonTranslations };
