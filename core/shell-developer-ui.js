/** Route hard-coded developer menu and dialog text through the shell locale. */
const scopes = [
  ['function hIc(){return{label:', 'async function _Ic(', {
    vm: 'Cowork VM', startVm: 'Start Cowork VM', stopVm: 'Stop Cowork VM',
    showDebugWindow: 'Show Debug Window', hideDebugWindow: 'Hide Debug Window',
    emulateSupport: 'Emulate Support', disableHostLoop: 'Force Disable Host Loop',
    realValues: 'None (real values)', oldApp: 'Desktop app too old (unavailable)',
    msixRequired: 'Requires MSIX installation (Windows)', enterpriseDisabled: 'Enterprise disabled',
    cloudOnly: 'Org runs Cowork in the cloud only', userDisabled: 'User disabled',
    noToggle: 'No UI toggle exists yet', unsupportedArch: 'Unsupported architecture',
    unsupportedOs: 'Unsupported OS version'
  }],
  ['async function yIc(', 'async function bIc(', {
    configTemplates: 'Configuration Templates', admxTemplate: 'ADMX Policy Template',
    profileManifest: 'Profile Manifest'
  }],
  ['function dFo(){return hFo(', 'async function TFo(', {
    performanceTrace: 'Record Performance Trace', renderingTrace: 'Record Rendering Trace (rolling)',
    traceNotStarted: 'Trace not started', traceBusy: 'Another trace is running or saving. Try again once it has finished.',
    traceFailed: 'Trace failed', traceStartFailed: 'Could not start trace recording.',
    heapSnapshot: 'Write Main Process Heap Snapshot', heapSnapshotFailed: 'Heap snapshot failed',
    memoryTrace: 'Record Memory Trace (auto-stop)'
  }],
  ['Hpo=()=>({label:', 'function Jpo(', { inspector: 'Inspector' }, {
    mainDebugger: ['Enable Main Process Debugger (localhost:${Vpo})', { port: 'Vpo' }],
    inspectorActive: ['Inspector session is active. Open Chrome DevTools (chrome://inspect) in a browser of your choice, and add localhost:${Vpo} under Configure.', { port: 'Vpo' }]
  }],
  ['async function CFo()', 'function wFo()', {}, {
    heapSnapshotError: ['Could not write heap snapshot: ${String(e)}', { error: 'String(e)' }]
  }]
];

function patchShellDeveloperUi(content) {
  const developerLabel = '({defaultMessage:"Developer",id:"0tZLEYF8mJ"})';
  const labelAt = content.indexOf(developerLabel);
  if (labelAt < 0 || content.indexOf(developerLabel, labelAt + developerLabel.length) >= 0) return content;
  const intl = content.slice(Math.max(0, labelAt - 80), labelAt).match(/[\w$]+\(\)\.formatMessage$/)?.[0];
  if (!intl) return content;

  for (const [start, end, labels, templates = {}] of scopes) {
    const first = content.indexOf(start);
    if (first < 0 || content.indexOf(start, first + start.length) >= 0) continue;
    const last = content.indexOf(end, first + start.length);
    if (last < 0) continue;
    const block = content.slice(first, last);
    const edits = Object.entries(labels).map(([key, english]) => [JSON.stringify(english), key, english, '']);
    for (const [key, [template, variables]] of Object.entries(templates)) {
      const values = Object.entries(variables);
      let english = template;
      for (const [name, expression] of values) english = english.replace('${' + expression + '}', '{' + name + '}');
      edits.push(['`' + template + '`', key, english, ',{' + values.map(([name, expression]) => name + ':' + expression).join(',') + '}']);
    }
    if (edits.some(([literal, key]) => block.includes(`id:"claudeChinese.dev.${key}"`) || block.split(literal).length !== 2)) continue;
    const translated = edits.reduce((text, [literal, key, english, values]) => {
      const descriptor = `{defaultMessage:${JSON.stringify(english)},id:"claudeChinese.dev.${key}"}`;
      return text.replace(literal, () => `${intl}(${descriptor}${values})`);
    }, block);
    content = content.slice(0, first) + translated + content.slice(last);
  }
  return content;
}

module.exports = { patchShellDeveloperUi };
