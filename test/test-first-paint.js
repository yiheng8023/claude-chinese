const assert = require('node:assert/strict');
const vm = require('node:vm');
const { patchFirstPaint, bootstrapFile, bootstrapFiles } = require('../core/first-paint');

// Desktop skips the HTML preloader. Exercise the two points where the renderer
// used to return before fetching the catalog or waiting for its result.
const source = `
var zf=!1,hl,fg;
function DH(e){if(zf)return;zf=!0;let t=window.__I18N_CATALOG_PRELOAD__;if(!t?.responses||t.locale!==e)return;let n=D9(e);for(let e of[n.base,n.dynamic])if(!t.responses[e])return;hl=e;let r=[n.base,n.dynamic].map(e=>t.responses[e]),i=to(e),a={locale:e,promise:i,expected:r.length};fg=a;i.then(data=>a.data=data,()=>{})}
function VX(e){let t=fg;if(!t)return Promise.resolve();let n=performance.now();if(e!=="armed")return aQ(e,n,0),Promise.resolve();if(t.settled)return aQ("settled",n,0),Promise.resolve();if(document.prerendering===!0||document.visibilityState==="hidden")return aQ("hidden",n,0),Promise.resolve();let r=n+500;return performance.now()>=r?Promise.resolve():t.promise.catch(()=>{})}
`;
const firstTrySource = "var zf=!1,tM,fg;function DH(e){if(zf)return;zf=!0;let t=window.__I18N_CATALOG_PRELOAD__;if(!t?.responses||t.locale!==e)return;let n=D9(e),r=t.responses[n.base],i=t.responses[n.dynamic];if(!r||!i)return;tM=e;let a=oC(e),o={locale:e,promise:a,firstTry:Promise.all([r,i,a.then(e=>{o.data=e})]).then(()=>\"seeded\",()=>\"failed\")};fg=o}async function VX(e){if(!fg)return;let t=performance.now(),n=e,r=(e===\"armed\"?500:0)+(window.__I18N_CATALOG_PRELOAD__?.heldMs??0);r&&(n=fg.data?\"settled\":document.visibilityState===\"hidden\"?\"hidden\":await wP(fg.firstTry,r,\"cap\")),performance.measure?.(\"i18n:catalog_gate\",{start:t,detail:{outcome:n}})}";

async function render(code, locale, gate, { desktop = true, preload, fail, url, hidden, prerendering, elapsed = 0 } = {}) {
  const window = { claudeAppBindings: desktop ? {} : undefined, __I18N_CATALOG_PRELOAD__: preload,
    location: url && new URL(url) };
  const document = { visibilityState: hidden ? 'hidden' : 'visible', prerendering };
  let calls = 0;
  let now = 0;
  const context = vm.createContext({ window, document, performance: { now: () => (now += elapsed) }, aQ() {}, D9: () => ({base:'base', dynamic:'dynamic'}),
    async to(language) {
      calls++;
      await new Promise(resolve => setImmediate(resolve));
      if (fail) throw Error('catalog unavailable');
      return language === 'zh-CN' ? '新建会话' : language;
    }
  });
  context.oC = context.to;
  context.wP = (promise, limit, fallback) => elapsed >= limit ? fallback : promise;
  vm.runInContext(code, context);
  context.DH(locale);
  context.DH(locale);
  await context.VX(gate);
  return [context.fg?.data ?? 'New session', calls];
}

(async () => {
  const currentFile = bootstrapFiles.get('19.28495.1');
  const current = patchFirstPaint(currentFile, firstTrySource);
  const local = { url: 'app://localhost/epitaxy', hidden: true, desktop: false, elapsed: 650 };
  assert.deepEqual(await render(firstTrySource, 'zh-CN', 'armed', local), ['New session', 0]);
  for (const gate of ['armed', 'signed_out', 'off_route']) {
    assert.deepEqual(await render(current, 'zh-CN', gate, local), ['新建会话', 1]);
  }
  assert.deepEqual(await render(current, 'zh-CN', 'armed', { ...local, fail: true }), ['New session', 1]);
  assert.deepEqual(await render(current, 'zh-CN', 'armed', { ...local, elapsed: 2000 }), ['New session', 1]);
  assert.deepEqual(await render(current, 'zh-CN', 'armed', { url: 'https://localhost/' }), ['New session', 0]);
  assert.deepEqual(await render(current, 'en-US', 'armed', local), ['New session', 0]);
  const web = { preload: { locale: 'fr-FR', responses: { base: {}, dynamic: {} }, heldMs: 100 }, elapsed: 550 };
  const wordsFile = bootstrapFiles.get('19.39161.4');
  assert.equal(bootstrapFiles.get('19.39161.7'), wordsFile);
  const wordsSource = 'var eL=false,v3=()=>true;' + firstTrySource.replaceAll('tM', 'GE')
    .replace('r=t.responses[n.base]', 'r=t.words?Promise.resolve():t.responses[n.base]')
    .replace('e==="armed"?500', 'e==="armed"||!eL&&v3(fg.locale)!==void 0?500');
  const primed = patchFirstPaint(wordsFile, wordsSource);
  const cached = { ...web, preload: { ...web.preload, words: {}, responses: { dynamic: {} } } };
  assert.deepEqual(await render(primed, 'fr-FR', 'off_route', cached), ['fr-FR', 1]);
  assert.deepEqual(await render(primed, 'zh-CN', 'off_route', local), ['新建会话', 1]);
  assert.deepEqual(await render(primed, 'zh-CN', 'armed', { ...local, elapsed: 2000 }), ['New session', 1]);
  assert.deepEqual(await render(primed, 'zh-CN', 'armed', { ...local, fail: true }), ['New session', 1]);
  assert.deepEqual(await render(primed, 'en-US', 'armed', local), ['New session', 0]);
  assert.equal(patchFirstPaint(wordsFile, primed), primed);
  assert.throws(() => patchFirstPaint(wordsFile, firstTrySource), /首帧/);
  // 19.56994.1 renames oC -> r_ and fg -> Q2 while keeping the same contract.
  const latestFile = bootstrapFiles.get('19.56994.1');
  const latestSource = wordsSource.replaceAll('oC', 'r_').replaceAll('fg', 'Q2') +
    ' /* "i18n:catalog_gate" */';
  const latestPrimed = patchFirstPaint(latestFile, latestSource);
  assert.deepEqual(await render(latestPrimed.replaceAll('Q2', 'fg').replaceAll('r_', 'oC'), 'zh-CN', 'off_route', local), ['新建会话', 1]);
  assert.equal(patchFirstPaint(latestFile, latestPrimed), latestPrimed);
  const v20File = bootstrapFiles.get('20.3155.1');
  assert.equal(v20File, 'shared-32-C1oeVz77.js');
  assert.equal(bootstrapFiles.get('20.3155.2'), v20File);
  assert.equal(patchFirstPaint(v20File, latestSource), latestPrimed);
  assert.equal(patchFirstPaint(v20File, latestPrimed), latestPrimed);
  assert.throws(() => patchFirstPaint(v20File, latestSource.replace('firstTry,r', 'other,r')), /首帧/);
  // Dynamic chunk rotation must still patch via structural anchor matching.
  assert.equal(patchFirstPaint('shared-99-Rotated.js', latestSource), latestPrimed);
  assert.deepEqual(await render(current, 'fr-FR', 'armed', web), ['fr-FR', 1]);
  assert.equal(patchFirstPaint(currentFile, current), current);
  assert.throws(() => patchFirstPaint(currentFile, firstTrySource.replace('firstTry,r', 'other,r')), /首帧/);
  const patched = patchFirstPaint(bootstrapFile, source);
  assert.deepEqual(await render(source, 'zh-CN', 'armed'), ['New session', 0]);
  for (const gate of ['armed', 'signed_out', 'off_route']) {
    assert.deepEqual(await render(patched, 'zh-CN', gate), ['新建会话', 1]);
    const cold = { url: 'app://localhost/epitaxy?coldLaunch=1', hidden: true };
    assert.deepEqual(await render(patched, 'zh-CN', gate, cold), ['新建会话', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, desktop: false }), ['新建会话', 1]);
    // A real cold launch needed ~650 ms after the render gate was entered.
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, elapsed: 650 }), ['新建会话', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, elapsed: 2000 }), ['New session', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, prerendering: true }), ['New session', 1]);
    assert.deepEqual(await render(patched, 'en-US', gate, cold), ['New session', 0]);
  }
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', { desktop: false, url: 'https://localhost/' }), ['New session', 0]);
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', {fail:true}), ['New session', 1]);
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', {desktop:false}), ['New session', 0]);
  for (const locale of ['en-US', 'fr-FR']) {
    assert.deepEqual(await render(patched, locale, 'armed'), ['New session', 0]);
  }
  const preload = {locale:'fr-FR', responses:{base:Promise.resolve(), dynamic:Promise.resolve()}};
  assert.deepEqual(await render(patched, 'fr-FR', 'armed', {preload}), ['fr-FR', 1]);
  assert.deepEqual(await render(patched, 'fr-FR', 'armed', {preload, elapsed: 500}), ['New session', 1]);
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', {url:'https://localhost/', elapsed:500}), ['New session', 1]);
  assert.equal(patchFirstPaint('unrelated.js', source), source);
  assert.equal(patchFirstPaint(bootstrapFile, patched), patched);
  assert.throws(() => patchFirstPaint(bootstrapFile, source.replace('armed', 'changed')), /首帧/);
  assert.throws(() => patchFirstPaint(bootstrapFile, source.replace('n+500', 'n+800')), /首帧/);
  console.log('PASS: desktop Chinese first paint, original preload, other locales and failed catalog');
})().catch(error => { console.error(error); process.exitCode = 1; });
