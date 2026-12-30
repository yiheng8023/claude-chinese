/** 全量检查已安装 ion-dist.asar 的主词库、frame-shell、inline-only 与 dynamic 词库覆盖率。 */
const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const acorn = require('acorn');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { retiredTranslations, inlineIonTranslations, matchIonTranslations } = require('../core/catalogs');
const { collectMessages, hash } = require('./ui-coverage');

function staticText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}

function walkAst(ast, visit) {
  const stack = [ast];
  while (stack.length) {
    const node = stack.pop();
    visit(node);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child.type === 'string') stack.push(child);
      } else if (value && typeof value.type === 'string') {
        stack.push(value);
      }
    }
  }
}

function collectExtendedIds(source, knownIds) {
  const found = new Set();
  try {
    for (const id of Object.keys(collectMessages(source, {}, knownIds))) found.add(id);
  } catch {
    // 部分包含非键控描述符的模块继续走 AST 兜底提取。
  }
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
  walkAst(ast, node => {
    if (node.type === 'CallExpression') {
      const args = node.arguments;
      if (args.length >= 3 && staticText(args[0]) === null) {
        const eng = staticText(args[1]);
        const id = staticText(args[2]);
        if (eng !== null && id !== null && knownIds.has(id)) found.add(id);
      }
      if (args.length >= 3 && args.length % 3 === 0 && args.some((a, i) => i % 3 === 2 && knownIds.has(staticText(a)))) {
        for (let i = 2; i < args.length; i += 3) {
          const id = staticText(args[i]);
          const eng = staticText(args[i - 1]);
          if (id !== null && eng !== null && knownIds.has(id)) found.add(id);
        }
      }
      if (args.length >= 2) {
        const eng = staticText(args[0]);
        const id = staticText(args[1]);
        if (eng !== null && id !== null && knownIds.has(id)) found.add(id);
      }
    }
    if (node.type === 'VariableDeclaration') {
      for (let i = 1; i < node.declarations.length; i++) {
        const id = staticText(node.declarations[i].init);
        const eng = staticText(node.declarations[i - 1].init);
        if (id && eng !== null && knownIds.has(id) && !knownIds.has(eng)) found.add(id);
      }
    }
    if (node.type === 'SequenceExpression') {
      for (let i = 1; i < node.expressions.length; i++) {
        const right = node.expressions[i];
        const prev = node.expressions[i - 1];
        if (right.type === 'AssignmentExpression' && prev.type === 'AssignmentExpression') {
          const id = staticText(right.right);
          const eng = staticText(prev.right);
          if (id && eng !== null && knownIds.has(id) && !knownIds.has(eng)) found.add(id);
        }
      }
    }
  });
  return found;
}

function auditFullCatalog(info = getClaudeInstallation()) {
  const archive = info.resourcesPath && path.join(info.resourcesPath, 'ion-dist.asar');
  if (!archive || !fs.existsSync(archive)) {
    return { scope: 'no-client-installed', skipped: true };
  }
  const source = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath)).find(x => x.name === 'ion-dist.asar').source;
  asar.uncacheAll();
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

  const extractedInlineIds = new Set();
  for (const file of files) {
    if (!/^assets\/v1\/[^/]+\.js$/.test(file)) continue;
    const text = asar.extractFile(source, path.normalize(file)).toString('utf8');
    if (!text.includes('defaultMessage') && !/"[A-Za-z0-9+/]{10}"/.test(text)) continue;
    for (const id of collectExtendedIds(text, knownIds)) {
      if (!knownIds.has(id)) extractedInlineIds.add(id);
    }
  }

  const missingMain = mainIds.filter(id => !Object.hasOwn(ionZh, id));
  const missingFrame = frameIds.filter(id => !Object.hasOwn(ionZh, id));
  const missingInline = [...extractedInlineIds].filter(id => !Object.hasOwn(ionZh, id));
  const missingDyn = dynIds.filter(id => !Object.hasOwn(dynZh, id));

  const policy = retiredTranslations('ion', hash(asar.getRawHeader(source).headerString));
  const expectedMerged = fileSet.has('i18n/en-US.json')
    ? null
    : inlineIonTranslations(mainIds, ionZh, policy);
  const droppedInline = expectedMerged
    ? [...extractedInlineIds].filter(id => !Object.hasOwn(expectedMerged, id))
    : [];

  if (missingMain.length || missingFrame.length || missingInline.length || missingDyn.length || droppedInline.length) {
    throw new Error(
      `全量词库覆盖率未达 100%: main缺失=${missingMain.length}, frameShell缺失=${missingFrame.length}, ` +
      `inlineOnly缺失=${missingInline.length}, inlineOnly被剔除=${droppedInline.length}, dynamic缺失=${missingDyn.length}` +
      (missingMain.length ? ` | 示例main: ${missingMain.slice(0, 5).join(',')}` : '') +
      (missingFrame.length ? ` | 示例frame: ${missingFrame.slice(0, 5).join(',')}` : '') +
      (missingInline.length ? ` | 示例inline: ${missingInline.slice(0, 5).join(',')}` : '') +
      (droppedInline.length ? ` | 示例dropped: ${droppedInline.slice(0, 5).join(',')}` : '')
    );
  }

  let installedChecked = false;
  if (info.isPatched && !info.needsUpdate) {
    const installedIon = JSON.parse(asar.extractFile(archive, path.normalize('i18n/zh-CN.json')).toString('utf8'));
    const missInstalledMain = [...mainIds, ...extractedInlineIds].filter(id => !Object.hasOwn(installedIon, id));
    if (missInstalledMain.length) {
      throw new Error(`已安装 i18n/zh-CN.json 缺少 ${missInstalledMain.length} 条词条: ${missInstalledMain.slice(0, 5).join(',')}`);
    }
    if (frameRef) {
      const installedFrame = JSON.parse(asar.extractFile(archive, path.normalize('i18n/frame-shell/zh-CN.json')).toString('utf8'));
      const frameLookup = matchIonTranslations({}, ionZh, policy.variantIds);
      const missInstalledFrame = frameIds.filter(id => Object.hasOwn(frameLookup, id) && !Object.hasOwn(installedFrame, id));
      if (missInstalledFrame.length) {
        throw new Error(`已安装 i18n/frame-shell/zh-CN.json 缺少 ${missInstalledFrame.length} 条词条: ${missInstalledFrame.slice(0, 5).join(',')}`);
      }
    }
    installedChecked = true;
  }

  return {
    scope: 'installed-client-full-catalog',
    clientVersion: info.version,
    mainIds: mainIds.length,
    frameShellIds: frameIds.length,
    inlineOnlyIds: extractedInlineIds.size,
    dynamicIds: dynIds.length,
    missingTotal: 0,
    installedChecked,
  };
}

if (require.main === module) {
  try { console.log(JSON.stringify(auditFullCatalog(), null, 2)); }
  catch (error) { console.error(`全量词库检查失败: ${error.message}`); process.exitCode = 1; }
}

module.exports = { auditFullCatalog, collectExtendedIds };
