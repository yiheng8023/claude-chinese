const { validatePair } = require('../tools/icu-validator');

// Use this build's Simplified Chinese only for gaps. Never pull in obsolete
// IDs, override reviewed translations or weaken ICU/markup checks.
function shellWithNativeFallback(english, simplified, overrides) {
  const base = { ...english };
  if (!simplified || typeof simplified !== 'object' || Array.isArray(simplified)) return base;
  for (const [id, source] of Object.entries(english)) {
    if (Object.hasOwn(overrides, id) || !Object.hasOwn(simplified, id)) continue;
    const text = simplified[id];
    if (typeof text !== 'string' || !/\p{Script=Han}/u.test(text)) continue;
    if (/<\/?[a-zA-Z]/.test(source) || /<\/?[a-zA-Z]/.test(text)) continue;
    if (validatePair(id, source, text).valid) base[id] = text;
  }
  return base;
}

/** Register Chinese in the desktop IPC locale catalog without changing fallback. */
function patchShellLocale(content) {
  let mapCount = 0;
  const maps = /(?<![\w$])([A-Za-z_$][\w$]*)\s*=\s*\{((?:\s*(?:[A-Za-z_$][\w$]*|"[^"\\]*")\s*:\s*"[^"\\]*"\s*,?)+)\}/g;
  const patched = content.replace(maps, (match, name, entries) => {
    if (!/(?:^|,)\s*(?:en|"en")\s*:\s*"en-US"/.test(entries) ||
        !entries.includes('"de-DE"') || !entries.includes('"fr-FR"')) return match;
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`new\\s+Set\\s*\\(\\s*Object\\.values\\s*\\(\\s*${escapedName}\\s*\\)\\s*\\)`).test(content)) return match;
    mapCount++;
    if (entries.includes('"zh-CN"')) return match;
    return match.slice(0, -1) + ',zh:"zh-CN","zh-CN":"zh-CN","zh-Hans":"zh-CN"}';
  });
  return { content: patched, mapCount };
}

/** Register zh-CN in the 3P main-process gatedMessagesFor locale allowlist and lazy loader map. */
function patchGatedMessagesLocale(content) {
  if (!content.includes('exports.gatedMessagesFor=')) return { content, matchCount: 0, loaderCount: 0 };
  let matchCount = 0;
  const pattern = /"(en-US\.de-DE\.[^"]+)"\.split\("\."\)/g;
  let patched = content.replace(pattern, (match, list) => {
    if (!list.includes('.fr-FR.') || !list.includes('.ja-JP.')) return match;
    matchCount++;
    if (list.split('.').includes('zh-CN')) return match;
    return `"${list}.zh-CN".split(".")`;
  });
  let loaderCount = 0;
  const loaderPattern = /(?<![\w$])([A-Za-z_$][\w$]*)\s*=\s*\{((?:\s*"[A-Za-z0-9-]+"\s*:\s*\(\)\s*=>\s*Promise\.resolve\(\)\.then\([^}]+\)\s*,?)+)\}/g;
  patched = patched.replace(loaderPattern, (match, name, entries) => {
    if (!entries.includes('"de-DE"') || !entries.includes('"fr-FR"') || !entries.includes('"ja-JP"') || !entries.includes('require("./')) {
      return match;
    }
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`\\b${escapedName}\\s*\\[[^\\]]+\\.locale\\]\\s*\\?\\.\\s*\\(\\s*\\)`).test(patched)) {
      return match;
    }
    loaderCount++;
    if (entries.includes('"zh-CN"')) return match;
    return match.slice(0, -1) + ',"zh-CN":()=>Promise.resolve().then(()=>require("./gated-zh-CN.js"))}';
  });
  return { content: patched, matchCount, loaderCount };
}

module.exports = { patchShellLocale, patchGatedMessagesLocale, shellWithNativeFallback };
