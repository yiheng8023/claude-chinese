// Desktop builds skip the HTML catalog preload when desktop bindings are present.
// Prime the existing catalog loader and let the bounded render gate observe its
// promise even on routes without a signed-in web account.
const bootstrapFile = 'shared-50-BKK4XyBa.js';
const bootstrapFiles = new Map([
  ['19.9903.1', bootstrapFile],
  ['19.28495.1', 'shared-32-CLCvoFlx.js'],
  ['19.39161.4', 'shared-32-BkSc86MD.js'],
  ['19.39161.7', 'shared-32-BkSc86MD.js'],
  ['19.56994.1', 'shared-32-D9-rIGld.js'],
  ['20.3155.1', 'shared-32-C1oeVz77.js'],
  ['20.3155.2', 'shared-32-C1oeVz77.js'],
  ['20.10192.1', 'shared-32-C-qa5qCI.js']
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

// 19.39161+ supports preloaded words tables and renames minified symbols across builds.
// Match the structural contract anchored on __I18N_CATALOG_PRELOAD__ and i18n:catalog_gate.
const wordsPreloadRe = /let ([\w$]+)=window\.__I18N_CATALOG_PRELOAD__;if\(!\1\?\.responses\|\|\1\.locale!==([\w$]+)\)return;let ([\w$]+)=([\w$]+)\(\2\),([\w$]+)=\1\.words\?Promise\.resolve\(\):\1\.responses\[\3\.base\],([\w$]+)=\1\.responses\[\3\.dynamic\];if\(!\5\|\|!\6\)return;([\w$]+)=\2;let ([\w$]+)=([\w$]+)\(\2\),([\w$]+)=\{locale:\2,promise:\8,/;
const wordsGateRe = /([\w$]+)=\(([\w$]+)==="armed"\|\|!([\w$]+)&&([\w$]+)\(([\w$]+)\.locale\)!==void 0\?500:0\)\+\(window\.__I18N_CATALOG_PRELOAD__\?\.heldMs\?\?0\);\1&&\(([\w$]+)=\5\.data\?"settled":document\.visibilityState==="hidden"\?"hidden":await ([\w$]+)\(\5\.firstTry,\1,"cap"\)\)/;
const wordsPatchedPreloadMarker = 'let zhLocal=';
const wordsPatchedGateMarker = '&&document.prerendering!==!0,';

function patchWordsFirstPaint(source) {
  const preloadMatches = [...source.matchAll(new RegExp(wordsPreloadRe.source, 'g'))];
  const gateMatches = [...source.matchAll(new RegExp(wordsGateRe.source, 'g'))];
  if (!preloadMatches.length && !gateMatches.length) {
    if (source.includes(wordsPatchedPreloadMarker) && source.includes(wordsPatchedGateMarker) &&
        source.includes('window.__I18N_CATALOG_PRELOAD__') && source.includes('i18n:catalog_gate')) {
      return source;
    }
    return null;
  }
  if (preloadMatches.length !== 1 || gateMatches.length !== 1 ||
      source.includes(wordsPatchedPreloadMarker) || source.includes(wordsPatchedGateMarker)) {
    throw Error('首帧词库加载逻辑与已核对的版本不一致，已停止安装。');
  }
  const [pFull, t, e, n, D9, r, i, GE, a, oC, o] = preloadMatches[0];
  const [gFull, gr, ge, eL, v3, fg, gn, wP] = gateMatches[0];
  const nextPreload = `let ${t}=window.__I18N_CATALOG_PRELOAD__;` +
    `let zhLocal=${e}==="zh-CN"&&${localApp};if(!zhLocal&&(!${t}?.responses||${t}.locale!==${e}))return;` +
    `let ${n}=${D9}(${e}),responses=${t}?.locale===${e}?${t}.responses:void 0,` +
    `${r}=${t}?.locale===${e}&&${t}.words?Promise.resolve():responses?.[${n}.base],${i}=responses?.[${n}.dynamic];` +
    `if(!zhLocal&&(!${r}||!${i}))return;${GE}=${e};let ${a}=${oC}(${e}),${o}={locale:${e},promise:${a},`;
  const nextGate = `zhLocal=${fg}.locale==="zh-CN"&&${localApp}&&document.prerendering!==!0,` +
    `${gr}=zhLocal?2000:(${ge}==="armed"||!${eL}&&${v3}(${fg}.locale)!==void 0?500:0)+(window.__I18N_CATALOG_PRELOAD__?.heldMs??0);` +
    `${gr}&&(${gn}=${fg}.data?"settled":!zhLocal&&document.visibilityState==="hidden"?"hidden":await ${wP}(${fg}.firstTry,${gr},"cap"))`;
  return source.replace(pFull, () => nextPreload).replace(gFull, () => nextGate);
}

function patchFirstPaint(file, source) {
  if (file === bootstrapFile) return replacePair(source, preload, prime, gate, wait);
  if (file === bootstrapFiles.get('19.28495.1')) return replacePair(source, currentPreload, currentPrime, currentGate, currentWait);
  if (source.includes('window.__I18N_CATALOG_PRELOAD__') && source.includes('i18n:catalog_gate')) {
    const patched = patchWordsFirstPaint(source);
    if (patched !== null) return patched;
  }
  if ([...bootstrapFiles.values()].includes(file)) {
    throw Error('首帧词库加载逻辑与已核对的版本不一致，已停止安装。');
  }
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

// When zh-CN is added to the client locale allowlist, backend gated_messages
// (1P cloud or pre-switch bootstrap) may still carry locale "en-US". Accept
// that en-US fallback for zh-CN so locale switches do not deadlock in Kd/zZ1.
const gatedLocaleFallbackRe = /function ([\w$]+)\(([\w$]+),([\w$]+)\)\{return \2===\3\|\|!([\w$]+)\(\3\)&&\2==="en-US"\}(?=function [\w$]+\([\w$]+,[\w$]+,[\w$]+,[\w$]+\)\{return [\w$]+!==void 0&&[\w$]+===[\w$]+&&\1\([\w$]+\.locale,[\w$]+\))/g;
const gatedLocaleFallbackPatchedRe = /function ([\w$]+)\(([\w$]+),([\w$]+)\)\{return \2===\3\|\|\(!([\w$]+)\(\3\)\|\|\3==="zh-CN"\)&&\2==="en-US"\}(?=function [\w$]+\([\w$]+,[\w$]+,[\w$]+,[\w$]+\)\{return [\w$]+!==void 0&&[\w$]+===[\w$]+&&\1\([\w$]+\.locale,[\w$]+\))/g;

function hasPatchedGatedLocaleFallback(source) {
  if (!source.includes('==="en-US"}function ')) return false;
  gatedLocaleFallbackPatchedRe.lastIndex = 0;
  const matched = gatedLocaleFallbackPatchedRe.test(source);
  gatedLocaleFallbackPatchedRe.lastIndex = 0;
  return matched;
}

function patchGatedLocaleFallback(source) {
  if (!source.includes('==="en-US"}function ')) return source;
  return source.replace(
    gatedLocaleFallbackRe,
    'function $1($2,$3){return $2===$3||(!$4($3)||$3==="zh-CN")&&$2==="en-US"}'
  );
}

function restoreGatedLocaleFallback(source) {
  if (!source.includes('==="en-US"}function ')) return source;
  return source.replace(
    gatedLocaleFallbackPatchedRe,
    'function $1($2,$3){return $2===$3||!$4($3)&&$2==="en-US"}'
  );
}

module.exports = {
  patchFirstPaint,
  patchGatedLocaleFallback,
  restoreGatedLocaleFallback,
  hasPatchedGatedLocaleFallback,
  bootstrapFile,
  bootstrapFiles
};
