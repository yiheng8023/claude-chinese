/** Validate every shipped message layer and compare pairs with reviewed sources. */
const { validateDictionary, validateSyntax } = require('./icu-validator');
const shell = require('../dict/zh-CN.json');
const english = require('../dict/en-US.base.json');
const ion = require('../dict/ion-zh-CN.json');
const dynamic = require('../dict/dynamic-zh-CN.json');
const gated = require('../dict/gated-zh-CN.json');
const errors = [];

for (const [layer, dict] of Object.entries({ shell, ion, dynamic, gated })) {
  for (const [id, text] of Object.entries(dict)) {
    if (typeof text !== 'string' || !text.trim() || text.includes('\uFFFD') || !validateSyntax(text).valid) {
      errors.push(layer + ' 无效译文 ' + id);
    }
  }
  console.log(layer, Object.keys(dict).length);
}
const pairs = validateDictionary(english, shell);
for (const id of Object.keys(shell)) {
  if (!Object.hasOwn(english, id)) errors.push('外壳缺少原文 ' + id);
}
for (const id of pairs.missing) errors.push('外壳缺少译文 ' + id);
for (const { key, errors: reasons } of pairs.invalid) errors.push(key + ' ' + reasons.join(', '));
console.log('外壳原文对照', pairs.validCount + '/' + pairs.total);
if (errors.length) {
  console.error('词库校验失败', errors.length, errors.slice(0, 10));
  process.exitCode = 1;
} else {
  console.log('ICU 语法与已收录的原文对照校验通过。');
}
