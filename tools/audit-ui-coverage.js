const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const asar = require('@electron/asar');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { hash, validateReview, validateSources, isConditionalModule } = require('./ui-coverage');
const { records: scoped, scopedSourceFiles } = require('../core/scoped-ui');
const { matchIonTranslations, mergeTranslations, retiredTranslations, inlineIonTranslations } = require('../core/catalogs');
const snapshots = [
  require('../test/fixtures/desktop-ui-6.28899.6.json'),
  require('../test/fixtures/desktop-ui-20.10192.1.json')
];
const translated = require('../dict/ion-zh-CN.json');
const dynamic = require('../dict/dynamic-zh-CN.json');
const messages = {};
const reviewedIds = new Map();
const reviews = snapshots.map(snapshot => {
  Object.assign(messages, snapshot.messages);
  const sourceFiles = snapshot.sourceFiles.map(file => {
    const ids = file.ids || reviewedIds.get(file.idsFrom);
    if (!ids?.length) throw Error(`No reviewed message IDs for ${file.file}`);
    return { ...file, ids };
  });
  for (const file of sourceFiles) if (file.file) reviewedIds.set(file.file, file.ids);
  const ids = new Set(sourceFiles.flatMap(file => file.ids));
  return { ...snapshot, sourceFiles, messages: Object.fromEntries([...ids].map(id => [id, messages[id]])) };
}).reverse();

function auditUiCoverage(info = getClaudeInstallation()) {
  const counts = reviews.map(review => {
    const english = Object.fromEntries(Object.entries(review.messages).map(([id, record]) => [id, record.english]));
    return validateReview(review, matchIonTranslations(english, translated), dynamic);
  });
  const reviewedFiles = new Set(reviews.flatMap(review => review.sourceFiles.map(record => record.file)));
  const anchoredByFile = new Map();
  const byFile = new Map();
  for (const record of scoped) {
    if (record.anchor) {
      if (!anchoredByFile.has(record.file)) anchoredByFile.set(record.file, []);
      anchoredByFile.get(record.file).push(record);
      continue;
    }
    for (const file of scopedSourceFiles(record)) {
      if (!reviewedFiles.has(file)) throw Error(`Unreviewed literal module: ${file}`);
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push(record);
    }
  }
  if (!info.resourcesPath || !fs.existsSync(path.join(info.resourcesPath, 'ion-dist.asar'))) {
    return { scope: 'reviewed-fixture-only', ...counts[0], installedSourceChecked: false };
  }
  const index = reviews.findIndex(review => review.clientVersion === info.version ||
    review.clientVersion === `${info.version}.0` ||
    review.compatibleVersions?.includes(info.version));
  if (index < 0) throw Error(`No UI review for installed client ${info.version || '(unknown version)'}`);
  const review = reviews[index];
  const source = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath)).find(x => x.name === 'ion-dist.asar').source;
  asar.uncacheAll();
  const seenScoped = new Set();
  const read = file => {
    const text = asar.extractFile(source, path.normalize(file)).toString('utf8');
    for (const record of [...(byFile.get(file) || []), ...(anchoredByFile.get(file) || [])]) {
      const anchors = record.anchor ? (Array.isArray(record.anchor) ? record.anchor : [record.anchor]) : [];
      if (!anchors.every(a => text.includes(a)) || !text.includes(record.before)) {
        throw Error(`Scoped UI literal changed: ${record.english}`);
      }
      seenScoped.add(record);
    }
    return text;
  };
  const files = asar.listPackage(source).map(file => file.replaceAll('\\', '/').replace(/^\//, ''));
  const fileSet = new Set(files);
  const hasEnglishCatalog = fileSet.has('i18n/en-US.json');
  const english = hasEnglishCatalog ? JSON.parse(read('i18n/en-US.json')) : {};
  let knownIds = null;
  if (!hasEnglishCatalog) {
    const refEntry = files.find(file => /^i18n\/(?!zh-CN(?:\.overrides)?\.json$)[^/]+\.json$/.test(file));
    if (refEntry) knownIds = new Set(Object.keys(JSON.parse(read(refEntry))));
  }
  validateSources(review, read, english, files, knownIds);
  for (const [file, list] of anchoredByFile.entries()) {
    if (!fileSet.has(file)) {
      if (index === 0) throw Error('Missing current scoped UI module: ' + file);
      continue;
    }
    if (list.some(record => !seenScoped.has(record))) read(file);
  }
  const policy = retiredTranslations('ion', hash(asar.getRawHeader(source).headerString));
  if (!hasEnglishCatalog && !policy.extraIds) throw Error('Missing reviewed inline catalog policy for ' + info.version);
  let installedCatalogChecked = false;
  let conditionalFilesChecked = 0;
  if (policy.extraIds) {
    const merged = hasEnglishCatalog
      ? mergeTranslations(english, matchIonTranslations(english, translated), policy.ids, policy.extraIds)
      : inlineIonTranslations(knownIds || [], translated, policy);
    const dynamicEn = JSON.parse(read('i18n/dynamic/en-US.json'));
    const mergedDynamic = mergeTranslations(dynamicEn, dynamic, [], policy.dynamicExtraIds);
    validateReview(review, merged, mergedDynamic);
    if (info.isPatched && !info.needsUpdate) {
      const archive = path.join(info.resourcesPath, 'ion-dist.asar');
      if (review.requireConditionalModules) {
        // A localization must not rewrite access decisions or the private input surface.
        for (const file of files) {
          if (!isConditionalModule(file) && !['custom-3p-gated-imports.json', 'sealed-entry.html'].includes(file)) continue;
          const entry = path.normalize(file);
          if (!asar.extractFile(archive, entry).equals(asar.extractFile(source, entry))) {
            throw Error('Conditional UI or input surface changed: ' + hash(file));
          }
          conditionalFilesChecked++;
        }
      }
      const checkCatalog = (entry, expected) => {
        const actual = JSON.parse(asar.extractFile(archive, path.normalize(entry)).toString('utf8'));
        if (fileSet.has(entry)) expected = JSON.parse(read(entry));
        if (!isDeepStrictEqual(actual, expected)) throw Error('Installed catalog differs from reviewed translations: ' + entry);
      };
      checkCatalog('i18n/zh-CN.json', merged);
      checkCatalog('i18n/dynamic/zh-CN.json', mergedDynamic);
      const frameRef = files.find(file => /^i18n\/frame-shell\/(?!zh-CN)[^/]+\.json$/.test(file));
      if (frameRef) {
        const frameIds = Object.keys(JSON.parse(read(frameRef)));
        const frameLookup = hasEnglishCatalog ? merged : matchIonTranslations({}, translated, policy.variantIds);
        const frame = Object.fromEntries(frameIds
          .filter(id => Object.hasOwn(merged, id) || Object.hasOwn(frameLookup, id))
          .map(id => [id, Object.hasOwn(merged, id) ? merged[id] : frameLookup[id]]));
        checkCatalog('i18n/frame-shell/zh-CN.json', frame);
      }
      installedCatalogChecked = true;
    }
  }
  return { scope: 'reviewed-desktop-modules', ...counts[index], clientVersion: info.version,
    installedSourceChecked: true, installedCatalogChecked, conditionalFilesChecked };
}
if (require.main === module) {
  try { console.log(JSON.stringify(auditUiCoverage(), null, 2)); }
  catch (error) { console.error(`UI coverage: ${error.message}`); process.exitCode = 1; }
}
module.exports = { auditUiCoverage };
