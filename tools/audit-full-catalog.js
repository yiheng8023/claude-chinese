/** 全量检查已安装 ion-dist.asar 的主词库、frame-shell、inline-only 与 dynamic 词库覆盖率。 */
const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const { isDeepStrictEqual } = require('node:util');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { catalogPolicy, inlineIonTranslations, mergeTranslations, extractInlineMessages } = require('../core/catalogs');
const { hash } = require('./ui-coverage');
const { shellWithNativeFallback } = require('../core/shell-locale');
const { validateDictionary } = require('./icu-validator');

// Reject stale dictionary entries on the exact reviewed builds. Other
// versions may have a different catalog and are not pruning references.
function checkCurrentKeys(layer, translations, active) {
  const stale = Object.keys(translations).filter(id => !active.has(id));
  if (stale.length) throw Error(layer + ' 已停用的词条 ' + stale.length + ': ' + stale.slice(0, 5).join(', '));
}

// The desktop shell has its own native zh-Hans translations. Count them only
// when the installer's fallback checks accept the exact string for this key.
function auditShellCatalog(original, installed) {
  const entries = new Set(asar.listPackage(original).map(f => f.replaceAll('\\', '/').replace(/^\//, '')));
  const entry = locale => 'resources/i18n/' + locale + '.json';
  const read = (file, locale) => JSON.parse(asar.extractFile(file, path.normalize(entry(locale))).toString('utf8'));
  const english = read(original, 'en-US');
  const native = entries.has(entry('zh-Hans')) ? read(original, 'zh-Hans') : {};
  const overrides = require('../dict/zh-CN.json');
  const ion = require('../dict/ion-zh-CN.json');
  const policy = catalogPolicy('shell', hash(asar.getRawHeader(original).headerString));
  if (policy.extraIds) checkCurrentKeys('外壳', overrides, new Set(Object.keys(english)));
  const base = shellWithNativeFallback(english, native, overrides);
  const expected = entries.has(entry('zh-CN')) ? read(original, 'zh-CN')
    : mergeTranslations(base, overrides, policy.extraIds, ion);
  const check = validateDictionary(english, expected);
  const keys = Object.keys(english);
  const absent = [...check.missing, ...check.invalid.map(row => row.key),
    ...(policy.extraIds || []).filter(id => !expected[id])];
  if (!keys.length || absent.length) throw Error('外壳词库缺失或 ICU 结构不符: ' + absent.slice(0, 5).join(', '));
  const fallback = keys.filter(id => !Object.hasOwn(overrides, id) && english[id] === expected[id]);
  const untranslated = fallback.filter(id => !/^Claude(?: Code)?$/.test(english[id])
    && /[A-Za-z]/.test(english[id].replace(/\{\w+\}/g, '')));
  if (untranslated.length) throw Error('外壳词条回退到英文: ' + untranslated.slice(0, 5).join(', '));
  if (installed && !isDeepStrictEqual(read(installed, 'zh-CN'), expected)) {
    throw Error('已安装外壳词库与原生译文、项目覆写及额外引用不符');
  }
  return { keys: keys.length, nativeTranslations: keys.filter(id => base[id] !== english[id]).length,
    extraIds: policy.extraIds?.length ?? 0, installedChecked: Boolean(installed) };
}

function auditFullCatalog(info = getClaudeInstallation()) {
  const archive = info.resourcesPath && path.join(info.resourcesPath, 'ion-dist.asar');
  if (!archive || !fs.existsSync(archive)) {
    return { scope: 'no-client-installed', skipped: true };
  }
  const originals = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath));
  const source = originals.find(x => x.name === 'ion-dist.asar').source;
  const shell = originals.find(x => x.name === 'app.asar');
  asar.uncacheAll();
  const shellCatalog = shell && auditShellCatalog(shell.source,
    info.isPatched && !info.needsUpdate ? path.join(info.resourcesPath, 'app.asar') : null);
  const files = asar.listPackage(source).map(file => file.replaceAll('\\', '/').replace(/^\//, ''));
  const fileSet = new Set(files);
  const readJson = entry => JSON.parse(asar.extractFile(source, path.normalize(entry)).toString('utf8'));

  const ionZh = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dict', 'ion-zh-CN.json'), 'utf8'));
  const dynZh = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dict', 'dynamic-zh-CN.json'), 'utf8'));
  const mainRef = fileSet.has('i18n/en-US.json')
    ? 'i18n/en-US.json'
    : files.find(file => /^i18n\/(?!zh-CN(?:\.overrides)?\.json$)[^/]+\.json$/.test(file));
  const frameRef = files.find(file => /^i18n\/frame-shell\/(?!zh-CN)[^/]+\.json$/.test(file));
  const dynRef = fileSet.has('i18n/dynamic/en-US.json') ? 'i18n/dynamic/en-US.json' : null;

  const mainIds = mainRef ? Object.keys(readJson(mainRef)) : [];
  const frameIds = frameRef ? Object.keys(readJson(frameRef)) : [];
  const dynIds = dynRef ? Object.keys(readJson(dynRef)) : [];
  const knownIds = new Set([...mainIds, ...frameIds]);

  const mainEn = fileSet.has('i18n/en-US.json') ? readJson('i18n/en-US.json') : null;
  const inline = extractInlineMessages(source, files, knownIds);
  if (!mainIds.length || (!mainEn && !Object.keys(inline).length)) {
    throw Error('主界面目录或内嵌英文消息为空，无法判断覆盖率。');
  }
  const extra = Object.keys(inline).filter(id => !knownIds.has(id));
  const dynamicEn = dynRef ? readJson(dynRef) : {};
  const policy = catalogPolicy('ion', hash(asar.getRawHeader(source).headerString));
  if (policy.extraIds) {
    checkCurrentKeys('主界面', ionZh, new Set([...knownIds, ...extra]));
    checkCurrentKeys('动态消息', dynZh, new Set([...dynIds, ...policy.dynamicExtraIds]));
    if (!isDeepStrictEqual(new Set(extra), new Set(policy.extraIds))) {
      throw Error('内嵌消息键与当前原版不一致，请重新核对。');
    }
  }
  const merged = mainEn
    ? mergeTranslations(mainEn, ionZh, policy.extraIds)
    : inlineIonTranslations(mainIds, ionZh, policy);
  const mergedDynamic = mergeTranslations(dynamicEn, dynZh, policy.dynamicExtraIds);
  const missing = (ids, dict) => ids.filter(id => !Object.hasOwn(dict, id) || !dict[id]?.trim());
  const missingMain = missing(mainIds, ionZh);
  const missingFrame = missing(frameIds, ionZh);
  const missingInline = missing(extra, ionZh);
  const missingDyn = missing([...dynIds, ...(policy.dynamicExtraIds || [])], dynZh);
  const dropped = [...mainIds, ...extra].filter(id => ionZh[id] && !Object.hasOwn(merged, id));
  if (missingMain.length || missingFrame.length || missingInline.length || missingDyn.length || dropped.length) {
    const sample = [...missingMain, ...missingFrame, ...missingInline, ...missingDyn, ...dropped].slice(0, 5);
    throw Error('主界面缺少 ' + missingMain.length + '，独立窗口缺少 ' + missingFrame.length +
      '，内嵌消息缺少 ' + missingInline.length + '，动态消息缺少 ' + missingDyn.length +
      '，打包遗漏 ' + dropped.length + '。示例 ' + sample.join(', '));
  }
  const checks = [
    validateDictionary({ ...mainEn, ...inline }, ionZh),
    validateDictionary(dynamicEn, dynZh),
  ];
  const invalid = checks.flatMap(r => r.invalid);
  if (invalid.length) throw Error('ICU 结构不符: ' + invalid.slice(0, 5).map(r => r.key).join(', '));

  let installedChecked = false;
  if (info.isPatched && !info.needsUpdate) {
    const verify = (entry, expected) => {
      const actual = JSON.parse(asar.extractFile(archive, path.normalize(entry)).toString('utf8'));
      // If the publisher supplies this catalog, installation leaves it intact.
      const target = fileSet.has(entry) ? readJson(entry) : expected;
      if (!isDeepStrictEqual(actual, target)) throw Error('已安装词库与目标内容不符: ' + entry);
    };
    verify('i18n/zh-CN.json', merged);
    if (frameRef) verify('i18n/frame-shell/zh-CN.json', Object.fromEntries(frameIds.map(id => [id, ionZh[id]])));
    if (dynRef) verify('i18n/dynamic/zh-CN.json', mergedDynamic);
    installedChecked = true;
  }

  return {
    scope: 'installed-client-full-catalog',
    clientVersion: info.version,
    shellCatalog,
    mainIds: mainIds.length,
    frameShellIds: frameIds.length,
    inlineOnlyIds: extra.length,
    englishPairs: checks[0].validCount,
    dynamicIds: dynIds.length,
    missingTotal: 0,
    installedChecked,
  };
}

if (require.main === module) {
  try { console.log(JSON.stringify(auditFullCatalog(), null, 2)); }
  catch (error) { console.error(`全量词库检查失败: ${error.message}`); process.exitCode = 1; }
}

module.exports = { checkCurrentKeys, auditFullCatalog, auditShellCatalog };
