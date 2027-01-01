const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const asar = require('@electron/asar');
const { applyPatch, restorePatch, packAsarSync, getRawHeaderSha256, patchClaudeExe } = require('../core/patcher');
const { hashFile, applyAsarTransaction } = require('../core/asar-transaction');
const { getClaudeInstallation } = require('../core/msix-detector');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-transaction-test-'));
const res = path.join(root, 'resources');
fs.mkdirSync(res);
const targets = ['ion-dist.asar', 'app.asar', '../claude.exe'];
const hashes = () => targets.map(name => hashFile(path.join(res, name)));
function writeVersion(version, mapName = 'DTt') {
  const ion = path.join(root, 'ion-source');
  const app = path.join(root, 'app-source');
  fs.mkdirSync(path.join(ion, 'i18n', 'dynamic'), { recursive: true });
  fs.mkdirSync(path.join(ion, 'assets', 'v1'), { recursive: true });
  fs.mkdirSync(path.join(app, 'resources', 'i18n'), { recursive: true });
  fs.mkdirSync(path.join(app, '.vite', 'build'), { recursive: true });
  fs.mkdirSync(path.join(app, 'native'), { recursive: true });
  fs.writeFileSync(path.join(app, 'native', 'keep.bin'), 'unpacked asset');
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ version }));
  for (const file of [path.join(ion, 'i18n', 'en-US.json'), path.join(ion, 'i18n', 'dynamic', 'en-US.json'), path.join(app, 'resources', 'i18n', 'en-US.json')]) {
    fs.writeFileSync(file, JSON.stringify({ greeting: `Original ${version}`, '0tdTmF40hs': '1M' }));
  }
  fs.writeFileSync(path.join(app, 'resources', 'i18n', 'zh-Hans.json'), '{"greeting": "原生简体", "obsolete": "旧条目"}\n');
  fs.writeFileSync(path.join(app, 'resources', 'i18n', 'zh-Hant.json'), '{"greeting": "原生繁體"}\n');
  fs.writeFileSync(path.join(ion, 'assets', 'v1', 'bundle.js'), 'const languages=["en-US","de-DE","es-419"];');
  fs.writeFileSync(path.join(app, '.vite', 'build', 'index.js'), `var ${mapName}={en:"en-US",de:"de-DE",fr:"fr-FR",id:"id-ID"};new Set(Object.values(${mapName}));`);
  packAsarSync(ion, path.join(res, 'ion-dist.asar'));
  packAsarSync(app, path.join(res, 'app.asar'), { unpack: '**/keep.bin' });
  const records = ['app.asar', 'ion-dist.asar'].map(name => JSON.stringify({ file: 'resources\\' + name, alg: 'SHA256', value: getRawHeaderSha256(path.join(res, name)) })).join(',');
  fs.writeFileSync(path.join(root, 'claude.exe'), Buffer.concat([
    Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'), Buffer.from('\x01\x09010011011', 'binary'), Buffer.from(records)
  ]));
}

try {
  writeVersion('4.29.0');
  const original = hashes();
  const originalInfo = getClaudeInstallation(root);
  const skipped = applyAsarTransaction(originalInfo, {}, () => ({ success: true, nativeSupported: true }));
  assert.equal(skipped.info.resourcesPath, res);
  assert.deepEqual(hashes(), original);
  assert(!fs.existsSync(path.join(res, '.claude_chinese_meta.json')));
  assert(targets.every(name => !fs.existsSync(path.join(res, name + '.orig.bak'))));
  const first = applyPatch({ customPath: root });
  assert.equal(first.success, true, first.error);
  const patched = hashes();
  assert.notDeepEqual(patched, original);
  assert.equal(getClaudeInstallation(root).isPatched, true);
  const status = getClaudeInstallation(root, { inspectOriginals: true });
  assert.equal(status.hasNativeChinese, false);
  assert.deepEqual(status.bundledChinese, { ion: [], shell: ['zh-Hans', 'zh-Hant'] });
  assert.equal(JSON.parse(asar.extractFile(path.join(res, 'ion-dist.asar'), path.join('i18n', 'en-US.json'))).greeting, 'Original 4.29.0');
  assert.equal(JSON.parse(asar.extractFile(path.join(res, 'app.asar'), path.join('resources', 'i18n', 'en-US.json'))).greeting, 'Original 4.29.0');
  assert.deepEqual(asar.extractFile(path.join(res, 'ion-dist.asar'), path.join('i18n', 'en-US.json')), fs.readFileSync(path.join(root, 'ion-source', 'i18n', 'en-US.json')));
  assert.deepEqual(asar.extractFile(path.join(res, 'app.asar'), path.join('resources', 'i18n', 'en-US.json')), fs.readFileSync(path.join(root, 'app-source', 'resources', 'i18n', 'en-US.json')));
  for (const locale of ['zh-Hans', 'zh-Hant']) {
    const entry = path.join('resources', 'i18n', locale + '.json');
    assert.deepEqual(asar.extractFile(path.join(res, 'app.asar'), entry), fs.readFileSync(path.join(root, 'app-source', entry)));
  }
  const localizedShell = JSON.parse(asar.extractFile(path.join(res, 'app.asar'), path.join('resources', 'i18n', 'zh-CN.json')));
  assert.equal(localizedShell.greeting, '原生简体');
  assert(!Object.hasOwn(localizedShell, 'obsolete'));
  assert.equal(asar.statFile(path.join(res, 'app.asar'), path.join('native', 'keep.bin')).unpacked, true);
  assert.equal(applyPatch({ customPath: root }).success, true);
  assert.deepEqual(hashes(), patched, 'Reinstall must be idempotent');
  assert.deepEqual(targets.map(n => hashFile(path.join(res, n + '.orig.bak'))), original);

  // A failure during the second archive replacement must restore the whole set.
  const previousMeta = fs.readFileSync(path.join(res, '.claude_chinese_meta.json'));
  const copy = fs.copyFileSync;
  let injected = false;
  fs.copyFileSync = (source, dest, ...rest) => {
    if (!injected && source.endsWith(path.join('resources','app.asar')) &&
        path.dirname(dest) === res && dest.endsWith('.new')) {
      injected = true;
      const pointer = JSON.parse(fs.readFileSync(path.join(res, '.claude_chinese_transaction.json'), 'utf8'));
      const { snapshots } = JSON.parse(fs.readFileSync(pointer.record, 'utf8'));
      assert(!snapshots.some(item => item.file.endsWith('.orig.bak')), 'Retained originals do not need rollback copies');
      fs.writeFileSync(dest, 'partial staged copy');
      throw new Error('simulated temporary-file copy failure');
    }
    return copy(source, dest, ...rest);
  };
  let failed;
  try { failed = applyPatch({ customPath: root }); } finally { fs.copyFileSync = copy; }
  assert.equal(failed.success, false);
  assert.equal(injected, true);
  assert.match(failed.error, /simulated temporary-file copy failure/);
  assert.deepEqual(hashes(), patched);
  assert.deepEqual(targets.map(n => hashFile(path.join(res, n + '.orig.bak'))), original);
  assert.deepEqual(fs.readFileSync(path.join(res, '.claude_chinese_meta.json')), previousMeta);
  assert.equal(fs.existsSync(path.join(res, '.claude_chinese_transaction.json')), false);

  // An official update left old backups behind; both reinstallation and restore
  // must preserve the NEW official version rather than reverting to 4.29.
  const nativePath = path.join(root, 'ion-source', 'i18n', 'zh-Hans.json');
  fs.writeFileSync(nativePath, '{"greeting":"原版主界面"}');
  writeVersion('4.4211.0');
  const withNative = hashes();
  const previousBackups = targets.map(name => hashFile(path.join(res, name + '.orig.bak')));
  assert.equal(getClaudeInstallation(root).hasNativeChinese, true);
  assert.equal(applyPatch({ customPath: root }).nativeSupported, true);
  assert.equal(restorePatch({ customPath: root }).nativeSupported, true);
  assert.deepEqual(hashes(), withNative);
  assert.deepEqual(targets.map(name => hashFile(path.join(res, name + '.orig.bak'))), previousBackups);
  fs.unlinkSync(nativePath);
  const partial = [
    ['app', 'resources/i18n/zh-CN.json'],
    ['ion', 'i18n/dynamic/zh-CN.json'],
    ['ion', 'i18n/zh-CN.overrides.json'],
    ['ion', 'i18n/frame-shell/zh-CN.json']
  ];
  const partialBytes = Buffer.from('{ "greeting": "原版局部词库" }\n');
  for (const [kind, entry] of partial) {
    const file = path.join(root, kind + '-source', entry);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, partialBytes);
  }
  fs.writeFileSync(path.join(root, 'ion-source/i18n/frame-shell/ja-JP.json'), '{"greeting":"日本語"}');
  writeVersion('4.4212.0', '$map42');
  const upgraded = hashes();
  assert.equal(getClaudeInstallation(root).isPatched, false);
  assert.equal(applyPatch({ customPath: root }).success, true);
  for (const [kind, entry] of partial) {
    const archive = path.join(res, kind === 'ion' ? 'ion-dist.asar' : 'app.asar');
    assert(asar.extractFile(archive, path.normalize(entry)).equals(partialBytes), entry);
  }
  assert.deepEqual(targets.map(n => hashFile(path.join(res, n + '.orig.bak'))), upgraded);
  assert.equal(restorePatch({ customPath: root }).success, true);
  assert.deepEqual(hashes(), upgraded);
  assert.equal(fs.existsSync(path.join(res, '.claude_chinese_meta.json')), false);

  assert.equal(applyPatch({ customPath: root }).success, true);
  writeVersion('4.4213.0');
  const latest = hashes();
  assert.equal(restorePatch({ customPath: root }).success, true);
  assert.deepEqual(hashes(), latest, 'Restore must not downgrade an official update');

  // Terminate after the first archive replacement, bypassing all JS finally blocks.
  const crashScript = [
    'const fs=require("node:fs"),cp=require("node:child_process");',
    'const target=' + JSON.stringify(path.join(res,'ion-dist.asar')) + ';',
    'const originalCopy=cp.execFileSync,originalRename=fs.renameSync;',
    'cp.execFileSync=(file,args,options)=>{const result=originalCopy(file,args,options);if(file==="powershell.exe"&&options?.input&&JSON.parse(options.input).destination===target)process.exit(73);return result;};',
    'fs.renameSync=(from,to)=>{const result=originalRename(from,to);if(to===target)process.exit(73);return result;};',
    'const patcher=require(' + JSON.stringify(require.resolve('../core/patcher')) + ');',
    'const result=patcher.applyPatch({customPath:' + JSON.stringify(root) + '});',
    'process.exit(result.success?0:1);'
  ].join('\n');
  const child = spawnSync(process.execPath, ['-e', crashScript], {
    encoding:'utf8', env:{...process.env,LOCALAPPDATA:path.join(root,'child-local')}
  });
  assert.equal(child.status, 73, 'Child must stop only after replacing the first archive');
  const pointer = path.join(res,'.claude_chinese_transaction.json');
  assert(fs.existsSync(pointer), 'Interrupted commit must leave a recovery pointer');
  const recovery = JSON.parse(fs.readFileSync(pointer,'utf8'));
  const record = JSON.parse(fs.readFileSync(recovery.record,'utf8'));
  assert.equal(record.resources,res);
  assert(record.snapshots.length >= 7);
  assert.equal(applyPatch({customPath:root}).success,false,'Do not start a second transaction over an interrupted one');
  for(const snapshot of record.snapshots) {
    assert(path.resolve(snapshot.backup).startsWith(path.resolve(recovery.work)+path.sep));
    if(snapshot.present) {
      assert.equal(hashFile(snapshot.backup),snapshot.hash);
      fs.copyFileSync(snapshot.backup,snapshot.file); // Test-owned fixture recovery.
    } else if(fs.existsSync(snapshot.file)) fs.unlinkSync(snapshot.file);
  }
  assert.deepEqual(hashes(),latest,'The precommitted journal can recover the original complete set');
  fs.unlinkSync(pointer);
  assert(path.basename(recovery.work).startsWith('claude-cn-transaction-'));
  assert.equal(path.dirname(recovery.work),os.tmpdir());
  fs.rmSync(recovery.work,{recursive:true,force:true});

  // One found PE hash cannot hide another missing PE hash, and failure writes nothing.
  const exe = path.join(root, 'claude.exe');
  const before = fs.readFileSync(exe);
  const invalid = patchClaudeExe(exe, { 'app.asar': 'a'.repeat(64), 'missing.asar': 'b'.repeat(64) });
  assert.equal(invalid.success, false);
  assert.deepEqual(fs.readFileSync(exe), before);

  // Invalid explicit paths must never fall through to the real installation.
  const missing = path.join(root, 'does-not-exist');
  assert.equal(getClaudeInstallation(missing).resourcesPath, null);
  assert.equal(applyPatch({ customPath: missing }).success, false);

  if (process.platform === 'linux') {
    const portable = path.join(root, 'Claude Desktop');
    const resources = path.join(portable, 'resources');
    const executable = path.join(portable, 'claude-desktop');
    const archives = ['app.asar', 'ion-dist.asar'];
    fs.mkdirSync(resources, { recursive: true });
    for (const name of archives) fs.copyFileSync(path.join(res, name), path.join(resources, name));
    fs.cpSync(path.join(res, 'app.asar.unpacked'), path.join(resources, 'app.asar.unpacked'), { recursive: true });
    const archiveHashes = () => archives.map(name => hashFile(path.join(resources, name)));
    const originalArchives = archiveHashes();
    assert.equal(applyPatch({ customPath: resources }).success, false);
    assert.deepEqual(archiveHashes(), originalArchives);

    fs.copyFileSync(process.execPath, executable);
    const originalExecutable = hashFile(executable);
    for (const [script, patched] of [['install.sh', true], ['uninstall.sh', false]]) {
      const command = spawnSync('bash', [path.join(__dirname, '..', script), '--path', path.relative(root, resources)], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}` }
      });
      assert.equal(command.status, 0, `${command.stdout}\n${command.stderr}`);
      assert.equal(getClaudeInstallation(resources).isPatched, patched);
      assert.equal(hashFile(executable), originalExecutable);
      assert.equal(fs.existsSync(`${executable}.orig.bak`), false);
      assert.equal(fs.existsSync(path.join(resources, '.claude_chinese_transaction.json')), false);
      if (patched) assert.notDeepEqual(archiveHashes(), originalArchives);
    }
    assert.deepEqual(archiveHashes(), originalArchives);
    for (const name of archives) assert.equal(fs.existsSync(path.join(resources, `${name}.orig.bak`)), false);
  }
  // Exercise the inline catalog layout: no i18n/en-US.json, separate frame-shell catalog & HTML metadata.
  const modernRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-modern-layout-'));
  try {
    const modernRes = path.join(modernRoot, 'resources');
    const modernIon = path.join(modernRoot, 'ion-src');
    const modernApp = path.join(modernRoot, 'app-src');
    fs.mkdirSync(modernRes, { recursive: true });
    fs.mkdirSync(path.join(modernIon, 'i18n', 'dynamic'), { recursive: true });
    fs.mkdirSync(path.join(modernIon, 'i18n', 'frame-shell'), { recursive: true });
    fs.mkdirSync(path.join(modernIon, 'assets', 'v1'), { recursive: true });
    fs.mkdirSync(path.join(modernApp, 'resources', 'i18n'), { recursive: true });
    fs.mkdirSync(path.join(modernApp, '.vite', 'build'), { recursive: true });
    fs.writeFileSync(path.join(modernApp, 'package.json'), JSON.stringify({ version: '20.12914.0' }));
    fs.writeFileSync(path.join(modernIon, 'i18n', 'ja-JP.json'), JSON.stringify({ '0tdTmF40hs': '1M', '09snYUm2u1': 'Auto' }));
    fs.writeFileSync(path.join(modernIon, 'i18n', 'dynamic', 'en-US.json'), JSON.stringify({ XPiJIxyAVt: 'Recommended' }));
    fs.writeFileSync(path.join(modernIon, 'i18n', 'frame-shell', 'ja-JP.json'), JSON.stringify({ '0tdTmF40hs': '1M' }));
    fs.writeFileSync(path.join(modernIon, 'frame-shell.html'), '<meta name="frame-shell-i18n" data-shipped="en-US,ja-JP" data-catalogs="ja-JP:12345678">');
    fs.writeFileSync(path.join(modernIon, 'assets', 'v1', 'bundle.js'), 'const languages=["en-US","ja-JP"];');
    fs.writeFileSync(path.join(modernApp, 'resources', 'i18n', 'en-US.json'), JSON.stringify({ fAfGa5kWf6: 'New Code Window' }));
    fs.writeFileSync(path.join(modernApp, '.vite', 'build', 'index.js'), 'var DTt={en:"en-US",de:"de-DE",fr:"fr-FR",id:"id-ID"};new Set(Object.values(DTt));');
    packAsarSync(modernIon, path.join(modernRes, 'ion-dist.asar'));
    packAsarSync(modernApp, path.join(modernRes, 'app.asar'));
    const modernRecords = ['app.asar', 'ion-dist.asar'].map(name =>
      JSON.stringify({ file: 'resources\\' + name, alg: 'SHA256', value: getRawHeaderSha256(path.join(modernRes, name)) })).join(',');
    fs.writeFileSync(path.join(modernRoot, 'claude.exe'), Buffer.concat([
      Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'), Buffer.from('\x01\x09010011011', 'binary'), Buffer.from(modernRecords)
    ]));
    assert.equal(applyPatch({ customPath: modernRoot }).success, true);
    const patchedIonFiles = asar.listPackage(path.join(modernRes, 'ion-dist.asar')).map(f => f.replace(/\\/g, '/'));
    assert(!patchedIonFiles.includes('/i18n/en-US.json'), 'Must not fabricate i18n/en-US.json for an inline catalog');
    assert(patchedIonFiles.includes('/i18n/zh-CN.json'));
    assert(patchedIonFiles.includes('/i18n/frame-shell/zh-CN.json'));
    const patchedFrameHtml = asar.extractFile(path.join(modernRes, 'ion-dist.asar'), 'frame-shell.html').toString('utf8');
    assert.match(patchedFrameHtml, /data-shipped="en-US,ja-JP,zh-CN"/);
    assert.match(patchedFrameHtml, /data-catalogs="ja-JP:12345678,zh-CN:[a-f0-9]{8}"/);
    const modernIonZh = JSON.parse(asar.extractFile(path.join(modernRes, 'ion-dist.asar'), path.join('i18n', 'zh-CN.json')));
    assert.equal(modernIonZh['09snYUm2u1'], '自动');
    assert.equal(modernIonZh.AIvzlmeIFj, '用 Claude 编辑', 'Unregistered no-en-US builds must retain !inJaJP translations');
    assert.equal(restorePatch({ customPath: modernRoot }).success, true);
    const restoredFrameHtml = asar.extractFile(path.join(modernRes, 'ion-dist.asar'), 'frame-shell.html').toString('utf8');
    assert(!restoredFrameHtml.includes('zh-CN'));
  } finally {
    fs.rmSync(modernRoot, { recursive: true, force: true });
  }

  console.log('PASS: complete ASAR transaction, rollback, upgrade, restore, fallback and unpacked assets');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
