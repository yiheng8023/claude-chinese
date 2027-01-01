const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const acorn = require('acorn');
const { patchJsFiles, JS_LITERAL_PATCHES } = require('../core/patcher');
const { records, scopedUiPatches, buildPatchGuard } = require('../core/scoped-ui');
const guard = buildPatchGuard([{ enGuard: 'a.b?[x]', zhGuard: '名称($)' }]);
assert(!guard('axbxx'));
assert(guard('prefix a.b?[x] suffix'));
assert(guard('名称($)') && guard('名称($)'), 'Chinese guards must match on repeated calls');
assert(buildPatchGuard([{ enGuard: 'x' }])('y'), 'An unguarded rule must use the full scan');
const globalRules = JS_LITERAL_PATCHES.filter(patch => !patch.files && !patch.anchors);
const globalGuard = buildPatchGuard(globalRules);
for (const rule of globalRules) {
  assert(globalGuard(rule.enGuard) && globalGuard(rule.zhGuard), rule.id);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-scoped-ui-'));
try {
  const contexts = new Map();
  for (const [index, record] of records.entries()) {
    const name = record.file;
    const previous = contexts.get(name) || [];
    // A whole menu and its individual labels must not both claim the same source.
    for (const other of previous) {
      assert(!other.before.includes(record.before) && !record.before.includes(other.before),
        `Overlapping scoped rules in ${name}: ${record.english} / ${other.english}`);
    }
    previous.push(record);
    contexts.set(name, previous);
    const dir = path.join(root, String(index)); fs.mkdirSync(dir);
    const file = path.join(dir, path.posix.basename(record.file));
    const before = /^(?:[\w$]+)=/.test(record.before)
      ? `const ${record.before};`
      : `const preset={${record.before}};`;
    const anchors = record.anchor ? (Array.isArray(record.anchor) ? record.anchor : [record.anchor]) : [];
    const anchorStub = anchors.map(a => `/* ${a} */`).join('\n');
    const source = `${anchorStub}\n${before}\nconst authored=${JSON.stringify(record.english)};`;
    const unrelatedSource = `${before}\nconst authored=${JSON.stringify(record.english)};`;
    fs.writeFileSync(file, source);
    fs.writeFileSync(path.join(dir, 'unrelated.js'), unrelatedSource);
    fs.writeFileSync(path.join(dir, 'copy.js'), source);
    const hits = Object.fromEntries(JS_LITERAL_PATCHES.map(p => [p.id, 0]));
    const result = patchJsFiles(dir, hits, { isAsarMode: true });
    assert.equal(result.error, null);
    const translated = fs.readFileSync(file, 'utf8');
    assert(translated.includes(record.after), record.english);
    assert(translated.includes(`const authored=${JSON.stringify(record.english)};`), 'Runtime/user string remains unchanged');
    assert.equal(fs.readFileSync(path.join(dir, 'unrelated.js'), 'utf8'), unrelatedSource, 'Same literal without anchor remains unchanged');
    assert.equal(fs.readFileSync(path.join(dir, 'copy.js'), 'utf8'), source, 'A matching anchor outside its reviewed module stays untouched');
    acorn.parse(translated, { ecmaVersion: 'latest', sourceType: 'module' });
    patchJsFiles(dir, hits, { isAsarMode: true });
    assert.equal(fs.readFileSync(file, 'utf8'), translated, 'Idempotent scoped patch');
    const patch = scopedUiPatches[index];
    assert.equal(translated.replace(patch.zhPattern, patch.restoreEn), source, 'Fallback restore returns the exact original source');
  }
  console.log(`PASS: ${records.length} scoped UI patches preserve unrelated modules and authored values, parse, repeat and restore`);
} finally { fs.rmSync(root, { recursive: true, force: true }); }

// Exercise the actual replacement expressions, including their non-Chinese branches.
{
  const vm = require('node:vm');
  const [date, details, language] = require('../core/deprecation-ui').records;
  const { labels, effects } = require('../dict/deprecation-zh-CN.json');
  const { validateNoticeEffects } = require('../tools/ui-coverage');
  const schema = 'const notices = [{kind:"behavior",use:"A",effect:"Same"},{kind:"setting",use:"B",effect:"Same"},{effect:"deny"}]';
  const sampleDict = { labels: { A: '甲', B: '乙' }, effects: { Same: '相同' } };
  assert.equal(validateNoticeEffects(schema, sampleDict), 1);
  assert.throws(() => validateNoticeEffects(schema.replace('Same', 'New'), sampleDict), /Unknown notice effect/);
  assert.throws(() => validateNoticeEffects(schema.replace('"A"', '"C"'), sampleDict), /Unknown notice replacement/);
  assert.throws(() => validateNoticeEffects(schema, { ...sampleDict, effects: { Same: '相同', Old: '旧' } }), /Stale/);
  const zh = require('../dict/ion-zh-CN.json');
  const sample = require('./fixtures/desktop-ui-20.12914.0.json');
  const banner = 'NX4f230O/B';
  assert.match(sample.messages[banner].english, /some older servers/);
  assert.match(zh[banner], /自 \{date\} 起，Claude 不再支持部分旧版服务器/);
  assert.match(zh[banner], /\{when, select, within \{在一天内\} other \{很快\}\}/);
  const inputs = { when: 'within', day: 'tomorrow', hours: 5, date: 'January 5, 2027' };
  const showDate = (locale, t, d) => vm.runInNewContext('({' + date.after + '})', {
    v: inputs, m: { locale }, t, d, qz: () => '12:00 PM PT'
  });
  const day = '2027-01-05';
  const formatted = showDate('zh-CN', day);
  assert.equal(formatted.date, '2027年1月5日');
  assert.equal(formatted.time, '12:00 PM PT');
  assert.equal(formatted.hours, 5);
  assert.equal(showDate('zh-CN', '2027-01-06T03:00:00Z').date, '2027年1月5日');
  assert.equal(showDate('en-US', day).date, inputs.date);
  const alternate = { date: 'January 4, 2027' };
  assert.equal(showDate('zh-CN', day, alternate).date, '2027年1月4日');
  assert.equal(showDate('en-US', day, alternate).date, alternate.date);
  const old = Object.keys(labels).find(s => s.startsWith('Server with only'));
  const replacement = Object.keys(labels).find(s => s.startsWith('one with ECDHE'));
  const warning = Object.keys(effects).find(s => s.includes('vs-ssh.visualstudio.com'));
  const ssh = Object.keys(effects).find(s => s.startsWith('Claude will not connect unless'));
  const raw = {
    groups: [{
      heading: 'Stops working as early as January 5, 2027',
      source: "Source: this device's own configuration (Setup)", supportEnds: day,
      items: [
        { path: old, use: replacement, consequence: 'If it is still present after that, ' + warning + '.' },
        { path: 'SSH key exchange curve25519-sha256', consequence: 'Recent, example.org: ' + ssh + '.' },
        { path: 'inferenceGatewayAutoModeServerChecks', use: 'autoModeEnabled', consequence: 'Unknown text.' }
      ]
    }, {
      heading: 'Stopped working January 5, 2027 (12:00 PM PT)', supportEnds: day, items: []
    }, {
      heading: 'Stops working soon after January 4, 2027', supportEnds: day, items: []
    }]
  };
  const clipboard = JSON.stringify(raw);
  const view = locale => vm.runInNewContext('const ' + details.after + '; W', {
    m: { locale }, _: raw, U: true, $: [], G1: (cache, index, value) => value, t0: (component, props) => props, KB: null
  });
  const localeOf = e => vm.runInNewContext('({' + language.after + '}).lang', { e });
  const shown = view('zh-CN');
  const group = shown.groups[0];
  assert.equal(localeOf(shown), 'zh-CN');
  assert.equal(group.heading, '最早于 2027年1月5日 停止支持');
  assert.match(group.source, /本设备/);
  assert.match(group.items[0].path, /服务器/);
  assert.match(group.items[0].use, /HTTPS.*ECDHE/);
  assert.match(group.items[0].consequence, /命令将无法连接.*vs-ssh\.visualstudio\.com.*dev\.azure\.com/);
  assert.match(group.items[1].consequence, /^Recent, example\.org: SSH 服务器/);
  assert.equal(group.items[2].path, raw.groups[0].items[2].path);
  assert.equal(group.items[2].use, 'autoModeEnabled');
  assert.equal(group.items[2].consequence, 'Unknown text.');
  assert.match(shown.groups[1].heading, /已于 .*12:00 PM PT/);
  assert.equal(shown.groups[2].heading, '将在 2027年1月4日 后不久停止支持');
  assert.equal(localeOf(view('ja-JP')), 'en');
  assert.equal(view('ja-JP').groups, raw.groups);
  assert.equal(JSON.stringify(raw), clipboard, 'Copy report data must remain byte-for-byte unchanged');
  console.log('PASS: localized deadline, detail view, host names, report and other locales');
}
