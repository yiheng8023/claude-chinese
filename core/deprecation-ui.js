// Only the display props are localized. Claude also serializes the original
// report for administrators, and uses the original paths as dismissal keys.
const dictionary = require('../dict/deprecation-zh-CN.json');
const file = 'assets/v1/ccee75a7a-1HYwbD0s.js';
const anchor = ['sendToHostManager', 'config-deprecation-list'];

// The desktop passes both YYYY-MM-DD deadlines and UTC instants. Preserve
// calendar dates verbatim and show timed deadlines in the original PT zone.
function noticeDate(iso) {
  // The older-SSH banner passes a separate, already formatted calendar date.
  // Keep its date distinct from the later connection deadline.
  const calendar = /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(iso);
  const timeZone = calendar || iso.length === 10 ? 'UTC' : 'America/Los_Angeles';
  const value = new Date(calendar ? iso + ' UTC' : iso);
  if (!Number.isFinite(value.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone }).format(value);
}

// This function is embedded at the render site. Keep all inputs explicit.
function noticeDetails(report, dictionary, date) {
  const { labels, effects } = dictionary;
  const label = value => Object.hasOwn(labels, value) ? labels[value] : value;
  function heading({ heading, supportEnds }) {
    if (heading === 'Deprecated with no end date') return '已弃用，尚未确定停用日期';
    const soon = /^Stops working soon after (.+)$/.exec(heading);
    if (soon) return '将在 ' + date(soon[1]) + ' 后不久停止支持';
    if (!supportEnds) return heading;
    if (heading.startsWith('Stops working as early as ')) return '最早于 ' + date(supportEnds) + ' 停止支持';
    const timed = /^(Stopped|Stops) working .+ \((.+ PT)\)$/.exec(heading);
    if (!timed) return heading;
    return (timed[1] === 'Stopped' ? '已于 ' : '将于 ') + date(supportEnds) + '（' + timed[2] + '）停止支持';
  }
  function consequence(text) {
    for (const [english, chinese] of Object.entries(effects)) {
      const suffix = english + '.';
      if (text === 'If it is still present after that, ' + suffix) return '届时若仍沿用此配置，' + chinese + '。';
      if (text === 'While it is present, ' + suffix) return '只要仍沿用此配置，' + chinese + '。';
      if (text === suffix[0].toUpperCase() + suffix.slice(1)) return chinese + '。';
      // Keep the host list byte-for-byte, even for names that look like labels.
      if (text.endsWith(': ' + suffix)) return text.slice(0, -suffix.length) + chinese + '。';
    }
    return text;
  }
  return {
    lang: 'zh-CN',
    serverAdvice: label(report.serverAdvice),
    groups: report.groups.map(group => ({
      ...group, heading: heading(group), source: label(group.source),
      items: group.items.map(item => ({
        ...item, path: label(item.path), use: label(item.use), consequence: consequence(item.consequence)
      }))
    }))
  };
}

const records = [
  {
    file, anchor, english: 'Configuration notice date', translation: '配置预警日期',
    before: 'time:_6(t),...v,...d',
    after: 'time:_6(t),...v,...(m.locale==="zh-CN"?{...d,date:(' + noticeDate + ')(d?.date??t)}:d)'
  },
  {
    file, anchor, english: 'Configuration notice details', translation: '配置预警详情',
    before: 'U=G1($,58,gl(j$,{groups:_.groups,serverAdvice:_.serverAdvice,headed:H}))',
    after: 'U=G1($,58,gl(j$,{...(m.locale==="zh-CN"?(' + noticeDetails + ')(_,' +
      JSON.stringify(dictionary) + ',' + noticeDate + '):{groups:_.groups,serverAdvice:_.serverAdvice}),headed:H}))'
  },
  {
    file, anchor, english: 'Configuration notice language', translation: '配置预警语言',
    before: 'lang:"en",dir:"ltr",className:"flex flex-col gap-4 py-2 text-body","data-testid":"config-deprecation-list"',
    after: 'lang:e.lang??"en",dir:"ltr",className:"flex flex-col gap-4 py-2 text-body","data-testid":"config-deprecation-list"'
  }
];

module.exports = { records };
