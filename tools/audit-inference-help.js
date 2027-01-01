/** Bind the reviewed help-body snapshot to the original installed schema. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');
const acorn = require('acorn');
const { getClaudeInstallation } = require('../core/msix-detector');
const { baselineArtifacts, readMeta } = require('../core/asar-transaction');
const { catalogPolicy } = require('../core/catalogs');
const fixture = require('../test/fixtures/inference-help-20.12914.0.json');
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

// A split schema can import its text helper and deadline values from other
// reviewed chunks. Resolve only named imports from the fingerprinted files.
function literalFields(node) {
  const fields = Object.create(null);
  for (const p of node.properties) {
    if (p.type !== 'Property' || p.computed) continue;
    const key = p.key.name ?? staticText(p.key);
    const value = p.value.type === 'ObjectExpression' ? literalFields(p.value) : staticText(p.value);
    if (key && value !== null) fields[key] = value;
  }
  return fields;
}

function isTextHelper(n) {
  if (n.type !== 'FunctionDeclaration' || n.params.length !== 2 || n.body.body.length !== 1) return false;
  const ret = n.body.body[0];
  if (ret.type !== 'ReturnStatement' || ret.argument?.type !== 'ObjectExpression') return false;
  const p = ret.argument.properties;
  return p.length === 2 && p[0].key?.name === 'text' && p[0].value.name === n.params[0].name &&
    p[1].type === 'SpreadElement' && p[1].argument.name === n.params[1].name;
}

function exportedBindings(ast, dateFormatterExport) {
  const local = new Map(), bindings = new Map();
  for (const n of ast.body) {
    if (isTextHelper(n)) local.set(n.id.name, 'helper');
    if (n.type !== 'VariableDeclaration') continue;
    for (const decl of n.declarations) {
      if (decl.init?.type !== 'ObjectExpression') continue;
      const fields = literalFields(decl.init);
      if (fields.supportEnds) local.set(decl.id.name, fields);
    }
  }
  for (const n of ast.body) {
    if (n.type !== 'ExportNamedDeclaration') continue;
    for (const { local: id, exported } of n.specifiers) {
      if (exported.name === dateFormatterExport && dateFormatterExport) {
        bindings.set(exported.name, 'formatDate');
      } else if (local.has(id.name)) bindings.set(exported.name, local.get(id.name));
    }
  }
  return bindings;
}

// Only the expressions used by reviewed help templates are supported.
// Do not execute application code while reading its translated strings.
function renderHelp(node, env) {
  const value = staticText(node);
  if (value !== null) return value;
  if (node.type === 'Identifier' && Object.hasOwn(env, node.name)) return env[node.name];
  if (node.type === 'MemberExpression' && !node.computed) {
    const obj = renderHelp(node.object, env);
    if (obj && Object.hasOwn(obj, node.property.name)) return obj[node.property.name];
  }
  if (node.type === 'TemplateLiteral') {
    return node.expressions.reduce((text, expr, i) =>
      text + renderHelp(expr, env) + node.quasis[i + 1].value.cooked, node.quasis[0].value.cooked);
  }
  if (node.type === 'ArrayExpression' && node.elements.length === 1 && node.elements[0].type === 'SpreadElement') {
    return [...renderHelp(node.elements[0].argument, env)];
  }
  if (node.type === 'CallExpression' && node.arguments.length === 1) {
    const fn = node.callee, arg = node.arguments[0];
    if (fn.type === 'Identifier' && env[fn.name] === 'formatDate') {
      const date = renderHelp(arg, env);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Date(date).toLocaleDateString('en-US',
        { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
    }
    if (fn.type === 'MemberExpression' && !fn.computed) {
      const arr = renderHelp(fn.object, env);
      if (Array.isArray(arr)) {
        if (fn.property.name === 'join' && staticText(arg) !== null) return arr.join(staticText(arg));
        if (fn.property.name === 'map' && arg.type === 'ArrowFunctionExpression' &&
            arg.params.length === 1 && arg.params[0].type === 'Identifier') {
          return arr.map(value => renderHelp(arg.body, { ...env, [arg.params[0].name]: value }));
        }
      }
    }
  }
  throw Error('未识别的帮助正文表达式: ' + node.type);
}

function extractHelpDocuments(source, imports = new Map(), ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' })) {
  const textHelpers = new Set(), constEnv = Object.create(null);
  for (const n of ast.body) {
    if (n.type !== 'ImportDeclaration') continue;
    const values = imports.get(n.source.value);
    if (!values) continue;
    for (const { local, imported } of n.specifiers) {
      const value = values.get(imported?.name);
      if (value === 'helper') textHelpers.add(local.name);
      else if (value) constEnv[local.name] = value;
    }
  }
  walkAst(ast, n => { if (isTextHelper(n)) textHelpers.add(n.id.name); });
  const longCounts = new Map();
  walkAst(ast, n => {
    if (n.type === 'Property' && !n.computed && n.key?.name === 'long' && n.value?.type === 'CallExpression' && n.value.callee?.type === 'Identifier') {
      const name = n.value.callee.name;
      if (textHelpers.has(name)) longCounts.set(name, (longCounts.get(name) || 0) + 1);
    }
  });
  const helperName = [...longCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!helperName) return { helperName: null, hashes: [], references: 0 };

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
        const fields = literalFields(n.init);
        if (fields.value) constEnv[name] = fields;
      }
    }
  });

  // 收集 1 参数包装函数（如 Iy("inferenceIdpOidc")）及对象选项包装函数（如 eF({..., help: "..."})）的实参。
  const oneArgWrappers = new Map();
  const helpPropWrappers = new Map();
  walkAst(ast, n => {
    // Retention settings use a shared preamble with one literal per policy.
    const arrow = n.type === 'VariableDeclarator' && n.init;
    if (n.id?.type === 'Identifier' && arrow?.type === 'ArrowFunctionExpression' &&
        arrow.params.length === 1 && arrow.params[0].type === 'Identifier' &&
        arrow.body.type === 'CallExpression' && arrow.body.callee.name === helperName &&
        arrow.body.arguments[0]?.type === 'TemplateLiteral' &&
        arrow.body.arguments[0].expressions.some(e => e.type === 'Identifier' && e.name === arrow.params[0].name)) {
      oneArgWrappers.set(n.id.name, { param: arrow.params[0].name, args: [], body: arrow.body, literalOnly: true });
    }
    if (n.type === 'FunctionDeclaration' && n.id?.name) {
      const fnName = n.id.name;
      if (n.params.length === 1 && n.params[0].type === 'Identifier') {
        let callsHelper = false;
        walkAst(n.body, inner => {
          if (inner.type === 'CallExpression' && inner.callee?.type === 'Identifier' && inner.callee.name === helperName) {
            callsHelper = true;
          }
        });
        if (callsHelper) oneArgWrappers.set(fnName, { param: n.params[0].name, args: [], body: n.body });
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
          if (callsHelper) helpPropWrappers.set(fnName, { param: helpProp.value.name, args: [], body: n.body });
        }
      }
    }
  });

  walkAst(ast, n => {
    if (n.type === 'CallExpression' && n.callee?.type === 'Identifier') {
      const fnName = n.callee.name;
      const wrapper = oneArgWrappers.get(fnName);
      if (wrapper) {
        const val = n.arguments.length === 1 ? staticText(n.arguments[0]) : null;
        if (val !== null) wrapper.args.push(val);
        else if (wrapper.literalOnly) throw Error('无法静态求值的折叠说明参数: ' + fnName);
      }
      if (helpPropWrappers.has(fnName) && n.arguments.length === 1 && n.arguments[0].type === 'ObjectExpression') {
        const prop = n.arguments[0].properties.find(p => p.type === 'Property' && !p.computed && p.key?.name === 'help');
        const val = prop && staticText(prop.value);
        if (typeof val === 'string') helpPropWrappers.get(fnName).args.push(val);
      }
    }
  });

  const texts = [];
  const unresolved = [];
  const handledNodes = new Set();

  for (const [, info] of oneArgWrappers.entries()) {
    if (!info.args.length) continue;
    walkAst(info.body, n => {
      if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === helperName) {
        const a0 = n.arguments[0];
        if (a0?.type === 'TemplateLiteral' && source.slice(a0.start, a0.end).includes(`\${${info.param}}`)) {
          for (const arg of info.args) {
            texts.push(renderHelp(a0, { ...constEnv, [info.param]: arg }));
          }
          handledNodes.add(n);
        }
      }
    });
  }
  for (const [, info] of helpPropWrappers.entries()) {
    if (!info.args.length) continue;
    walkAst(info.body, n => {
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
        const val = renderHelp(a0, constEnv);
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
  const documents = resolveFixtureDocuments(fixture);
  if (documents.length !== byHash.size) throw Error('折叠说明词库中存在未经审核或已过期的正文。');
  const archive = info.resourcesPath && path.join(info.resourcesPath, 'ion-dist.asar');
  if (!archive || !fs.existsSync(archive)) return { scope: 'fixture-only', bodies: documents.length, installedSchemaChecked: false };
  const source = baselineArtifacts(info.resourcesPath, readMeta(info.resourcesPath)).find(item => item.name === 'ion-dist.asar').source;
  asar.uncacheAll();
  const matches = fixture.sourceFiles.every(record => {
    try {
      const bytes = asar.extractFile(source, record.file.split('/').join(path.sep));
      return crypto.createHash('sha256').update(bytes).digest('hex') === record.sha256;
    } catch { return false; }
  });
  if (!matches) throw Error('当前客户端的折叠说明源码与已审核快照不一致，请重新提取并审核正文。');
  const modules = fixture.sourceFiles.map(record => {
    const code = asar.extractFile(source, path.normalize(record.file)).toString('utf8');
    return { ...record, code, ast: acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }) };
  });
  const imports = new Map(modules.map(m =>
    ['./' + path.posix.basename(m.file), exportedBindings(m.ast, m.dateFormatterExport)]));
  const hashes = new Set();
  let references = 0;
  for (const { code, ast } of modules) {
    const scanned = extractHelpDocuments(code, imports, ast);
    references += scanned.references;
    for (const hash of scanned.hashes) hashes.add(hash);
  }
  const expected = new Set(fixture.documentHashes);
  const missing = [...hashes].filter(h => !expected.has(h));
  const stale = [...expected].filter(h => !hashes.has(h));
  if (missing.length || stale.length || references !== fixture.helpReferences) {
    throw Error('折叠说明快照与源码不符，新增 ' + missing.length + '，过期 ' + stale.length +
      '，引用 ' + references + '/' + fixture.helpReferences + '。' + missing.slice(0, 3).join(', '));
  }
  const policy = catalogPolicy('ion', crypto.createHash('sha256').update(asar.getRawHeader(source).headerString).digest('hex'));
  if (policy.activeHelpHashes?.length !== hashes.size || !policy.activeHelpHashes.every(h => hashes.has(h))) {
    throw Error('activeHelpHashes 与已审核折叠正文不符。');
  }
  return {
    scope: 'installed-client-original-schema',
    bodies: documents.length,
    dynamicChecked: hashes.size,
    references,
    installedSchemaChecked: true,
    clientVersion: info.version,
    reviewedVersion: fixture.clientVersion,
  };
}

if (require.main === module) {
  try { console.log(JSON.stringify(auditInferenceHelp(), null, 2)); }
  catch (error) { console.error(`折叠说明检查失败: ${error.message}`); process.exitCode = 1; }
}
module.exports = { auditInferenceHelp, resolveFixtureDocuments, extractHelpDocuments, exportedBindings };
