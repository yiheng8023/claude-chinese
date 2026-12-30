const assert = require('node:assert/strict');
const { collectMessages, validateReview, validateSources, hash } = require('../tools/ui-coverage');
// Quotes inside regexes used to hide later messages from the regex inventory.
const source = String.raw`const re=/["']/; const ignored="A"; const x={id:'not-in-catalog',defaultMessage:'Unchanged UI text'}; format({defaultMessage:'Menu label',id:'menu'}); format({id:'known'}); const t={id:'template',defaultMessage:\`Static label\`}; // 'comment'` .replaceAll('\\`', '`');
const catalog = { known: 'Existing label' };
const actual = collectMessages(source, catalog);
const compiled = 'labels("run", "Run", "abcDE012+/", "server", "Started a server at", "je/IrpfQzV")';
const partial = { 'abcDE012+/': 'Run' };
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
const currentReview = require('./fixtures/desktop-ui-20.10192.1.json');
{
  // CI without a client still has to catch an installer silently dropping JS-only keys.
  const conditional = currentReview.sourceFiles.filter(r => r.conditional);
  const ids = new Set(conditional.flatMap(record => record.ids));
  const extra = new Set(require('../dict/catalog-retirements.json')
    .find(row => row.clientVersion === currentReview.clientVersion).ion.extraIds);
  assert(currentReview.requireConditionalModules);
  assert.equal(conditional.length, 43);
  assert.equal(ids.size, 2469);
  for (const id of ids) assert.equal(extra.has(id), Boolean(currentReview.messages[id].inlineOnly), id);
}
const currentEnglish = Object.fromEntries(Object.entries(currentReview.messages).map(([id, rec]) => [id, rec.english]));
const { matchIonTranslations, inlineIonTranslations } = require('../core/catalogs');
const inline = { live: '现有标签', conditional: '条件菜单', stale: '历史条目', '+MH0VdRCHz': 'Cowork' };
const active = new Set(['live', '+MH0VdRCHz']);
const policy = { extraIds: ['conditional'], variantIds: ['+MH0VdRCHz'] };
assert.deepEqual(inlineIonTranslations(active, inline, policy), {
  live: '现有标签', conditional: '条件菜单', '+MH0VdRCHz': 'Claude'
});
assert.deepEqual(inlineIonTranslations(active, inline, {}), inline);
assert.equal(inlineIonTranslations(active, inline, { extraIds: [] }).conditional, undefined);
assert.equal(inlineIonTranslations(active, inline, { ids: ['stale'] }).stale, undefined);
assert.equal(inline.stale, '历史条目');
validateReview(currentReview, matchIonTranslations(currentEnglish, require('../dict/ion-zh-CN.json')), require('../dict/dynamic-zh-CN.json'));
const linuxReview = require('./fixtures/desktop-ui-6.28899.6.json');
const linuxEnglish = Object.fromEntries(Object.entries(linuxReview.messages).map(([id, rec]) => [id, rec.english]));
validateReview(linuxReview, matchIonTranslations(linuxEnglish, require('../dict/ion-zh-CN.json')), require('../dict/dynamic-zh-CN.json'));
assert.equal(require('../dict/ion-zh-CN.json')['e/PjhY7W0C'], '复制到剪贴板（已脱敏）', 'Redacted export must describe secret masking, not generic editing');
console.log('PASS: AST UI inventory catches unchanged omissions, unknown catalog IDs, regex quotes, English fallback and source drift');
