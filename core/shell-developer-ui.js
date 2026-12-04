/** Route hard-coded developer menu and dialog text through the shell locale. */
const scopes = [
  [[['function hIc(){return{label:', 'async function _Ic('],
    ['function X2c(){return{label:', 'async function Q2c(']], {
    vm: 'Cowork VM', startVm: 'Start Cowork VM', stopVm: 'Stop Cowork VM',
    showDebugWindow: 'Show Debug Window', hideDebugWindow: 'Hide Debug Window',
    emulateSupport: 'Emulate Support', disableHostLoop: 'Force Disable Host Loop',
    realValues: 'None (real values)', oldApp: 'Desktop app too old (unavailable)',
    msixRequired: 'Requires MSIX installation (Windows)', enterpriseDisabled: 'Enterprise disabled',
    cloudOnly: 'Org runs Cowork in the cloud only', userDisabled: 'User disabled',
    noToggle: 'No UI toggle exists yet', unsupportedArch: 'Unsupported architecture',
    unsupportedOs: 'Unsupported OS version'
  }],
  [[['async function yIc(', 'async function bIc('],
    ['async function e4c(', 'async function t4c(']], {
    configTemplates: 'Configuration Templates', admxTemplate: 'ADMX Policy Template',
    profileManifest: 'Profile Manifest'
  }],
  [[['function dFo(){return hFo(', 'async function TFo('],
    ['function npc(){return opc(', 'async function _pc(']], {
    performanceTrace: 'Record Performance Trace', renderingTrace: 'Record Rendering Trace (rolling)',
    traceNotStarted: 'Trace not started', traceBusy: 'Another trace is running or saving. Try again once it has finished.',
    traceFailed: 'Trace failed', traceStartFailed: 'Could not start trace recording.',
    heapSnapshot: 'Write Main Process Heap Snapshot', heapSnapshotFailed: 'Heap snapshot failed',
    memoryTrace: 'Record Memory Trace (auto-stop)'
  }],
  [[['Hpo=()=>({label:', 'function Jpo(', 'Vpo'],
    ['Nko=()=>({label:', 'function zko(', 'Mko']], { inspector: 'Inspector' }, {
    mainDebugger: ['Enable Main Process Debugger (localhost:{port})', 'port'],
    inspectorActive: ['Inspector session is active. Open Chrome DevTools (chrome://inspect) in a browser of your choice, and add localhost:{port} under Configure.', 'port']
  }],
  [[['async function CFo()', 'function wFo()'],
    ['async function hpc()', 'function gpc()']], {}, {
    heapSnapshotError: ['Could not write heap snapshot: {error}', 'error']
  }]
];

function patchShellDeveloperUi(content) {
  const developerLabel = '({defaultMessage:"Developer",id:"0tZLEYF8mJ"})';
  const labelAt = content.indexOf(developerLabel);
  if (labelAt < 0 || content.indexOf(developerLabel, labelAt + developerLabel.length) >= 0) return content;
  const intl = content.slice(Math.max(0, labelAt - 80), labelAt).match(/[\w$]+\(\)\.formatMessage$/)?.[0];
  if (!intl) return content;

  for (const [versions, labels, templates = {}] of scopes) {
    const scope = versions.find(([start, end]) => content.includes(start) && content.includes(end));
    if (!scope) continue;
    const [start, end, port] = scope;
    const first = content.indexOf(start);
    if (first < 0 || content.indexOf(start, first + start.length) >= 0) continue;
    const last = content.indexOf(end, first + start.length);
    if (last < 0) continue;
    const block = content.slice(first, last);
    const edits = Object.entries(labels).map(([key, english]) => [JSON.stringify(english), key, english, '']);
    for (const [key, [english, name]] of Object.entries(templates)) {
      const expression = name === 'port' ? port : 'String(e)';
      const template = english.replace('{' + name + '}', '${' + expression + '}');
      edits.push(['`' + template + '`', key, english, ',{' + name + ':' + expression + '}']);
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
