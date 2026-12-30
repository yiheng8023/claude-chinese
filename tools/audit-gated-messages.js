/** 验证主进程门控词库（secret:*）完整性、ICU 结构与术语一致性。 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const asar = require('@electron/asar');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { validateSyntax, validatePair, extractVariables } = require('./icu-validator');

const DICT_PATH = path.join(__dirname, '..', 'dict', 'gated-zh-CN.json');
const HTML_TAGS = ['b', 'i', 'code', 'link', 'a', 'span', 'strong', 'em', 'bold', 'glued', 'unit'];
const PROTECTED_TERMS = ['MCP', 'OAuth', 'BLE', 'QEMU', 'KVM'];
const EXACT_TERMS = {
  'Accept edits': '接受编辑',
  'Manual': '手动',
  'Plan': '计划',
  'Save': '保存',
  'Cancel': '取消',
  'Delete': '删除',
  'Confirm': '确认',
  'Retry': '重试',
  'Copy': '复制',
  'Close': '关闭',
  'Fork': '分叉',
  'Forking…': '正在分叉…',
  'Fork from here': '从此处分叉',
};
const BRAND_OR_TOKEN_ONLY = new Set([
  'claude', 'claude code', 'claude desktop', 'claude duet', 'claude design',
  'claude in chrome', 'code', 'cowork', 'anthropic', 'mcp', 'oauth', 'ssh', 'wsl',
  'api', 'cli', 'json', 'usb', 'pdf', 'csv', 'html', 'markdown', 'github',
  'gitlab', 'jira', 'linear', 'notion', 'slack', 'figma', 'canva',
]);

async function extractGatedMessagesFromArchive(archivePath) {
  asar.uncacheAll();
  const buildFiles = asar.listPackage(archivePath).filter(f => f.includes('.vite') && f.endsWith('.js'));
  for (const file of buildFiles) {
    const entry = file.replace(/^[/\\]+/, '');
    const source = asar.extractFile(archivePath, entry).toString('utf8');
    if (!source.includes('exports.gatedMessagesFor=')) continue;
    const mod = { exports: {} };
    const fakeRequire = () => ({});
    const ctx = vm.createContext({
      exports: mod.exports,
      module: mod,
      require: fakeRequire,
      arguments: [mod.exports, fakeRequire, mod, entry, path.dirname(entry)],
      console, Promise, Object, Set, Map, Array, JSON,
    });
    vm.runInContext(source, ctx, { filename: entry });
    const allTrue = await mod.exports.gatedMessagesFor(
      { appLocale: 'en-US' },
      { publishes: true, hostWords: true, opensPages: true, memoryRows: true, servesDuet: true, keptHere: true }
    );
    const allFalse = await mod.exports.gatedMessagesFor(
      { appLocale: 'en-US' },
      { publishes: false, hostWords: false, opensPages: false, memoryRows: false, servesDuet: false, keptHere: true }
    );
    return { entry, messages: { ...allFalse.messages, ...allTrue.messages } };
  }
  return null;
}

function isRetainedToken(text) {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (BRAND_OR_TOKEN_ONLY.has(trimmed.toLowerCase())) return true;
  const stripped = trimmed
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/<\/?[A-Za-z][\w-]*\s*\/?>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .trim();
  if (!/[A-Za-z]/.test(stripped)) return true;
  if (/^\d+(?:\.\d+)?[kKmMgGtTbB%]?$/.test(stripped)) return true;
  if (/^(?:Ctrl|Cmd|Command|Alt|Option|Opt|Shift|Meta)(?:\+[A-Za-z0-9;,.\-/`[\]\\'=]+)+$/i.test(stripped)) return true;
  if (BRAND_OR_TOKEN_ONLY.has(stripped.toLowerCase())) return true;
  const words = stripped.match(/[A-Za-z][A-Za-z0-9'.-]*/g) || [];
  if (words.length > 0 && words.every(w => BRAND_OR_TOKEN_ONLY.has(w.toLowerCase()))) return true;
  return false;
}

function validateGatedPair(id, en, zh) {
  const errors = [];
  if (typeof zh !== 'string' || !zh.trim()) return ['译文为空或非字符串'];
  if (zh.includes('\uFFFD')) errors.push('包含替换字符 U+FFFD');
  const pair = validatePair(id, en, zh);
  if (!pair.valid) errors.push(`ICU 配对异常: ${pair.errors.join('; ')}`);
  const enVars = extractVariables(en).sort();
  const zhVars = extractVariables(zh).sort();
  if (enVars.join(',') !== zhVars.join(',')) errors.push(`ICU 变量不一致: EN=[${enVars.join(',')}] ZH=[${zhVars.join(',')}]`);
  for (const tag of HTML_TAGS) {
    const openEn = (en.match(new RegExp(`<${tag}[^>]*>`, 'g')) || []).length;
    const closeEn = (en.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    const openZh = (zh.match(new RegExp(`<${tag}[^>]*>`, 'g')) || []).length;
    const closeZh = (zh.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (openEn !== openZh || closeEn !== closeZh) errors.push(`HTML 标签 <${tag}> 不对称`);
  }
  for (const term of PROTECTED_TERMS) {
    if (en.includes(term) && !zh.includes(term)) errors.push(`丢失受保护术语 ${term}`);
  }
  if (/\beffort\b/i.test(en) && (zh.includes('工作量') || zh.includes('努力程度') || zh.includes('努力级别'))) {
    errors.push('effort 禁止译为工作量/努力程度/努力级别');
  }
  if (Object.hasOwn(EXACT_TERMS, en) && zh !== EXACT_TERMS[en]) {
    errors.push(`固定术语不匹配: 期望 "${EXACT_TERMS[en]}"`);
  }
  if (/\bfork/i.test(en) && zh.includes('分支')) errors.push('fork 禁止包含“分支”');
  if (/\bdiffs?\b/i.test(en) && (zh.includes('变更') || (zh.includes('更改') && !/\bchanges?\b/i.test(en)))) {
    errors.push('diff 禁止使用“变更”');
  }
  if ((en === 'Diff' || en === 'diff') && !zh.includes('差异')) errors.push('Diff 必须包含“差异”');
  if (zh === en && !isRetainedToken(en)) errors.push('疑似未翻译英文原文');
  return errors;
}

async function auditGatedMessages(info = getClaudeInstallation()) {
  if (!fs.existsSync(DICT_PATH)) throw new Error('缺少 dict/gated-zh-CN.json');
  const dict = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
  if (!dict || typeof dict !== 'object' || Array.isArray(dict)) throw new Error('dict/gated-zh-CN.json 格式无效');
  const dictKeys = Object.keys(dict);
  for (const [id, text] of Object.entries(dict)) {
    if (typeof text !== 'string' || !text.trim()) throw new Error(`gated-zh-CN 词条为空: ${id}`);
    if (text.includes('\uFFFD')) throw new Error(`gated-zh-CN 含替换字符: ${id}`);
    const syn = validateSyntax(text);
    if (!syn.valid) throw new Error(`gated-zh-CN ICU 语法错误 (${id}): ${syn.errors.join('; ')}`);
  }

  const appArchive = info.resourcesPath && path.join(info.resourcesPath, 'app.asar');
  if (!appArchive || !fs.existsSync(appArchive)) {
    return { scope: 'dict-only', entries: dictKeys.length, installedChecked: false };
  }
  const source = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath)).find(x => x.name === 'app.asar').source;
  const extracted = await extractGatedMessagesFromArchive(source);
  if (!extracted) {
    return { scope: 'no-gated-module', entries: dictKeys.length, installedChecked: true };
  }

  const missing = [];
  const invalid = [];
  for (const [id, en] of Object.entries(extracted.messages)) {
    if (!Object.hasOwn(dict, id)) {
      missing.push(id);
      continue;
    }
    const errs = validateGatedPair(id, en, dict[id]);
    if (errs.length) invalid.push({ id, en: en.slice(0, 80), zh: dict[id].slice(0, 80), errors: errs });
  }
  if (missing.length) {
    throw new Error(`gated-zh-CN 缺少 ${missing.length} 条门控词条: ${missing.slice(0, 10).join(', ')}`);
  }
  if (invalid.length) {
    const sample = invalid.slice(0, 10).map(x => `[${x.id}] ${x.errors.join('; ')}`).join(' | ');
    throw new Error(`gated-zh-CN 有 ${invalid.length} 条校验失败: ${sample}`);
  }

  let bundledChecked = false;
  if (info.isPatched && !info.needsUpdate) {
    asar.uncacheAll();
    const raw = asar.extractFile(appArchive, path.join('.vite', 'build', 'gated-zh-CN.js')).toString('utf8');
    const mod = { exports: {} };
    vm.runInNewContext(raw, { exports: mod.exports, module: mod });
    const bundledKeys = Object.keys(mod.exports.default || {});
    const missingBundled = Object.keys(extracted.messages).filter(id => !Object.hasOwn(mod.exports.default || {}, id));
    if (missingBundled.length) {
      throw new Error(`已安装 app.asar 的 gated-zh-CN.js 缺少 ${missingBundled.length} 条词条`);
    }
    bundledChecked = bundledKeys.length > 0;
  }

  return {
    scope: 'installed-client-gated-messages',
    sourceModule: extracted.entry,
    requiredEntries: Object.keys(extracted.messages).length,
    dictEntries: dictKeys.length,
    installedChecked: true,
    bundledChecked,
  };
}

if (require.main === module) {
  auditGatedMessages()
    .then(report => console.log(JSON.stringify(report, null, 2)))
    .catch(error => {
      console.error(`门控词库检查失败: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { auditGatedMessages, extractGatedMessagesFromArchive, validateGatedPair };
