const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { hash, validateReview, validateSources } = require('./ui-coverage');
const { records: scoped, scopedSourceFiles } = require('../core/scoped-ui');
const { matchIonTranslations, mergeTranslations, retiredTranslations } = require('../core/catalogs');
const snapshots = [
  require('../test/fixtures/desktop-ui-5.11492.json'),
  require('../test/fixtures/desktop-ui-6.6395.json'),
  require('../test/fixtures/desktop-ui-6.28899.json'),
  require('../test/fixtures/desktop-ui-6.28899.6.json'),
  require('../test/fixtures/desktop-ui-18.19841.1.json'),
  require('../test/fixtures/desktop-ui-18.35363.0.json'),
  require('../test/fixtures/desktop-ui-18.57950.2.json'),
  require('../test/fixtures/desktop-ui-19.9903.0.json'),
  require('../test/fixtures/desktop-ui-19.9903.1.json'),
  require('../test/fixtures/desktop-ui-19.28495.1.json'),
  require('../test/fixtures/desktop-ui-19.39161.4.json'),
  require('../test/fixtures/desktop-ui-19.39161.7.json')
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
  for (const file of sourceFiles) reviewedIds.set(file.file, file.ids);
  const ids = new Set(sourceFiles.flatMap(file => file.ids));
  return { ...snapshot, sourceFiles, messages: Object.fromEntries([...ids].map(id => [id, messages[id]])) };
}).reverse();

function auditUiCoverage(info = getClaudeInstallation()) {
  const counts = reviews.map(review => {
    const english = Object.fromEntries(Object.entries(review.messages).map(([id, record]) => [id, record.english]));
    return validateReview(review, matchIonTranslations(english, translated), dynamic);
  });
  const reviewedFiles = new Set(reviews.flatMap(review => review.sourceFiles.map(record => record.file)));
  const byFile = new Map();
  for (const record of scoped) {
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
  // Check the exact literal contexts while the module is already in memory.
  const read = file => {
    const text = asar.extractFile(source, path.normalize(file)).toString('utf8');
    for (const record of byFile.get(file) || []) {
      if (!text.includes(record.before)) throw Error(`Scoped UI literal changed: ${record.english}`);
    }
    return text;
  };
  const files = asar.listPackage(source).map(file => file.replaceAll('\\', '/').replace(/^\//, ''));
  const english = JSON.parse(read('i18n/en-US.json'));
  validateSources(review, read, english, files);
  const policy = retiredTranslations('ion', hash(asar.getRawHeader(source).headerString));
  if (policy.extraIds) {
    // Validate what will actually ship, including IDs referenced only by JS.
    const merged = mergeTranslations(english, matchIonTranslations(english, translated), policy.ids, policy.extraIds);
    const dynamicEn = JSON.parse(read('i18n/dynamic/en-US.json'));
    const mergedDynamic = mergeTranslations(dynamicEn, dynamic, [], policy.dynamicExtraIds);
    validateReview(review, merged, mergedDynamic);
  }
  return { scope: 'reviewed-desktop-modules', ...counts[index], clientVersion: info.version, installedSourceChecked: true };
}
if (require.main === module) {
  try { console.log(JSON.stringify(auditUiCoverage(), null, 2)); }
  catch (error) { console.error(`UI coverage: ${error.message}`); process.exitCode = 1; }
}
module.exports = { auditUiCoverage };
