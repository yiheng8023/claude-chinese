const assert = require('node:assert/strict');
const vm = require('node:vm');
const {
  patchFirstPaint,
  patchGatedLocaleFallback,
  restoreGatedLocaleFallback,
  hasPatchedGatedLocaleFallback,
  bootstrapFiles
} = require('../core/first-paint');

// Desktop skips the HTML preloader. Exercise the two points where the renderer
// used to return before fetching the catalog or waiting for its result.
const source = "var eL=false,v3=()=>true;var zf=!1,GE,fg;function DH(e){if(zf)return;zf=!0;let t=window.__I18N_CATALOG_PRELOAD__;if(!t?.responses||t.locale!==e)return;let n=D9(e),r=t.words?Promise.resolve():t.responses[n.base],i=t.responses[n.dynamic];if(!r||!i)return;GE=e;let a=oC(e),o={locale:e,promise:a,firstTry:Promise.all([r,i,a.then(e=>{o.data=e})]).then(()=>\"seeded\",()=>\"failed\")};fg=o}async function VX(e){if(!fg)return;let t=performance.now(),n=e,r=(e===\"armed\"||!eL&&v3(fg.locale)!==void 0?500:0)+(window.__I18N_CATALOG_PRELOAD__?.heldMs??0);r&&(n=fg.data?\"settled\":document.visibilityState===\"hidden\"?\"hidden\":await wP(fg.firstTry,r,\"cap\")),performance.measure?.(\"i18n:catalog_gate\",{start:t,detail:{outcome:n}})}";

async function render(code, locale, gate, { desktop = true, preload, fail, url, hidden, prerendering, elapsed = 0 } = {}) {
  const window = { claudeAppBindings: desktop ? {} : undefined, __I18N_CATALOG_PRELOAD__: preload,
    location: url && new URL(url) };
  const document = { visibilityState: hidden ? 'hidden' : 'visible', prerendering };
  let calls = 0;
  let now = 0;
  const context = vm.createContext({ window, document, performance: { now: () => (now += elapsed) }, D9: () => ({base:'base', dynamic:'dynamic'}),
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
  const file = bootstrapFiles.get('20.12914.0');
  assert.equal(file, 'shared-32-DluG1NKo.js');
  const patched = patchFirstPaint(file, source);
  const cold = { url: 'app://localhost/epitaxy?coldLaunch=1', hidden: true, elapsed: 650 };
  assert.deepEqual(await render(source, 'zh-CN', 'armed', cold), ['New session', 0]);
  for (const gate of ['armed', 'signed_out', 'off_route']) {
    assert.deepEqual(await render(patched, 'zh-CN', gate, cold), ['新建会话', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, desktop: false }), ['新建会话', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, elapsed: 2000 }), ['New session', 1]);
    assert.deepEqual(await render(patched, 'zh-CN', gate, { ...cold, prerendering: true }), ['New session', 1]);
    assert.deepEqual(await render(patched, 'en-US', gate, cold), ['New session', 0]);
  }
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', { ...cold, fail: true }), ['New session', 1]);
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', { url: 'https://localhost/' }), ['New session', 0]);
  assert.deepEqual(await render(patched, 'zh-CN', 'armed', { url: 'app://other/' }), ['New session', 0]);
  const web = { preload: { locale: 'fr-FR', responses: { base: {}, dynamic: {} }, heldMs: 100 }, elapsed: 550 };
  const cached = { ...web, preload: { ...web.preload, words: {}, responses: { dynamic: {} } } };
  assert.deepEqual(await render(patched, 'fr-FR', 'off_route', cached), ['fr-FR', 1]);
  assert.deepEqual(await render(patched, 'fr-FR', 'armed', web), ['fr-FR', 1]);
  assert.deepEqual(await render(patched, 'fr-FR', 'armed', { ...web, elapsed: 600 }), ['New session', 1]);
  // A rotated filename and minifier symbols do not change the contract.
  const rotated = source.replaceAll('oC', 'r_').replaceAll('fg', 'Q2');
  const next = patchFirstPaint('shared-99-Rotated.js', rotated);
  assert.equal(next.replaceAll('r_', 'oC').replaceAll('Q2', 'fg'), patched);
  assert.equal(patchFirstPaint(file, patched), patched);
  assert.equal(patchFirstPaint('unrelated.js', 'other()'), 'other()');
  assert.throws(() => patchFirstPaint(file, 'other()'), /首帧/);
  assert.throws(() => patchFirstPaint(file, source.replace('firstTry,r', 'other,r')), /首帧/);
  assert.throws(() => patchFirstPaint(file, source + source), /首帧/);

  // Gated catalog locale comparator must accept en-US fallback for zh-CN without relaxing other locales.
  const variants = [
    {
      label: '20.12914.0',
      source:
        'var Nh=["en-US","de-DE","ja-JP","zh-CN"];function ndk(e){return Nh.includes(e)}' +
        'function cG(){return!0}function _R(e,t){return e===t||!ndk(t)&&e==="en-US"}' +
        'function pjq(e,t,n,r){return e!==void 0&&n===r&&_R(e.locale,t)&&cG(e)?e:void 0}',
      cmp: '_R',
      gate: 'pjq'
    }
  ];
  const runGatedScenario = (code, cmp, gate, { publicData, gatedMessages, fetchLocale, targetLocale, liveMessagesLocale }) => {
    const ctx = vm.createContext({});
    vm.runInContext(code, ctx);
    const r = ctx[gate](gatedMessages, fetchLocale, 'org-1', 'org-1');
    const y = !!publicData;
    const b = !!r;
    const x = y;
    const S = b || !gatedMessages;
    const C = x && S;
    if ((!x && !S) || (targetLocale && targetLocale !== liveMessagesLocale && !(y && S))) {
      return { result: null, cmpMatched: ctx[cmp](gatedMessages.locale, fetchLocale) };
    }
    return {
      result: { locale: C ? fetchLocale : undefined, gatedApplied: b, publicApplied: y },
      cmpMatched: ctx[cmp](gatedMessages.locale, fetchLocale)
    };
  };
  for (const v of variants) {
    assert.equal(hasPatchedGatedLocaleFallback(v.source), false, v.label);
    const deadlocked = runGatedScenario(v.source, v.cmp, v.gate, {
      publicData: { k: '中文' },
      gatedMessages: { locale: 'en-US' },
      fetchLocale: 'zh-CN',
      targetLocale: 'zh-CN',
      liveMessagesLocale: 'en-US'
    });
    assert.equal(deadlocked.result, null, `${v.label} unpatched must reproduce deadlock`);
    assert.equal(deadlocked.cmpMatched, false, `${v.label} unpatched comparator rejects en-US for zh-CN`);

    const secondLaunchDeadlock = runGatedScenario(v.source, v.cmp, v.gate, {
      publicData: { k: '中文' },
      gatedMessages: { locale: 'en-US' },
      fetchLocale: 'zh-CN',
      targetLocale: null,
      liveMessagesLocale: null
    });
    assert.deepEqual(secondLaunchDeadlock.result, { locale: undefined, gatedApplied: false, publicApplied: true });

    const patchedGated = patchGatedLocaleFallback(v.source);
    assert.notEqual(patchedGated, v.source, `${v.label} must be patched`);
    assert.equal(hasPatchedGatedLocaleFallback(patchedGated), true, `${v.label} marker detected`);
    assert.equal(patchGatedLocaleFallback(patchedGated), patchedGated, `${v.label} idempotent`);
    assert.equal(restoreGatedLocaleFallback(patchedGated), v.source, `${v.label} reversible`);

    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: '中文' },
        gatedMessages: { locale: 'en-US' },
        fetchLocale: 'zh-CN',
        targetLocale: 'zh-CN',
        liveMessagesLocale: 'en-US'
      }),
      { result: { locale: 'zh-CN', gatedApplied: true, publicApplied: true }, cmpMatched: true }
    );
    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: '中文' },
        gatedMessages: { locale: 'zh-CN' },
        fetchLocale: 'zh-CN',
        targetLocale: 'zh-CN',
        liveMessagesLocale: 'en-US'
      }),
      { result: { locale: 'zh-CN', gatedApplied: true, publicApplied: true }, cmpMatched: true }
    );
    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: '中文' },
        gatedMessages: { locale: 'en-US' },
        fetchLocale: 'zh-CN',
        targetLocale: null,
        liveMessagesLocale: null
      }),
      { result: { locale: 'zh-CN', gatedApplied: true, publicApplied: true }, cmpMatched: true }
    );
    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: '中文' },
        gatedMessages: { locale: 'zh-CN' },
        fetchLocale: 'zh-CN',
        targetLocale: null,
        liveMessagesLocale: null
      }),
      { result: { locale: 'zh-CN', gatedApplied: true, publicApplied: true }, cmpMatched: true }
    );
    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: '日本語' },
        gatedMessages: { locale: 'en-US' },
        fetchLocale: 'ja-JP',
        targetLocale: 'ja-JP',
        liveMessagesLocale: 'en-US'
      }),
      { result: null, cmpMatched: false }
    );
    assert.deepEqual(
      runGatedScenario(patchedGated, v.cmp, v.gate, {
        publicData: { k: 'English' },
        gatedMessages: { locale: 'zh-CN' },
        fetchLocale: 'en-US',
        targetLocale: 'en-US',
        liveMessagesLocale: 'zh-CN'
      }),
      { result: null, cmpMatched: false }
    );
  }
  const unrelatedJs = 'function f(a,b){return a===b||!ok(b)&&a==="en-US"}function g(){return 1}';
  assert.equal(patchGatedLocaleFallback(unrelatedJs), unrelatedJs);
  assert.equal(hasPatchedGatedLocaleFallback(unrelatedJs), false);
  assert.equal(restoreGatedLocaleFallback(unrelatedJs), unrelatedJs);

  console.log('PASS: desktop Chinese first paint, original preload, other locales and failed catalog');
})().catch(error => { console.error(error); process.exitCode = 1; });
