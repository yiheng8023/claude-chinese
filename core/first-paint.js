// 19.9903.1 skips the HTML catalog preload when desktop bindings are present.
// Prime the existing catalog loader and let the bounded render gate
// observe its promise even on routes without a signed-in web account.
const bootstrapFile = 'shared-50-BKK4XyBa.js';
const bootstrapFiles = new Map([
  ['19.9903.1', bootstrapFile],
  ['19.28495.1', 'shared-32-CLCvoFlx.js'],
  ['19.39161.4', 'shared-32-BkSc86MD.js'],
  ['19.39161.7', 'shared-32-BkSc86MD.js']
]);
const preload = 'let t=window.__I18N_CATALOG_PRELOAD__;' +
  'if(!t?.responses||t.locale!==e)return;let n=D9(e);for(let e of[n.base,n.dynamic])if(!t.responses[e])return;' +
  'hl=e;let r=[n.base,n.dynamic].map(e=>t.responses[e]),i=to(e),a={locale:e,promise:i,';
// Electron can prepare the local window while it is still hidden and before
// the preload bridge is exposed. Only that local origin gets the extra wait.
const localApp = '(window.location?.protocol==="app:"&&window.location.hostname==="localhost")';
const prime = 'let t=window.__I18N_CATALOG_PRELOAD__,r=[];' +
  'if(t?.responses&&t.locale===e){let n=D9(e);r=[n.base,n.dynamic].map(e=>t.responses[e])}' +
  `if(r.length!==2||!r.every(Boolean)){if(e!=="zh-CN"||!(window.claudeAppBindings||${localApp}))return;r=[]}` +
  'hl=e;let i=to(e),a={locale:e,promise:i,';
const gate = 'if(e!=="armed")return aQ(e,n,0),Promise.resolve();' +
  'if(t.settled)return aQ("settled",n,0),Promise.resolve();' +
  'if(document.prerendering===!0||document.visibilityState==="hidden")' +
  'return aQ("hidden",n,0),Promise.resolve();let r=n+500;';
// A cold local ASAR read can outlast the web gate's 500 ms budget. The
// existing promise resolves the gate immediately on success or failure.
const wait = `let zhLocal=t.locale==="zh-CN"&&${localApp};` +
  'if(e!=="armed"&&!zhLocal&&!(t.locale==="zh-CN"&&window.claudeAppBindings))return aQ(e,n,0),Promise.resolve();' +
  'if(t.settled)return aQ("settled",n,0),Promise.resolve();' +
  'if(document.prerendering===!0||(!zhLocal&&document.visibilityState==="hidden"))' +
  'return aQ("hidden",n,0),Promise.resolve();let r=n+(zhLocal?2000:500);';

// 19.28495 waits on firstTry, which includes the two HTML preload promises.
// When the local desktop skips preload, let the native loader fetch both.
const currentPreload = 'let t=window.__I18N_CATALOG_PRELOAD__;if(!t?.responses||t.locale!==e)return;' +
  'let n=D9(e),r=t.responses[n.base],i=t.responses[n.dynamic];if(!r||!i)return;tM=e;let a=oC(e),o={locale:e,promise:a,';
const currentPrime = 'let t=window.__I18N_CATALOG_PRELOAD__;' +
  `let zhLocal=e==="zh-CN"&&${localApp};if(!zhLocal&&(!t?.responses||t.locale!==e))return;` +
  'let n=D9(e),responses=t?.locale===e?t.responses:void 0,r=responses?.[n.base],i=responses?.[n.dynamic];' +
  'if(!zhLocal&&(!r||!i))return;tM=e;let a=oC(e),o={locale:e,promise:a,';
const currentGate = 'r=(e==="armed"?500:0)+(window.__I18N_CATALOG_PRELOAD__?.heldMs??0);' +
  'r&&(n=fg.data?"settled":document.visibilityState==="hidden"?"hidden":await wP(fg.firstTry,r,"cap"))';
const currentWait = `zhLocal=fg.locale==="zh-CN"&&${localApp}&&document.prerendering!==!0,` +
  'r=zhLocal?2000:(e==="armed"?500:0)+(window.__I18N_CATALOG_PRELOAD__?.heldMs??0);' +
  'r&&(n=fg.data?"settled":!zhLocal&&document.visibilityState==="hidden"?"hidden":await wP(fg.firstTry,r,"cap"))';

// A preloaded words table now takes the place of the base response. Keep
// the upstream cache-based wait condition for all other locales and origins.
const wordsPreload = currentPreload.replace('r=t.responses[n.base]', 'r=t.words?Promise.resolve():t.responses[n.base]')
  .replace('tM=e;', 'GE=e;');
const wordsPrime = currentPrime.replace('r=responses?.[n.base]',
  'r=t?.locale===e&&t.words?Promise.resolve():responses?.[n.base]').replace('tM=e;', 'GE=e;');
const cacheCondition = 'e==="armed"||!eL&&v3(fg.locale)!==void 0';
const wordsGate = currentGate.replace('e==="armed"', cacheCondition);
const wordsWait = currentWait.replace('e==="armed"', cacheCondition);

function patchFirstPaint(file, source) {
  if (file === bootstrapFile) return replacePair(source, preload, prime, gate, wait);
  if (file === bootstrapFiles.get('19.28495.1')) return replacePair(source, currentPreload, currentPrime, currentGate, currentWait);
  if (file === bootstrapFiles.get('19.39161.4')) return replacePair(source, wordsPreload, wordsPrime, wordsGate, wordsWait);
  return source;
}

function replacePair(source, preload, prime, gate, wait) {
  const once = text => source.includes(text) && source.indexOf(text) === source.lastIndexOf(text);
  if (once(prime) && once(wait) && !source.includes(preload) && !source.includes(gate)) return source;
  if (!once(preload) || !once(gate) || source.includes(prime) || source.includes(wait)) {
    throw Error('首帧词库加载逻辑与已核对的版本不一致，已停止安装。');
  }
  return source.replace(preload, prime).replace(gate, wait);
}

module.exports = { patchFirstPaint, bootstrapFile, bootstrapFiles };
