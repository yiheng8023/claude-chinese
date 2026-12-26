const assert = require('node:assert/strict');
const vm = require('node:vm');
const { patchShellLocale, shellWithNativeFallback } = require('../core/shell-locale');

const base = Object.freeze({ own: 'Ours', ready: 'Ready {name}', count: '{n, plural, other {# items}}', markup: 'Plain', bad: 'Bad' });
const simplified = Object.freeze({ own: '官方', ready: '{name} 已就绪', count: '{n} 项', markup: '<a>超链接</a>', bad: 1, old: '已过期' });
assert.deepEqual(shellWithNativeFallback(base, simplified, { own: '自定义' }), { ...base, ready: '{name} 已就绪' });
assert.deepEqual(shellWithNativeFallback(base, null, {}), base);

// The main-process IPC catalog must accept Chinese after upstream renames symbols.
for (const name of ['fwt', 'DTt', '$newMap_42']) {
  const source = `var ${name}={en:"en-US",de:"de-DE",fr:"fr-FR",id:"id-ID"};` +
    `var accepted=new Set(Object.values(${name}));var fallback="en-US";` +
    'function getInitialLocale(system){return accepted.has(system)?system:fallback}';
  const patched = patchShellLocale(source);
  assert.equal(patched.mapCount, 1);
  const context = vm.createContext({});
  vm.runInContext(patched.content, context);
  assert.equal(context.getInitialLocale('zh-CN'), 'zh-CN');
  assert.equal(context.getInitialLocale('fr-FR'), 'fr-FR');
  assert.equal(context.getInitialLocale('unknown'), 'en-US');
  assert.equal(patchShellLocale(patched.content).content, patched.content);
}
const unrelated = 'const settings={en:"en-US",secret:"not a locale map"};';
assert.equal(patchShellLocale(unrelated).content, unrelated);
assert.equal(patchShellLocale(unrelated).mapCount, 0);

const { JS_LITERAL_PATCHES } = require('../core/patcher');
const picker = JS_LITERAL_PATCHES.find(patch => patch.id === 'language-picker-zh-cn-display');
const original = `var languages={${picker.restoreEn}};`;
const older = `var languages={"zh-CN":{name:"Chinese (Simplified)",localName:"\\u4E2D\\u6587\\uFF08\\u7B80\\u4F53\\uFF09"},${picker.restoreEn}};`;
const updated = original.replace(picker.enPattern, picker.zhSnippet);
assert.equal(older.replace(picker.enPattern, picker.zhSnippet), updated);
assert.equal(updated.replace(picker.enPattern, picker.zhSnippet), updated);
assert.equal(updated.replace(picker.zhPattern, picker.restoreEn), original);
assert.equal(older.replace(picker.zhPattern, picker.restoreEn), original);
const labels = vm.runInNewContext(updated + 'languages["zh-CN"]');
assert.equal(labels.name, 'Chinese (China)');
assert.equal(labels.localName, '中文（中国）');
console.log('PASS: shell locale selection survives symbol renaming and preserves English fallback');

// Both scripts ship with the shell before they ship with the main UI.
// A picker label, dynamic subset, or backup is not a main catalog.
{
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const { getClaudeInstallation } = require('../core/msix-detector');
  const { packAsarSync, applyPatch, restorePatch } = require('../core/patcher');
  const { runPreflightCheck } = require('../core/preflight');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-native-locale-'));
  const res = path.join(root, 'resources');
  const ion = path.join(res, 'ion-dist');
  const write = (name, value = '{"label":"中文"}') => {
    const dest = path.join(res, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, value);
  };
  const inspect = () => getClaudeInstallation(root);
  const assertSkipped = () => {
    assert.equal(inspect().hasNativeChinese, true);
    const preflight = runPreflightCheck({ customPath: root });
    assert(preflight.allPassed && !preflight.checks.some(c => c.id === 'process-locking'));
    assert.equal(applyPatch({ customPath: root }).nativeSupported, true);
    assert.equal(restorePatch({ customPath: root }).nativeSupported, true);
    assert(!fs.existsSync(path.join(res, '.claude_chinese_meta.json')));
  };
  try {
    write('zh-Hans.json');
    write('zh-Hant.json');
    write('ion-dist/i18n/en-US.json', '{"label":"Label"}');
    write('ion-dist/i18n/zh-Hant.json');
    write('ion-dist/i18n/dynamic/zh-CN.json');
    write('ion-dist/i18n/frame-shell/zh-Hans.json');
    write('ion-dist/assets/v1/labels.js', 'const names={"zh-Hans":"Chinese (Simplified)"}');
    assert.deepEqual(inspect().bundledChinese, { shell: ['zh-Hans', 'zh-Hant'], ion: ['zh-Hant'] });
    assert.equal(inspect().hasNativeChinese, false);
    // The host may introduce a partial zh-CN resource before the main UI.
    const originalPartial = '{ "label": "原版局部词库" }\n';
    const partial = ['zh-CN.json', 'ion-dist/i18n/dynamic/zh-CN.json', 'ion-dist/i18n/zh-CN.overrides.json'];
    for (const file of partial) write(file, originalPartial);
    for (const action of [applyPatch, applyPatch, restorePatch]) {
      const result = action({ customPath: root });
      assert(result.success, result.error);
      for (const file of partial) assert.equal(fs.readFileSync(path.join(res, file), 'utf8') === originalPartial, true, file);
      assert.equal(fs.existsSync(path.join(ion, 'i18n/zh-CN.json')), action === applyPatch);
      assert.equal(inspect().isPatched, action === applyPatch);
    }
    assert.equal(applyPatch({ customPath: root }).success, true);
    // An upstream update replaced a generated catalog before restore.
    write('ion-dist/i18n/zh-CN.json');
    assert.equal(restorePatch({ customPath: root }).success, true);
    assertSkipped();
    assert.equal(fs.readFileSync(path.join(ion, 'i18n/zh-CN.json'), 'utf8'), '{"label":"中文"}');
    assert.equal(fs.readFileSync(path.join(ion, 'i18n/dynamic/zh-CN.json'), 'utf8'), originalPartial);
    fs.renameSync(path.join(ion, 'i18n/zh-CN.json'), path.join(ion, 'i18n/zh-CN.json.old'));
    fs.unlinkSync(path.join(ion, 'i18n/en-US.json'));
    const archive = path.join(res, 'ion-dist.asar');
    packAsarSync(ion, archive);
    assert.equal(inspect().hasNativeChinese, false);
    write('ion-dist/i18n/zh-Hans.json');
    packAsarSync(ion, archive);
    const original = fs.readFileSync(archive);
    assertSkipped();
    assert.deepEqual(fs.readFileSync(archive), original);
    write('.claude_chinese_meta.json', '{"mode":"asar_repack","totalEntries":1}');
    assert.equal(inspect().hasNativeChinese, false);
    assert.equal(inspect().isPatched, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  console.log('PASS: preserve bundled Simplified Chinese, distinguish shell, traditional and partial resources');
}
