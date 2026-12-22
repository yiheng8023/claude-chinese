/** Exact, reviewed source contexts. Never translate runtime/user string values. */
const path = require('node:path');
const records = [...require('../dict/scoped-ui-zh-CN.json'), ...require('./deprecation-ui').records];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const scopedSourceFiles = record => [record.file, ...(record.additionalFiles || [])];
const scopedUiPatches = records.map((record, index) => ({
  id: `scoped-ui-${index + 1}`,
  description: `界面限定文案: ${record.english}`,
  files: scopedSourceFiles(record).map(file => path.posix.basename(file)),
  enGuard: record.before,
  enPattern: new RegExp(escape(record.before), 'g'),
  zhSnippet: () => record.after,
  zhGuard: record.after,
  zhPattern: new RegExp(escape(record.after), 'g'),
  restoreEn: () => record.before
}));
const matchesFile = (patch, file) => !patch.files || patch.files.includes(file);

// A bundle without any of the literal guards cannot match a guarded rule.
// Fall back to the normal scan if a new rule has an unguarded pattern.
function buildPatchGuard(patches) {
  const guards = new Set(patches.flatMap(patch => [patch.enGuard, patch.zhGuard]));
  if ([...guards].some(guard => !guard)) return () => true;
  const pattern = new RegExp([...guards].map(escape).join('|'));
  return text => pattern.test(text);
}

module.exports = { records, scopedUiPatches, matchesFile, scopedSourceFiles, buildPatchGuard };
