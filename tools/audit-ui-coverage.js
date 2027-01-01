const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const asar = require('@electron/asar');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { hash, validateReview, validateSources, validateNoticeEffects, isConditionalModule } = require('./ui-coverage');
const { records: scoped } = require('../core/scoped-ui');
const { mergeTranslations, catalogPolicy, inlineIonTranslations } = require('../core/catalogs');
const snapshot = require('../test/fixtures/desktop-ui-20.12914.0.json');
const translated = require('../dict/ion-zh-CN.json');
const dynamic = require('../dict/dynamic-zh-CN.json');

// Select module names and digests by the *source archive*. Do not
// accept a mixture of platform hashes, or use the OS running this audit.
function reviewForArchive(header) {
  const policy = catalogPolicy('ion', header);
  if (!policy.headerSha256) throw Error('Unreviewed UI archive for ' + snapshot.clientVersion);
  if (policy.headerSha256.linux !== header) return snapshot;
  const sourceFiles = snapshot.sourceFiles.map(entry => {
    if (entry.linuxFile) return { ...entry, file: entry.linuxFile };
    if (entry.linuxSha256) return { ...entry, sha256: entry.linuxSha256 };
    return entry;
  });
  return { ...snapshot, sourceFiles };
}

// A missing English catalog selects the inline renderer. An empty catalog
// still has a policy-controlled merge, with English as the fallback.
function reviewedIonCatalog(english, knownIds, translations, policy) {
  return english == null
    ? inlineIonTranslations(knownIds || [], translations, policy)
    : mergeTranslations(english, translations, policy.extraIds);
}

function auditUiCoverage(info = getClaudeInstallation()) {
  const archivePath = info.resourcesPath && path.join(info.resourcesPath, 'ion-dist.asar');
  const hasSource = archivePath && fs.existsSync(archivePath);
  if (hasSource && info.version !== snapshot.clientVersion) {
    throw Error('No UI review for installed client ' + (info.version || '(unknown version)'));
  }
  const originals = hasSource && baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath));
  const source = originals && originals.find(x => x.name === 'ion-dist.asar').source;
  asar.uncacheAll();
  const header = source && hash(asar.getRawHeader(source).headerString);
  const review = source ? reviewForArchive(header) : snapshot;
  const counts = validateReview(review, translated, dynamic);
  const reviewedFiles = new Set([...review.sourceFiles, ...(review.literalSources || [])].map(r => r.file));
  const byFile = new Map();
  for (const record of scoped) {
    const { file } = record;
    if (!reviewedFiles.has(file)) throw Error('Unreviewed literal module: ' + file);
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push(record);
  }
  if (!source) return { scope: 'reviewed-fixture-only', ...counts, installedSourceChecked: false };
  const app = originals.find(x => x.name === 'app.asar').source;
  const schema = asar.extractFile(app, path.join('.vite', 'build', 'managedConfigSchemas.js'));
  const noticeEffects = validateNoticeEffects(schema.toString('utf8'), require('../dict/deprecation-zh-CN.json'));
  const installed = info.isPatched && !info.needsUpdate && path.join(info.resourcesPath, 'ion-dist.asar');
  const seenScoped = new Set();
  let installedLiteralsChecked = 0;
  const read = file => {
    const text = asar.extractFile(source, path.normalize(file)).toString('utf8');
    if (!byFile.has(file) || seenScoped.has(file)) return text;
    seenScoped.add(file);
    const patched = installed && asar.extractFile(installed, path.normalize(file)).toString('utf8');
    for (const record of byFile.get(file)) {
      const anchors = record.anchor ? [record.anchor].flat() : [];
      if (!anchors.every(a => text.includes(a)) || !text.includes(record.before)) {
        throw Error('Scoped UI literal changed in ' + file + ': ' + record.english);
      }
      if (installed) {
        const count = (src, str) => src.split(str).length - 1;
        const expected = count(text, record.before) + count(text, record.after);
        if (patched.includes(record.before) || count(patched, record.after) !== expected) {
          throw Error('Installed literal mismatch in ' + file + ': ' + record.english);
        }
        installedLiteralsChecked++;
      }
    }
    return text;
  };
  const files = asar.listPackage(source).map(file => file.replaceAll('\\', '/').replace(/^\//, ''));
  const fileSet = new Set(files);
  const hasEnglishCatalog = fileSet.has('i18n/en-US.json');
  const english = hasEnglishCatalog ? JSON.parse(read('i18n/en-US.json')) : {};
  let knownIds = hasEnglishCatalog ? new Set(Object.keys(english)) : null;
  if (!hasEnglishCatalog) {
    const refEntry = files.find(file => /^i18n\/(?!zh-CN(?:\.overrides)?\.json$)[^/]+\.json$/.test(file));
    if (refEntry) knownIds = new Set(Object.keys(JSON.parse(read(refEntry))));
  }
  validateSources(review, read, english, files, knownIds);
  for (const file of byFile.keys()) {
    if (fileSet.has(file) && !seenScoped.has(file)) throw Error('Unverified literal source: ' + file);
  }
  const policy = catalogPolicy('ion', header);
  if (!hasEnglishCatalog && !policy.extraIds) throw Error('Missing reviewed inline catalog policy for ' + info.version);
  let installedCatalogChecked = false;
  let conditionalFilesChecked = 0;
  if (policy.extraIds) {
    const merged = reviewedIonCatalog(hasEnglishCatalog ? english : null, knownIds, translated, policy);
    const dynamicEn = JSON.parse(read('i18n/dynamic/en-US.json'));
    const mergedDynamic = mergeTranslations(dynamicEn, dynamic, policy.dynamicExtraIds);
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
        const frameLookup = hasEnglishCatalog ? merged : translated;
        const frame = Object.fromEntries(frameIds
          .filter(id => Object.hasOwn(merged, id) || Object.hasOwn(frameLookup, id))
          .map(id => [id, Object.hasOwn(merged, id) ? merged[id] : frameLookup[id]]));
        checkCatalog('i18n/frame-shell/zh-CN.json', frame);
      }
      installedCatalogChecked = true;
    }
  }
  return { scope: 'reviewed-desktop-modules', ...counts, noticeEffects, clientVersion: info.version,
    installedSourceChecked: true, installedCatalogChecked, installedLiteralsChecked, conditionalFilesChecked };
}
if (require.main === module) {
  try { console.log(JSON.stringify(auditUiCoverage(), null, 2)); }
  catch (error) { console.error(`UI coverage: ${error.message}`); process.exitCode = 1; }
}
module.exports = { auditUiCoverage, reviewForArchive, reviewedIonCatalog };
