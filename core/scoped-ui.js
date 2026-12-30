/** Exact, reviewed source contexts. Never translate runtime/user string values. */
const path = require('node:path');
const records = [...require('../dict/scoped-ui-zh-CN.json'), ...require('./deprecation-ui').records];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anchorsOf = record => record.anchor
  ? (Array.isArray(record.anchor) ? record.anchor : [record.anchor])
  : null;
const scopedUiPatches = records.map((record, index) => {
  const anchors = anchorsOf(record);
  return {
    id: `scoped-ui-${index + 1}`,
    description: `界面限定文案: ${record.english}`,
    // The same diagnostic or menu can occur in an unrelated feature.
    // Limit it to reviewed modules and check anchors inside each module.
    files: [path.posix.basename(record.file)],
    anchors,
    enGuard: record.before,
    enPattern: new RegExp(escape(record.before), 'g'),
    zhSnippet: () => record.after,
    zhGuard: record.after,
    zhPattern: new RegExp(escape(record.after), 'g'),
    restoreEn: () => record.before
  };
});
const matchesFile = (patch, file) => !patch.files || patch.files.includes(file);

// A bundle without any of the literal guards cannot match a guarded rule.
// Fall back to the normal scan if a new rule has an unguarded pattern.
function buildPatchGuard(patches) {
  const guards = new Set(patches.flatMap(patch => [patch.enGuard, patch.zhGuard]));
  if ([...guards].some(guard => !guard)) return () => true;
  const pattern = new RegExp([...guards].map(escape).join('|'));
  return text => pattern.test(text);
}

// Count occurrences, not just files. An original and an already localized
// copy in one bundle are also ambiguous. Do not reuse a global RegExp cursor.
function countPatchMatches(patch, source) {
  if (patch.anchors && !patch.anchors.every(anchor => source.includes(anchor))) return 0;
  let count = 0;
  for (const [guard, pattern] of [[patch.enGuard, patch.enPattern], [patch.zhGuard, patch.zhPattern]]) {
    if (guard && !source.includes(guard)) continue;
    const re = new RegExp(pattern);
    for (const match of source.matchAll(re)) {
      if (++count > 1) return count;
    }
  }
  return count;
}

module.exports = { records, scopedUiPatches, matchesFile, buildPatchGuard, countPatchMatches };
