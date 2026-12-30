const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function localizationFingerprint() {
  const root = path.join(__dirname, '..');
  const hash = crypto.createHash('sha256');
  for (const name of ['zh-CN.json', 'ion-zh-CN.json', 'ion-source-variants.json', 'dynamic-zh-CN.json', 'gated-zh-CN.json', 'long-docs-zh-CN.json', 'scoped-ui-zh-CN.json', 'catalog-retirements.json']) {
    hash.update(name).update('\0').update(fs.readFileSync(path.join(root, 'dict', name))).update('\0');
  }
  // Generated UI replacements include their localized labels and date formatting.
  hash.update(JSON.stringify(require('./deprecation-ui').records));
  return { toolkitVersion: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, dictionaryDigest: hash.digest('hex') };
}

module.exports = { localizationFingerprint };
