/** Source-bound UI message inventory. A scoped review, never a whole-app percentage. */
const crypto = require('node:crypto');
const acorn = require('acorn');
const { validatePair } = require('./icu-validator');
const { parse: parseIcu } = require('@formatjs/icu-messageformat-parser');

const hash = source => crypto.createHash('sha256').update(source).digest('hex');
// Match the desktop build's conditional chunks. Record content fingerprints,
// leaving the client's private import names and selection rules out of fixtures.
const isConditionalModule = file => /^assets\/v1\/[a-f0-9]{48}-[\w-]+\.js$/.test(file);
function staticText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  return null;
}
function walk(ast, visit) {
  const stack = [ast, ast];
  while (stack.length) {
    const node = stack.pop();
    const parent = stack.pop();
    const scope = node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' ? node : parent;
    if (visit(node, scope) === false) continue;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) stack.push(scope, child);
      } else if (value?.type) stack.push(scope, value);
    }
  }
}
const ID_RE = /^[A-Za-z0-9+/]{10}$/;
const isHashLikeId = id => ID_RE.test(id) && /[0-9+/]/.test(id) && /[A-Za-z]/.test(id) && !/^[a-z0-9]+$/.test(id);
function calleeKey(node) {
  if (node.callee.type === 'Identifier') return node.callee.name;
  if (node.callee.type === 'MemberExpression' && !node.callee.computed && node.callee.property.type === 'Identifier') {
    return `.${node.callee.property.name}`;
  }
  return null;
}
// Settings search also compiles rows as label("text", "id", {when, shownAs, ...}).
// The options object must not make unrelated three-string calls look like rows.
function isLabelCall(args) {
  return args.length === 2 || (args.length === 3 && args[2].type === 'ObjectExpression');
}
function isFormatCall(args) {
  // Some formatters append a label or a dynamic cache key after the values.
  return (args.length === 3 || args.length === 4 ||
    (args.length === 5 && (args[3].type === 'ObjectExpression' ||
      (staticText(args[3]) === null && staticText(args[4]) !== null)))) &&
    staticText(args[0]) === null;
}

// React may cache the message, its description and ID in separate variables.
// Only pair literals from one sequence that are consumed together in the same
// function. The closest string to an ID can be a translator note.
function collectCachedMessages(scope, sequence, isKnown, add) {
  const strings = new Map();
  for (const entry of sequence.expressions) {
    if (entry.type !== 'AssignmentExpression' || entry.operator !== '=' || entry.left.type !== 'Identifier') continue;
    const key = entry.left.name;
    strings.set(key, strings.has(key) ? null : staticText(entry.right));
  }
  const text = node => node?.type === 'Identifier' ? strings.get(node.name) : null;
  walk(scope, (node, owner) => {
    if (owner !== scope) return false;
    if (node.start < sequence.end) return;
    let id, english;
    if (node.type === 'ObjectExpression') {
      for (const p of node.properties) {
        if (p.type !== 'Property' || p.computed) continue;
        const key = p.key.name ?? staticText(p.key);
        if (key === 'id') id = text(p.value);
        if (key === 'defaultMessage') english = text(p.value);
      }
    } else if (node.type === 'CallExpression' && isFormatCall(node.arguments)) {
      english = text(node.arguments[1]);
      id = text(node.arguments[2]);
    }
    if (id && ID_RE.test(id) && isKnown(id) && english) add(id, english);
  });
}
function collectMessages(source, catalog = {}, knownIds = null) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
  const isKnown = id => Object.hasOwn(catalog, id) || Boolean(knownIds?.has(id));
  const messages = new Map();
  function add(id, english) {
    if (!id || typeof english !== 'string') throw Error('Invalid source message');
    if (Object.hasOwn(catalog, id) && catalog[id] !== english) throw Error(`Catalog/source disagreement: ${id}`);
    if (messages.has(id) && messages.get(id) !== english) throw Error(`Conflicting source message: ${id}`);
    messages.set(id, english);
  }
  const confirmed3 = new Set();
  const confirmed2 = new Set();
  const confirmedTable = new Set();
  const calls = [];
  // 第一遍扫描：识别已由已知词典/语言包锚定的编译调用与三元组表构造函数，并收集对象字面量描述符。
  walk(ast, (node, scope) => {
    if (node.type === 'SequenceExpression' && scope !== ast && node.expressions.some(item => {
      const id = item.type === 'AssignmentExpression' && staticText(item.right);
      return id && ID_RE.test(id) && isKnown(id);
    })) collectCachedMessages(scope, node, isKnown, add);
    if (node.type === 'CallExpression') {
      calls.push(node);
      const args = node.arguments;
      const name = calleeKey(node);
      if (!name) return;
      if (args.length >= 3 && args.length % 3 === 0) {
        const allStr = args.every(arg => staticText(arg) !== null);
        if (allStr && args.every((arg, i) => i % 3 !== 2 || ID_RE.test(staticText(arg))) &&
            args.some((arg, i) => i % 3 === 2 && isKnown(staticText(arg)))) {
          confirmedTable.add(name);
          return;
        }
      }
      if (isFormatCall(args)) {
        const eng = staticText(args[1]), id = staticText(args[2]);
        if (eng !== null && id !== null && ID_RE.test(id) && isKnown(id)) confirmed3.add(name);
      }
      if (isLabelCall(args)) {
        const eng = staticText(args[0]), id = staticText(args[1]);
        if (eng !== null && id !== null && ID_RE.test(id) && isKnown(id)) confirmed2.add(name);
      }
    }
    // Real descriptors can be missing from the upstream English catalog.
    if (node.type === 'ObjectExpression') {
      const props = new Map(node.properties.filter(p => p.type === 'Property' && !p.computed)
        .map(p => [p.key.name ?? staticText(p.key), p.value]));
      const id = staticText(props.get('id')), english = staticText(props.get('defaultMessage'));
      if (english !== null) {
        // The shortcut registry uses a blank fallback for dynamically named commands.
        if (id === null && english.trim() === '') return;
        if (id === null) throw Error('Unkeyed defaultMessage requires scoped UI review');
        add(id, english);
      }
    }
    const id = staticText(node);
    if (id !== null && Object.hasOwn(catalog, id)) add(id, catalog[id]);
  });
  // Only infer unanchored IDs when a reference locale was supplied.
  const allowUnanchored = knownIds !== null;
  for (const node of calls) {
    const args = node.arguments;
    const name = calleeKey(node);
    if (args.length >= 3 && args.length % 3 === 0) {
      const allStr = args.every(arg => staticText(arg) !== null);
      const isTriples = allStr && args.every((arg, i) => i % 3 !== 2 || ID_RE.test(staticText(arg)));
      if (isTriples) {
        // A known ID anchors the table even when its row names are phrases,
        // paths or namespaced keys. Keep strict keys for inferred tables.
        const known = args.some((arg, i) => i % 3 === 2 && isKnown(staticText(arg)));
        const strictKeys = args.every((arg, i) => i % 3 !== 0 || /^[A-Za-z0-9_.-]+$/.test(staticText(arg)));
        const inferred = (name && confirmedTable.has(name)) ||
          (allowUnanchored && args.length >= 6 && args.filter((arg, i) => i % 3 === 2 && isHashLikeId(staticText(arg))).length >= 2);
        if (known || (strictKeys && inferred)) {
          for (let i = 2; i < args.length; i += 3) add(staticText(args[i]), staticText(args[i - 1]));
          continue;
        }
      }
    }
    if (isFormatCall(args)) {
      const eng = staticText(args[1]), id = staticText(args[2]);
      if (eng !== null && id !== null && ID_RE.test(id)) {
        if (isKnown(id) || (name && confirmed3.has(name)) || (allowUnanchored && args.length < 5 && isHashLikeId(id))) {
          add(id, eng);
          continue;
        }
      }
    }
    if (isLabelCall(args)) {
      const eng = staticText(args[0]), id = staticText(args[1]);
      if (eng !== null && id !== null && ID_RE.test(id) && (isKnown(id) || (name && confirmed2.has(name)))) {
        add(id, eng);
      }
    }
  }
  return Object.fromEntries([...messages].sort(([a], [b]) => a.localeCompare(b, 'en')));
}

function markupSignature(text) {
  const parts = [];
  function visit(nodes, scope = '', parents = []) {
    for (const node of nodes) {
      if (node.type === 8) {
        const next = [...parents, node.value];
        parts.push(JSON.stringify([scope, next]));
        visit(node.children, scope, next);
      }
      if (node.options) for (const [key, option] of Object.entries(node.options)) {
        // Chinese needs only "other" for cardinal plurals, plus exact branches.
        if (node.type !== 6 || key === 'other' || key.startsWith('=')) visit(option.value, `${scope}/${node.value}:${key}`, parents);
      }
    }
  }
  visit(parseIcu(text, { ignoreTag: false }));
  return parts.sort().join('\n');
}

function validateReview(review, translated, dynamic = {}) {
  if (!review.sourceFiles?.length || !Object.keys(review.messages || {}).length) throw Error('Empty UI review');
  const referenced = new Set();
  const conditional = new Set();
  for (const file of review.sourceFiles) {
    const valid = file.conditional
      ? review.requireConditionalModules && file.conditional === true && !file.file
      : /^assets\/v1\/[^/]+\.js$/.test(file.file);
    if (!valid || !/^[a-f0-9]{64}$/.test(file.sha256) || !file.ids?.length) throw Error('Invalid UI source scope');
    if (file.conditional) {
      if (conditional.has(file.sha256)) throw Error('Duplicate conditional UI module');
      conditional.add(file.sha256);
    }
    for (const id of file.ids) referenced.add(id);
  }
  for (const [id, record] of Object.entries(review.messages)) {
    if (!referenced.delete(id)) throw Error(`Unreferenced UI review message: ${id}`);
    const dictionary = record.layer === 'dynamic' ? dynamic : translated;
    if (!Object.hasOwn(dictionary, id)) throw Error(`Missing UI translation: ${id}`);
    const text = dictionary[id];
    if (typeof text !== 'string' || !text.trim()) throw Error(`Empty UI translation: ${id}`);
    const pair = validatePair(id, record.english, text);
    if (!pair.valid) throw Error(`Invalid UI translation ${id}: ${pair.errors.join('; ')}`);
    if (text === record.english && !record.retainReason?.trim()) throw Error(`Unreviewed English fallback: ${id}`);
    if (text !== record.english && record.retainReason) throw Error(`Obsolete English exception: ${id}`);
    let visible = '';
    const nodes = [...parseIcu(text, { ignoreTag: true })];
    while (nodes.length) {
      const node = nodes.pop();
      if (node.type === 0) visible += node.value;
      if (node.options) for (const option of Object.values(node.options)) nodes.push(...option.value);
      if (node.children) nodes.push(...node.children);
    }
    if (!record.retainReason && !record.nonChineseReason && /\p{L}/u.test(visible) && !/\p{Script=Han}/u.test(visible)) {
      throw Error(`Unreviewed non-Chinese UI translation: ${id}`);
    }
    let originalMarkup;
    try { originalMarkup = markupSignature(record.english); } catch { /* Literal technical tokens such as <uuid>. */ }
    if (originalMarkup !== undefined) {
      let translatedMarkup;
      try { translatedMarkup = markupSignature(text); } catch { throw Error(`UI markup invalid: ${id}`); }
      if (originalMarkup !== translatedMarkup) throw Error(`UI markup changed: ${id}`);
    } else {
      const tags = value => [...value.matchAll(/<\/?[A-Za-z][\w-]*\s*\/?>/g)].map(m => m[0]).sort().join('|');
      if (tags(text) !== tags(record.english)) throw Error(`UI literal tokens changed: ${id}`);
    }
  }
  if (referenced.size) throw Error(`Unreviewed source messages: ${[...referenced].slice(0, 5).join(', ')}`);
  return { modules: review.sourceFiles.length, messages: Object.keys(review.messages).length,
    retainedEnglish: Object.values(review.messages).filter(x => x.retainReason).length };
}
function validateSources(review, readSource, catalog, files, knownIds = null) {
  for (const { file, sha256 } of review.literalSources || []) {
    if (hash(readSource(file)) !== sha256) throw Error('Literal source changed; review required: ' + file);
  }
  // The conditional notice also consumes non-ICU English from two data modules.
  for (const { file, sha256 } of review.noticeSources || []) {
    if (hash(readSource(file)) !== sha256) throw Error(`Notice source changed; review required: ${file}`);
  }
  if (review.requireSharedModules) {
    // A new shared chunk can carry menu labels even when all tracked modules still match.
    if (!files) throw Error('Missing source inventory for shared UI review');
    const reviewed = new Set(review.sourceFiles.map(record => record.file));
    for (const file of files) {
      if (!/^assets\/v1\/shared-[^/]+\.js$/.test(file) || reviewed.has(file)) continue;
      if (Object.keys(collectMessages(readSource(file), catalog, knownIds)).length) {
        throw Error(`Unreviewed shared UI module: ${file}`);
      }
    }
  }
  const conditional = new Map();
  if (review.requireConditionalModules) {
    if (!files) throw Error('Missing source inventory for conditional UI review');
    const expected = new Set(review.sourceFiles.filter(r => r.conditional).map(r => r.sha256));
    for (const file of files) {
      if (!isConditionalModule(file)) continue;
      const text = readSource(file);
      const fingerprint = hash(text);
      if (expected.has(fingerprint)) conditional.set(fingerprint, text);
      else if (Object.keys(collectMessages(text, catalog, knownIds)).length) {
        throw Error('Unreviewed conditional UI module: ' + fingerprint);
      }
    }
  }
  for (const record of review.sourceFiles) {
    const label = record.file || record.sha256;
    const source = record.conditional ? conditional.get(record.sha256) : readSource(record.file);
    if (record.conditional && source === undefined) throw Error('Missing conditional UI module: ' + label);
    if (!record.conditional && hash(source) !== record.sha256) throw Error('UI source changed; review required: ' + label);
    const actual = collectMessages(source, catalog, knownIds);
    const ids = Object.keys(actual).sort();
    if (JSON.stringify(ids) !== JSON.stringify([...record.ids].sort())) throw Error('UI message set changed: ' + label);
    for (const [id, english] of Object.entries(actual)) {
      if (review.messages[id]?.english !== english) throw Error(`UI message changed: ${id}`);
      if (record.conditional && knownIds && Boolean(review.messages[id].inlineOnly) !== !knownIds.has(id)) {
        throw Error('Conditional UI catalog membership changed: ' + id);
      }
    }
  }
}
// The renderer receives these messages from app.asar. Several settings
// share an effect, so compare distinct strings, not the number of notices.
function validateNoticeEffects(source, { labels, effects }) {
  const seen = new Set();
  walk(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }), node => {
    if (node.type !== 'ObjectExpression') return;
    const fields = new Map(node.properties.filter(p => p.type === 'Property' && !p.computed)
      .map(p => [p.key.name ?? p.key.value, staticText(p.value)]));
    if (!['behavior', 'setting'].includes(fields.get('kind')) || !fields.has('effect')) return;
    const use = fields.get('use');
    const effect = fields.get('effect');
    if (!use || !Object.hasOwn(labels, use)) throw Error('Unknown notice replacement: ' + use);
    if (!effect || !Object.hasOwn(effects, effect)) throw Error('Unknown notice effect: ' + effect);
    seen.add(effect);
  });
  if (!seen.size || seen.size !== Object.keys(effects).length) throw Error('Stale notice effects or missing schema');
  return seen.size;
}

module.exports = { collectMessages, validateReview, validateSources, validateNoticeEffects, hash, isConditionalModule };
