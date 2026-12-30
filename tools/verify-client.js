/** Read-only checks against the actual installed bytes, not success flags alone. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const { getClaudeInstallation } = require('../core/msix-detector');
const { artifactPaths, hashFile, readMeta, verifyIntegrity } = require('../core/asar-transaction');
const { bootstrapFiles, patchFirstPaint, patchGatedLocaleFallback, hasPatchedGatedLocaleFallback } = require('../core/first-paint');
const { patchGatedMessagesLocale } = require('../core/shell-locale');

function verifyClient(customPath) {
  const info = getClaudeInstallation(customPath);
  assert(info.resourcesPath, info.error || '未找到安装资源');
  assert(info.isPatched && !info.needsUpdate, '实际文件或词库版本未与当前汉化对齐');
  const res = info.resourcesPath;
  const meta = readMeta(res);
  assert.equal(meta.mode, 'asar_repack', '此检查器面向 Windows 双 ASAR 布局');
  for (const [name, file] of artifactPaths(res)) {
    assert.equal(hashFile(file), meta.archives[name].patchedHash, `${name} 实际补丁哈希`);
    assert.equal(hashFile(file + '.orig.bak'), meta.archives[name].originalHash, `${name} 原版备份哈希`);
  }
  verifyIntegrity(res, path.join(path.dirname(res), 'claude.exe'));
  const ion = path.join(res, 'ion-dist.asar');
  const app = path.join(res, 'app.asar');
  const origIonEntries = new Set(asar.listPackage(ion + '.orig.bak').map(file => file.replace(/\\/g, '/').replace(/^\//, '')));
  const patchedIonEntries = new Set(asar.listPackage(ion).map(file => file.replace(/\\/g, '/').replace(/^\//, '')));
  const originalLocales = new Set(asar.listPackage(app + '.orig.bak').map(file => file.replace(/\\/g, '/').replace(/^\//, '')));
  assert(originalLocales.has('resources/i18n/en-US.json'), '缺少外壳原版英文词库');
  assert(origIonEntries.has('i18n/dynamic/en-US.json'), '缺少动态原版英文词库');
  // Check every shipped language, including scripts newly added by the host.
  let originalCatalogsChecked = 0;
  for (const [archive, files, pattern] of [
    [app, originalLocales, /^resources\/i18n\/[^/]+\.json$/],
    [ion, origIonEntries, /^i18n\/(?:(?:dynamic|frame-shell)\/)?[^/]+\.json$/]
  ]) {
    for (const file of files) {
      if (!pattern.test(file)) continue;
      const entry = path.normalize(file);
      assert(asar.extractFile(archive, entry).equals(asar.extractFile(archive + '.orig.bak', entry)),
        `${path.basename(archive)}/${file} 原版词库字节不一致`);
      originalCatalogsChecked++;
    }
  }
  const catalogChecks = [];
  if (origIonEntries.has('i18n/en-US.json')) {
    catalogChecks.push('english-bytes-preserved');
  } else {
    assert(!patchedIonEntries.has('i18n/en-US.json'), '不得为无 en-US.json 的新版本伪造英文词典');
    assert(patchedIonEntries.has('i18n/zh-CN.json'), '缺少 i18n/zh-CN.json');
    assert(patchedIonEntries.has('i18n/dynamic/zh-CN.json'), '缺少 i18n/dynamic/zh-CN.json');
    catalogChecks.push('english-source-layout-preserved');
  }
  if (origIonEntries.has('frame-shell.html') && [...origIonEntries].some(file => file.startsWith('i18n/frame-shell/'))) {
    assert(patchedIonEntries.has('i18n/frame-shell/zh-CN.json'), '缺少 i18n/frame-shell/zh-CN.json');
    const frameHtml = asar.extractFile(ion, 'frame-shell.html').toString('utf8');
    assert(/data-shipped="[^"]*\bzh-CN\b[^"]*"/.test(frameHtml), 'frame-shell.html 未在 data-shipped 注册 zh-CN');
    assert(/data-catalogs="[^"]*\bzh-CN:[a-f0-9]{8}\b[^"]*"/.test(frameHtml), 'frame-shell.html 未在 data-catalogs 注册 zh-CN');
    catalogChecks.push('frame-shell-zh-registered');
  }
  const nativeChecks = [];
  for (const locale of ['zh-Hans', 'zh-Hant']) {
    const entry = 'resources/i18n/' + locale + '.json';
    if (originalLocales.has(entry)) {
      nativeChecks.push(locale + '-bytes-preserved');
    }
  }
  const localeFiles = asar.listPackage(app).filter(file => file.endsWith('.js') && file.includes('build'));
  let registered = 0;
  for (const file of localeFiles) {
    const code = asar.extractFile(app, file.replace(/^[\\/]/, '')).toString('utf8');
    if (code.includes('zh:"zh-CN","zh-CN":"zh-CN","zh-Hans":"zh-CN"')) registered++;
  }
  assert.equal(registered, 1, '主进程中文语言注册');
  const startupChecks = [];
  const origAppBuildFiles = asar.listPackage(app + '.orig.bak').filter(file => file.endsWith('.js') && file.includes('build'));
  let gatedMessagesVerified = false;
  let gatedCatalogBundled = false;
  for (const file of origAppBuildFiles) {
    const entry = file.replace(/^[\\/]/, '');
    const original = asar.extractFile(app + '.orig.bak', entry).toString('utf8');
    if (!original.includes('exports.gatedMessagesFor=')) continue;
    const expected = patchGatedMessagesLocale(original);
    assert.equal(expected.matchCount, 1, '门控词库语言白名单匹配');
    assert.equal(expected.loaderCount, 1, '门控词库懒加载映射匹配');
    const installed = asar.extractFile(app, entry).toString('utf8');
    assert(installed !== original && installed === expected.content, '门控词库语言白名单与加载器补丁');
    gatedMessagesVerified = true;
    const gatedDictPath = path.join(__dirname, '..', 'dict', 'gated-zh-CN.json');
    if (fs.existsSync(gatedDictPath)) {
      const gatedDict = JSON.parse(fs.readFileSync(gatedDictPath, 'utf8'));
      const expectedModule = `"use strict";var e=${JSON.stringify(gatedDict)};exports.default=e,exports.keptHere=e;\n`;
      const bundled = asar.extractFile(app, path.join('.vite', 'build', 'gated-zh-CN.js')).toString('utf8');
      assert.equal(bundled, expectedModule, '门控词库中文模块字节不一致');
      gatedCatalogBundled = true;
    }
  }
  if (gatedMessagesVerified) startupChecks.push('gated-messages-locale-registered');
  if (gatedCatalogBundled) startupChecks.push('gated-messages-catalog-bundled');
  const knownBootstrap = bootstrapFiles.get(info.version);
  const candidateFiles = knownBootstrap
    ? [path.join('assets', 'v1', knownBootstrap)]
    : [...origIonEntries].filter(file => /^assets\/v1\/shared-[^/]+\.js$/.test(file)).map(file => path.normalize(file));
  for (const entry of candidateFiles) {
    const original = asar.extractFile(ion + '.orig.bak', entry).toString('utf8');
    if (!knownBootstrap && (!original.includes('window.__I18N_CATALOG_PRELOAD__') || !original.includes('i18n:catalog_gate'))) continue;
    const installed = asar.extractFile(ion, entry).toString('utf8');
    assert(installed !== original && installed === patchFirstPaint(path.basename(entry), original), '首帧词库加载补丁');
    startupChecks.push('desktop-catalog-priming');
    break;
  }
  let gatedFallbackVerified = false;
  for (const file of [...origIonEntries].filter(item => /^assets\/v1\/shared-[^/]+\.js$/.test(item))) {
    const entry = path.normalize(file);
    const original = asar.extractFile(ion + '.orig.bak', entry).toString('utf8');
    if (patchGatedLocaleFallback(original) === original) continue;
    const installed = asar.extractFile(ion, entry).toString('utf8');
    assert.equal(hasPatchedGatedLocaleFallback(installed), true, '渲染进程门控词库回退补丁');
    assert.equal(patchGatedLocaleFallback(installed), installed, '渲染进程门控词库回退补丁幂等');
    gatedFallbackVerified = true;
  }
  if (gatedFallbackVerified) startupChecks.push('gated-locale-fallback');
  function fuseWire(file) {
    const buffer = fs.readFileSync(file);
    const index = buffer.indexOf('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
    assert(index >= 0 && buffer[index + 38] === 0x31, 'Fuse 4 必须保持开启');
    return buffer.subarray(index + 32, index + 34 + buffer[index + 33]);
  }
  const exe = path.join(path.dirname(res), 'claude.exe');
  assert.deepEqual(fuseWire(exe), fuseWire(exe + '.orig.bak'), '熔丝向量保持原样');
  return { verified: true, clientVersion: info.version, toolkitVersion: meta.toolkitVersion,
    resourcesPath: res, originalCatalogsChecked, checks: ['actual-file-hashes', 'original-backups', 'embedded-asar-integrity', ...catalogChecks,
      ...nativeChecks, 'shell-locale-registered', 'fuses-unchanged', ...startupChecks] };
}

if (require.main === module) {
  try { console.log(JSON.stringify(verifyClient(process.argv[2]), null, 2)); }
  catch (error) { console.error(`验证失败: ${error.message}`); process.exitCode = 1; }
}
module.exports = { verifyClient };
