/** Bind the reviewed help-body snapshot to the original installed schema. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
const acorn = require('acorn');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { retiredTranslations } = require('../core/catalogs');
const fixtures = [
  require('../test/fixtures/inference-help-6.28899.json'),
  require('../test/fixtures/inference-help-20.10192.1.json')
].flatMap(fixture => [fixture, ...(fixture.variants || []).map(variant => ({ ...fixture, ...variant }))]);
const translations = require('../dict/long-docs-zh-CN.json');
const hashText = text => crypto.createHash('sha256').update(text).digest('hex');
const byHash = new Map(Object.keys(translations).map(text => [hashText(text), text]));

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

/** 从配置模式源码中提取全部静态与可静态求值的动态长文档调用。 */
function extractHelpDocuments(source) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const textHelpers = new Set();
  walkAst(ast, n => {
    if (n.type === 'FunctionDeclaration' && n.params.length === 2 && n.body?.body?.length === 1) {
      const ret = n.body.body[0];
      if (ret.type === 'ReturnStatement' && ret.argument?.type === 'ObjectExpression' &&
          ret.argument.properties.length === 2 &&
          ret.argument.properties[0].key?.name === 'text' &&
          ret.argument.properties[1].type === 'SpreadElement') {
        textHelpers.add(n.id.name);
      }
    }
  });
  const longCounts = new Map();
  walkAst(ast, n => {
    if (n.type === 'Property' && !n.computed && n.key?.name === 'long' && n.value?.type === 'CallExpression' && n.value.callee?.type === 'Identifier') {
      const name = n.value.callee.name;
      if (textHelpers.has(name)) longCounts.set(name, (longCounts.get(name) || 0) + 1);
    }
  });
  const helperName = [...longCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!helperName) return { helperName: null, hashes: [], references: 0 };

  const constEnv = {};
  walkAst(ast, n => {
    if (n.type === 'VariableDeclarator' && n.id?.type === 'Identifier' && n.init) {
      const name = n.id.name;
      if (n.init.type === 'Literal' && typeof n.init.value === 'string') {
        constEnv[name] = n.init.value;
      } else if (n.init.type === 'TemplateLiteral' && n.init.expressions.length === 0) {
        constEnv[name] = n.init.quasis[0].value.cooked;
      } else if (n.init.type === 'NewExpression' && n.init.callee?.name === 'Set' && n.init.arguments[0]?.type === 'ArrayExpression') {
        const arr = n.init.arguments[0].elements.map(staticText);
        if (arr.every(x => x !== null)) constEnv[name] = new Set(arr);
      } else if (n.init.type === 'ArrayExpression') {
        const arr = n.init.elements.map(staticText);
        if (arr.length && arr.every(x => x !== null)) constEnv[name] = arr;
      } else if (n.init.type === 'ObjectExpression') {
        const valProp = n.init.properties.find(p => p.type === 'Property' && !p.computed && p.key?.name === 'value');
        const val = valProp && staticText(valProp.value);
        if (val !== null) constEnv[name] = { value: val };
      }
    }
  });

  // 收集 1 参数包装函数（如 Iy("inferenceIdpOidc")）及对象选项包装函数（如 eF({..., help: "..."})）的实参。
  const oneArgWrappers = new Map();
  const helpPropWrappers = new Map();
  walkAst(ast, n => {
    if (n.type === 'FunctionDeclaration' && n.id?.name) {
      const fnName = n.id.name;
      if (n.params.length === 1 && n.params[0].type === 'Identifier') {
        let callsHelper = false;
        walkAst(n.body, inner => {
          if (inner.type === 'CallExpression' && inner.callee?.type === 'Identifier' && inner.callee.name === helperName) {
            callsHelper = true;
          }
        });
        if (callsHelper) oneArgWrappers.set(fnName, { param: n.params[0].name, args: [] });
      }
      if (n.params.length === 1 && n.params[0].type === 'ObjectPattern') {
        const helpProp = n.params[0].properties.find(p => p.type === 'Property' && !p.computed && p.key?.name === 'help');
        if (helpProp?.value?.type === 'Identifier') {
          let callsHelper = false;
          walkAst(n.body, inner => {
            if (inner.type === 'CallExpression' && inner.callee?.type === 'Identifier' && inner.callee.name === helperName &&
                inner.arguments[0]?.type === 'Identifier' && inner.arguments[0].name === helpProp.value.name) {
              callsHelper = true;
            }
          });
          if (callsHelper) helpPropWrappers.set(fnName, { param: helpProp.value.name, args: [] });
        }
      }
    }
  });

  walkAst(ast, n => {
    if (n.type === 'CallExpression' && n.callee?.type === 'Identifier') {
      const fnName = n.callee.name;
      if (oneArgWrappers.has(fnName) && n.arguments.length === 1) {
        const val = staticText(n.arguments[0]);
        if (val !== null) oneArgWrappers.get(fnName).args.push(val);
      }
      if (helpPropWrappers.has(fnName) && n.arguments.length === 1 && n.arguments[0].type === 'ObjectExpression') {
        const prop = n.arguments[0].properties.find(p => p.type === 'Property' && !p.computed && p.key?.name === 'help');
        const val = prop && staticText(prop.value);
        if (val !== null) helpPropWrappers.get(fnName).args.push(val);
      }
    }
  });

  const texts = [];
  const unresolved = [];
  const handledNodes = new Set();

  for (const [, info] of oneArgWrappers.entries()) {
    if (!info.args.length) continue;
    walkAst(ast, n => {
      if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === helperName) {
        const a0 = n.arguments[0];
        if (a0?.type === 'TemplateLiteral' && source.slice(a0.start, a0.end).includes(`\${${info.param}}`)) {
          const tplCode = source.slice(a0.start, a0.end);
          for (const arg of info.args) {
            texts.push(vm.runInNewContext(`(${info.param} => ${tplCode})`, { ...constEnv })(arg));
          }
          handledNodes.add(n);
        }
      }
    });
  }
  for (const [, info] of helpPropWrappers.entries()) {
    if (!info.args.length) continue;
    walkAst(ast, n => {
      if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === helperName &&
          n.arguments[0]?.type === 'Identifier' && n.arguments[0].name === info.param) {
        for (const arg of info.args) texts.push(arg);
        handledNodes.add(n);
      }
    });
  }

  walkAst(ast, n => {
    if (handledNodes.has(n)) return;
    if (n.type !== 'CallExpression' || n.callee?.type !== 'Identifier' || n.callee.name !== helperName) return;
    const a0 = n.arguments[0];
    const lit = staticText(a0);
    if (lit !== null) {
      texts.push(lit);
      return;
    }
    if (a0?.type === 'Identifier' && Object.hasOwn(constEnv, a0.name) && typeof constEnv[a0.name] === 'string') {
      texts.push(constEnv[a0.name]);
      return;
    }
    if (a0?.type === 'TemplateLiteral') {
      try {
        const val = vm.runInNewContext(source.slice(a0.start, a0.end), { ...constEnv });
        if (typeof val === 'string') {
          texts.push(val);
          return;
        }
      } catch (err) {
        unresolved.push(`${source.slice(n.start, n.end).slice(0, 120)} (${err.message})`);
        return;
      }
    }
    unresolved.push(source.slice(n.start, n.end).slice(0, 120));
  });

  if (unresolved.length) {
    throw Error(`存在 ${unresolved.length} 处无法静态求值的折叠说明调用: ${unresolved.slice(0, 5).join(' | ')}`);
  }
  return {
    helperName,
    references: texts.length,
    hashes: [...new Set(texts.map(hashText))].sort(),
  };
}

function resolveFixtureDocuments(fixture) {
  return fixture.documentHashes.map(hash => {
    if (!byHash.has(hash)) throw Error(`折叠正文缺少完整译文（SHA-256 ${hash}）。`);
    return byHash.get(hash);
  });
}

function auditInferenceHelp(info = getClaudeInstallation()) {
  const documents = [...new Set(fixtures.flatMap(resolveFixtureDocuments))];
  const missing = documents.filter(text => !Object.hasOwn(translations, text));
  if (missing.length) throw Error(`当前折叠正文快照有 ${missing.length} 篇缺少完整译文。`);
  const archive = info.resourcesPath && path.join(info.resourcesPath, 'ion-dist.asar');
  if (!archive || !fs.existsSync(archive)) return { scope: 'fixture-only', bodies: documents.length, installedSchemaChecked: false };
  const source = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath)).find(item => item.name === 'ion-dist.asar').source;
  asar.uncacheAll();
  for (const fixture of fixtures) {
    const matches = fixture.sourceFiles.every(record => {
      try {
        const bytes = asar.extractFile(source, record.file.split('/').join(path.sep));
        return crypto.createHash('sha256').update(bytes).digest('hex') === record.sha256;
      } catch { return false; }
    });
    if (matches) {
      let dynamicChecked = 0;
      const fixHashes = new Set(fixture.documentHashes);
      for (const record of fixture.sourceFiles) {
        const code = asar.extractFile(source, record.file.split('/').join(path.sep)).toString('utf8');
        const scanned = extractHelpDocuments(code);
        dynamicChecked += scanned.hashes.length;
        const uncovered = scanned.hashes.filter(h => !fixHashes.has(h));
        if (uncovered.length) {
          throw Error(`折叠说明快照遗漏了 ${uncovered.length} 篇源码正文（含动态调用）: ${uncovered.slice(0, 5).join(', ')}`);
        }
      }
      const policy = retiredTranslations('ion', crypto.createHash('sha256').update(asar.getRawHeader(source).headerString).digest('hex'));
      if (policy.activeHelpHashes) {
        const activeSet = new Set(policy.activeHelpHashes);
        const stripped = fixture.documentHashes.filter(h => !activeSet.has(h));
        if (stripped.length) {
          throw Error(`activeHelpHashes 遗漏了 ${stripped.length} 篇已审核折叠正文，安装时会误删译文。`);
        }
      }
      return {
        scope: 'installed-client-original-schema',
        bodies: resolveFixtureDocuments(fixture).length,
        dynamicChecked,
        installedSchemaChecked: true,
        clientVersion: info.version,
        reviewedVersion: fixture.clientVersion,
      };
    }
  }
  throw Error('当前客户端的折叠说明源码与已审核快照不一致，请重新提取并审核正文。');
}

if (require.main === module) {
  try { console.log(JSON.stringify(auditInferenceHelp(), null, 2)); }
  catch (error) { console.error(`折叠说明检查失败: ${error.message}`); process.exitCode = 1; }
}
module.exports = { auditInferenceHelp, resolveFixtureDocuments, extractHelpDocuments };
