const assert = require('node:assert/strict');
const vm = require('node:vm');
const { patchShellLocale, shellWithNativeFallback } = require('../core/shell-locale');
const { patchShellDeveloperUi } = require('../core/shell-developer-ui');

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

const developerMenu = 'const other = {title:"Inspector"};' +
  'function developerLabel(){return loc().formatMessage({defaultMessage:"Developer",id:"0tZLEYF8mJ"})}' +
  'var Hpo=()=>({label:`Enable Main Process Debugger (localhost:${Vpo})`,type:"checkbox",checked:false,click:handler});' +
  'function dialog(){return {title:"Inspector",message:`Inspector session is active. Open Chrome DevTools (chrome://inspect) in a browser of your choice, and add localhost:${Vpo} under Configure.`}}' +
  'function Jpo(){}';
const patchedDeveloperMenu = patchShellDeveloperUi(developerMenu);
assert.notEqual(patchedDeveloperMenu, developerMenu);
assert.equal(patchShellDeveloperUi(patchedDeveloperMenu), patchedDeveloperMenu, 'Repeated patching must preserve the compiled menu');
const unrelatedInspector = developerMenu.replace('0tZLEYF8mJ', 'other');
assert.equal(patchShellDeveloperUi(unrelatedInspector), unrelatedInspector);
const shellZh = require('../dict/zh-CN.json');
for (const dictionary of [{}, shellZh]) {
  const handler = () => 42;
  const loc = () => ({formatMessage: ({defaultMessage, id}, values) =>
    (dictionary[id] ?? defaultMessage).replace('{port}', values?.port)});
  const rendered = vm.runInNewContext(patchedDeveloperMenu + ';({item:Hpo(),info:dialog(),other})', {loc, Vpo: 9229, handler});
  assert.equal(rendered.item.label, dictionary === shellZh ? '启用主进程调试器（localhost:9229）' : 'Enable Main Process Debugger (localhost:9229)');
  assert.equal(rendered.item.checked, false);
  assert.equal(rendered.item.click, handler);
  assert.match(rendered.info.message, /chrome:\/\/inspect/);
  assert.match(rendered.info.message, /localhost:9229/);
  assert.equal(rendered.other.title, 'Inspector');
}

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
