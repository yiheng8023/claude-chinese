const assert = require('node:assert/strict');
const { collectMessages, validateReview, validateSources, hash } = require('../tools/ui-coverage');
// Quotes inside regexes used to hide later messages from the regex inventory.
const source = String.raw`const re=/["']/; const ignored="A"; const x={id:'not-in-catalog',defaultMessage:'Unchanged UI text'}; format({defaultMessage:'Menu label',id:'menu'}); format({id:'known'}); const t={id:'template',defaultMessage:\`Static label\`}; // 'comment'` .replaceAll('\\`', '`');
const catalog = { known: 'Existing label' };
const actual = collectMessages(source, catalog);
const compiled = 'labels("run", "Run", "abcDE012+/", "server", "Started a server at", "je/IrpfQzV")';
const partial = { 'abcDE012+/': 'Run' };
const keyed = new Set(['abcDE012+/', 'je/IrpfQzV']);
const namedRows = 'labels("run task", "Run", "abcDE012+/", "local:server", "Started", "je/IrpfQzV")';
assert.deepEqual(collectMessages(namedRows, {}, keyed), { ...partial, 'je/IrpfQzV': 'Started' });
assert.deepEqual(collectMessages(namedRows, {}, new Set()), {});
assert.deepEqual(collectMessages('fmt(t,"Run","abcDE012+/",{count},obj.value)', {}, keyed), partial);
assert.deepEqual(collectMessages('fn(t,"Other","xy12345678",{count},name)', {}, keyed), {});
const cached = 'function text(){if(cold){provider=x,msg="Run",desc="Tooltip",key="abcDE012+/"}' +
  'return fmt(provider,{defaultMessage:msg,description:desc,id:key,values:v})}';
assert.deepEqual(collectMessages(cached, {}, keyed), partial);
assert.deepEqual(collectMessages(cached.replace('defaultMessage:msg', 'note:msg'), {}, keyed), {});
assert.deepEqual(collectMessages(cached.replace('return fmt', 'return () => fmt'), {}, keyed), {});
assert.deepEqual(collectMessages('function t(){p=x,msg="Run",id="abcDE012+/";return f(p,msg,id,v)}', {}, keyed), partial);
assert.throws(() => collectMessages(cached + 'format(t,"Stop","abcDE012+/")', {}, keyed), /Conflicting/);
assert.deepEqual(collectMessages(compiled, partial), { ...partial, 'je/IrpfQzV': 'Started a server at' });
assert.deepEqual(collectMessages(compiled, {}), {}, 'Unrelated argument lists are not message tables');
assert.deepEqual(collectMessages(compiled.replace('"server"', 'userValue'), partial), partial);
assert.throws(() => collectMessages(compiled, { ...partial, 'je/IrpfQzV': 'Other' }), /disagreement/);
const compiledCalls = [
  '$Q(intl, "Product", "/EH3gvo9SF");',
  'y4(gZ, "{tokens} <unit>input and output tokens</unit>", "PfGCRh1viD", { tokens });',
  'l5("Local MCP servers", "7+U8x5o7v9");',
  'cy("title", "Message formatting", "k5Th1CslJz", "code", "Format as inline code", "j76x5NLgGz");',
  'fn(x, "remote", "isCloudRun");'
].join('\n');
const knownForCalls = new Set(['/EH3gvo9SF', '7+U8x5o7v9']);
assert.deepEqual(collectMessages([
  'l5("Claude files", "ciLKOe5nmN", {when: enabled});',
  'l5("Trusted folders", "5UZ7woP+0X", {when: desktop, shownAs: alias});',
  'l5("unrelated", "unrelated1", "literal");',
  'other("unrelated", "unrelated2", {when: enabled});'
].join('\n'), {}, new Set(['ciLKOe5nmN'])), {
  ciLKOe5nmN: 'Claude files', '5UZ7woP+0X': 'Trusted folders'
}, 'Settings rows with optional metadata must retain their conditionally displayed labels');
assert.deepEqual(collectMessages(compiledCalls, {}, knownForCalls), {
  '/EH3gvo9SF': 'Product',
  '7+U8x5o7v9': 'Local MCP servers',
  'j76x5NLgGz': 'Format as inline code',
  'k5Th1CslJz': 'Message formatting',
  'PfGCRh1viD': '{tokens} <unit>input and output tokens</unit>'
}, 'Compiled 2/3/4-arg calls and unanchored hash triple tables must be collected without matching plain identifiers');
assert.deepEqual(actual, { known: 'Existing label', menu: 'Menu label', 'not-in-catalog': 'Unchanged UI text', template: 'Static label' });
const review = { sourceFiles: [{ file: 'assets/v1/review.js', sha256: hash(source), ids: Object.keys(actual) }],
  messages: Object.fromEntries(Object.entries(actual).map(([id, english]) => [id, { english }])) };
const zh = { known: '现有标签', menu: '菜单标签', 'not-in-catalog': '既有界面文字', template: '静态标签' };
validateReview(review, zh);
const notice = { file: 'assets/v1/notice.js', sha256: hash('notice data') };
const withNotice = { ...review, noticeSources: [notice] };
validateSources(withNotice, file => file === notice.file ? 'notice data' : source, catalog);
assert.throws(() => validateSources(withNotice, () => source, catalog), /Notice source changed/);
const dynamicReview = { ...review, messages: { ...review.messages, menu: { english: actual.menu, layer: 'dynamic' } } };
assert.throws(() => validateReview(dynamicReview, zh), /Missing UI translation: menu/);
validateReview(dynamicReview, { ...zh, menu: undefined }, { menu: zh.menu });
validateSources(review, () => source, catalog);
{
  const shared = { ...review, requireSharedModules: true };
  const extra = 'assets/v1/shared-27-new.js';
  const files = [review.sourceFiles[0].file, extra, 'assets/v1/unrelated.js'];
  const read = value => file => file === extra ? value : source;
  assert.throws(() => validateSources(shared, read(''), catalog), /Missing source inventory/);
  validateSources(shared, read('export const css = "styles";'), catalog, files);
  // Production menus can refer to a catalog ID as the third argument without a descriptor.
  assert.throws(() => validateSources(shared, read('format("row", "Existing label", "known")'), catalog, files),
    /Unreviewed shared UI module: assets\/v1\/shared-27-new/);
  assert.throws(() => validateSources(shared, read('format({id:"other",defaultMessage:"New action"})'), catalog, files),
    /Unreviewed shared UI module/);
}
assert.throws(() => validateReview({ sourceFiles: [], messages: {} }, {}), /Empty/);
{
  const first = 'assets/v1/' + 'a'.repeat(48) + '-v1_12345.js';
  const second = 'assets/v1/' + 'b'.repeat(48) + '-v2_12345.js';
  const gate = { conditional: true, sha256: hash(source), ids: Object.keys(actual) };
  const conditional = { ...review, requireConditionalModules: true, sourceFiles: [gate] };
  validateReview(conditional, zh);
  validateSources(conditional, file => file === first ? source : 'export const icon = 0;', catalog, [first, second]);
  assert.throws(() => validateSources(conditional, () => source, catalog), /Missing source inventory/);
  assert.throws(() => validateSources(conditional, () => source, catalog, []), /Missing conditional UI module/);
  assert.throws(() => validateSources(conditional, () => source + ' ', catalog, [first]), /Unreviewed conditional UI module/);
  assert.throws(() => validateSources(conditional, file => file === first ? source :
    'format({id:"new",defaultMessage:"Conditional action"})', catalog, [first, second]), /Unreviewed conditional UI module/);
  assert.throws(() => validateSources({ ...conditional, sourceFiles: [{ ...gate, ids: ['known'] }] },
    () => source, catalog, [first]), /message set changed/);
  assert.throws(() => validateSources(conditional, () => source, catalog, [first], new Set()), /catalog membership changed/);
  assert.throws(() => validateReview({ ...conditional, requireConditionalModules: false }, zh), /Invalid UI source scope/);
  assert.throws(() => validateReview({ ...conditional, sourceFiles: [gate, gate] }, zh), /Duplicate/);
}
assert.throws(() => validateReview(review, { ...zh, menu: undefined }), /Empty/);
assert.throws(() => validateReview(review, { ...zh, menu: '   ' }), /Empty/);
assert.throws(() => validateReview(review, { ...zh, menu: actual.menu + ' ' }), /non-Chinese/);
const missing = { ...zh }; delete missing['not-in-catalog'];
assert.throws(() => validateReview(review, missing), /Missing UI translation/);
assert.throws(() => validateReview(review, { ...zh, menu: actual.menu }), /English fallback/);
const added = source + '\nformat({id:"new",defaultMessage:"New field"});';
assert.throws(() => validateSources(review, () => added, catalog), /source changed/);
assert.throws(() => validateSources({ ...review, sourceFiles: [{ ...review.sourceFiles[0], sha256: hash(added) }] }, () => added, catalog), /message set changed/);
assert.throws(() => collectMessages('format({id:"known",defaultMessage:"Changed"})', catalog), /disagreement/);
assert.throws(() => collectMessages('const a={id:"same",defaultMessage:"One"};const b={id:"same",defaultMessage:"Two"}'), /Conflicting/);
assert.throws(() => collectMessages('const broken = '), SyntaxError);
assert.throws(() => collectMessages('format({defaultMessage:"Unkeyed new field"})'), /Unkeyed/);
assert.deepEqual(collectMessages('format({id:lookup(command),defaultMessage:" "})'), {});
assert.throws(() => collectMessages('format({id:lookup(command),defaultMessage:"New action"})'), /Unkeyed/);
const rich = { sourceFiles: [{ ...review.sourceFiles[0], ids: ['rich'] }], messages: { rich: { english: '<link>More</link>' } } };
assert.throws(() => validateReview(rich, { rich: '更多' }), /markup/);
const nested = { ...rich, messages: { rich: { english: '<strong><link>More</link></strong>' } } };
assert.throws(() => validateReview(nested, { rich: '<strong><link>更多</strong></link>' }), /markup/);
const plural = { sourceFiles: [{ ...review.sourceFiles[0], ids: ['plural'] }], messages: { plural: { english: '{count, plural, one {# file} other {# files}}' } } };
validateReview(plural, { plural: '{count, plural, other {# 个文件}}' });
const pluralLinks = { ...plural, messages: { plural: { english: '{count, plural, one {<link>one file</link>} other {<link># files</link>}}' } } };
validateReview(pluralLinks, { plural: '{count, plural, other {<link># 个文件</link>}}' });
const currentReview = require('./fixtures/desktop-ui-20.12914.0.json');
{
  // CI without a client still has to catch an installer silently dropping JS-only keys.
  const conditional = currentReview.sourceFiles.filter(r => r.conditional);
  const ids = new Set(conditional.flatMap(record => record.ids));
  const extra = new Set(require('../dict/catalog-policy.json').ion.extraIds);
  assert(currentReview.requireConditionalModules);
  assert.equal(conditional.length, 43);
  assert.equal(ids.size, 2469);
  for (const id of ids) assert.equal(extra.has(id), Boolean(currentReview.messages[id].inlineOnly), id);
}
const { inlineIonTranslations } = require('../core/catalogs');
const inline = { live: '现有标签', conditional: '条件菜单', stale: '历史条目', '+MH0VdRCHz': 'Claude' };
const active = new Set(['live', '+MH0VdRCHz']);
const policy = { extraIds: ['conditional'] };
assert.deepEqual(inlineIonTranslations(active, inline, policy), {
  live: '现有标签', conditional: '条件菜单', '+MH0VdRCHz': 'Claude'
});
assert.deepEqual(inlineIonTranslations(active, inline, {}), inline);
assert.equal(inlineIonTranslations(active, inline, { extraIds: [] }).conditional, undefined);
assert.equal(inlineIonTranslations(active, inline, policy).stale, undefined);
assert.equal(inline.stale, '历史条目');
const { reviewForArchive, reviewedIonCatalog } = require('../tools/audit-ui-coverage');
{
  const english = { label: 'Label', fallback: 'English' };
  const translations = { label: '标签', extra: '额外', stale: '过期' };
  const policy = { extraIds: ['extra', 'missing'] };
  const known = new Set(['label']);
  assert.deepEqual(reviewedIonCatalog(english, known, translations, policy),
    { label: '标签', fallback: 'English', extra: '额外' });
  assert.deepEqual(reviewedIonCatalog({}, known, translations, policy), { extra: '额外' });
  assert.deepEqual(reviewedIonCatalog(null, known, translations, policy), { label: '标签', extra: '额外' });
  assert.deepEqual(english, { label: 'Label', fallback: 'English' });
}
const { checkCurrentKeys } = require('../tools/audit-full-catalog');
const { headerSha256 } = require('../dict/catalog-policy.json').ion;
assert.throws(() => reviewForArchive('unknown'), /Unreviewed UI archive/);
const windows = reviewForArchive(headerSha256.win32);
const linux = reviewForArchive(headerSha256.linux);
assert.equal(windows, currentReview);
assert.equal(linux.messages, windows.messages);
assert.deepEqual(windows.sourceFiles.map(r => r.ids), linux.sourceFiles.map(r => r.ids));
const changedNames = linux.sourceFiles.filter((r, i) => r.file !== windows.sourceFiles[i].file);
const changedHashes = linux.sourceFiles.filter((r, i) => r.sha256 !== windows.sourceFiles[i].sha256);
assert.equal(changedNames.length, 1);
assert.match(changedNames[0].file, /^assets\/v1\/index-/);
assert.equal(changedHashes.length, 34);
assert(changedHashes.every(r => r.conditional));
for (const review of [windows, linux]) {
  validateReview(review, require('../dict/ion-zh-CN.json'), require('../dict/dynamic-zh-CN.json'));
}
checkCurrentKeys('ion', { live: '有效' }, new Set(['live']));
assert.throws(() => checkCurrentKeys('ion', { old: '过期' }, new Set(['live'])), /过期|已停用/);
assert.equal(require('../dict/ion-zh-CN.json')['e/PjhY7W0C'], '复制到剪贴板（已脱敏）', 'Redacted export must describe secret masking, not generic editing');
console.log('PASS: AST UI inventory catches unchanged omissions, unknown catalog IDs, regex quotes, English fallback and source drift');
