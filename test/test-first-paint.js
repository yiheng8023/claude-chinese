const assert = require('node:assert/strict');
const vm = require('node:vm');
const { patchFirstPaint, bootstrapFile } = require('../core/first-paint');

// Desktop skips the HTML preloader. Exercise the two points where the renderer
// used to return before fetching the catalog or waiting for its result.
const source = `
var zf=!1,hl,fg;
function DH(e){if(zf)return;zf=!0;let t=window.__I18N_CATALOG_PRELOAD__;if(!t?.responses||t.locale!==e)return;let n=D9(e);for(let e of[n.base,n.dynamic])if(!t.responses[e])return;hl=e;let r=[n.base,n.dynamic].map(e=>t.responses[e]),i=to(e),a={locale:e,promise:i,expected:r.length};fg=a;i.then(data=>a.data=data,()=>{})}
function VX(e){let t=fg;if(!t)return Promise.resolve();let n=performance.now();if(e!=="armed")return aQ(e,n,0),Promise.resolve();if(t.settled)return aQ("settled",n,0),Promise.resolve();if(document.prerendering===!0||document.visibilityState==="hidden")return aQ("hidden",n,0),Promise.resolve();let r=n+500;return performance.now()>=r?Promise.resolve():t.promise.catch(()=>{})}
`;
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
  vm.runInContext(code, context);
  context.DH(locale);
  context.DH(locale);
  await context.VX(gate);
  return [context.fg?.data ?? 'New session', calls];
}

(async () => {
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
