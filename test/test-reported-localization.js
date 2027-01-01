const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { patchJsFiles, packAsarSync, JS_LITERAL_PATCHES } = require('../core/patcher');
const { catalogPolicy, mergeTranslations, inlineIonTranslations } = require('../core/catalogs');
const { patchStatus } = require('../tools/native-translation');
const { auditInferenceHelp, resolveFixtureDocuments, extractHelpDocuments, exportedBindings } = require('../tools/audit-inference-help');
const zh = require('../dict/ion-zh-CN.json');
const shellZh = require('../dict/zh-CN.json');
const translatedDocs = require('../dict/long-docs-zh-CN.json');
const currentHelpFixture = require('./fixtures/inference-help-20.12914.0.json');
const currentUiFixture = require('./fixtures/desktop-ui-20.12914.0.json');
const currentPolicy = require('../dict/catalog-policy.json');

function protectedParts(text) {
  const blocks = [...text.matchAll(/```[^\n]*\n[\s\S]*?```/g)].map(m => m[0]);
  const rest = text.replace(/```[^\n]*\n[\s\S]*?```/g, '');
  return {
    blocks: blocks.sort(),
    code: [...rest.matchAll(/(?<!`)`([^`\n]+)`(?!`)/g)].map(m => m[1]).sort(),
    links: [...text.matchAll(/\]\(([^\s)]+)\)/g)].map(m => m[1]).sort()
  };
}

const labels = {
  // The same English label can be a button, a URL, a team member or an SSH helper.
  P7IvfLZO3K: '关联', JBWS0clugK: '链接', 'kZ9zS9m/Yp': '链接',
  GBnvl1JpeB: '智能体', lQmkhqZfXz: '子智能体', 'Q++yMMMjS/': '子智能体',
  '7p8+Ot40Ea': 'SSH 代理：拒绝签名', AGyys76zX7: '新会话的运行器池',
  GmBTGTbgGc: '使用额度', '2q+3iFQ8FP': '使用额度',
  jq4WKOmptI: '允许所有定时运行', xl3gXaj68s: '已暂缓，尚未送达',
  'e/4U0ncl0h': 'PIN 码', jwo1yfU8Tw: 'PIN 码', QNuHCRQprM: 'PIN 码',
  AJ2W7itqO2: '置顶', puLNUJezx6: '置顶', 'WATN+gDedS': '转发',
  b9eW0AZlJl: '打开产物', GebYkabqA7: '删除产物', '7tJmPLpUEM': '未命名产物',
  cXAlMRerxW: '定时任务', 'cc+3C6KB4m': '定时任务', dG8VrMkuAT: '定时任务',
  '81cjBVJqo9': '电子邮件', '7OGek7kK1B': '邮箱',
  '1ZiV0mGoCh': '此任务的浏览器', EtmEC06aQo: '正在等待其他实时画面关闭',
  IPGpvR8ww9: '允许 {email} 访问此文件夹？', FwGTDFcdvX: '部分更改未能保存。',
  gXFSFZlGVY: '在侧边栏显示', ghioPlDq4x: '已自动关闭', 'KmZGokg/4C': '已关闭',
  gtnMnydDY8: '先回退到此处，再发送编辑后的消息', jlXY1qCwxf: '回退到此处',
  xPrBeIYyem: '回退并发送',
  EcywJAdvxf: '回退并发送编辑后的消息？', 'o48+uwPSEx': '仅回退对话，文件保持原样。',
  D3idYvSLF9: '设置', dvr19kcO16: '配置第三方推理', lm0lb3nOJM: '我的 Claude',
  'fJNj3+uHty': '新建分区', vS5md8GpLr: '新建分区', '5xkWpa1rVR': '新建环境',
  YxxUA60sT0: '新建环境', bz16qO90l5: '新建环境', cLjxg1Jvsh: '新建环境',
  HWE0OVebZ5: '文件夹', q1Cd7mwNKK: '分区', rOZptgrtp0: '工作区', K7kuIZkkhY: '环境',
  S6P7VPVyVT: '移至分区',
  'FbbFN8iQ9+': '将会话移至分区', 'j5P4C7qmjr': '要新建环境吗？', LXwSCn3BGu: '创建环境',
  'XAHe3+PZvG': '创建环境', 'AixPM9S/up': '新建文件夹', MHeS4mgvyP: '分组依据',
  '64p+4x5FQf': '连接器', jFSXzjWZPj: '连接器', gbCKHa5HyY: '技能',
  '/LaGrOfG+E': '筛选你的插件', a1uNOwOcPO: '暂无插件', Uti9bGkYCA: '由你创建',
  hjDOmypKyj: '添加或管理插件', EXoZxGhXPy: '管理插件', 'uY5OjtEg/e': '浏览插件',
  d9EjtbV4vG: '正在加载连接器工具', YaCA3LP3T4: '无法加载工具',
  YLsvuTNuQO: '更改未保存，{nameSaid} 仍处于启用状态。',
  'GYcpyyfcf+': '存储文件夹',
  u2ts2oC47Y: '受信任的文件夹', pwA1vWyDel: '搜索会话', Vk8gzCWEU9: '已于 {time} 压缩',
  'Fa9/R7HZD+': '简报', '3iyTdW9juF': '邮件分类', RdPldf0Fji: '系统健康检查',
  GlMj2BEvru: '问题分类', g3kQxNOL13: 'PR 审查摘要', KVaaV6V6h1: '依赖更新检查',
  neecnpXH1U: '起草发行说明', kLH2DJIS8k: '不稳定测试跟踪',
  lzbngN8i0l: '文件树位置', MmisWi8T3N: '在文件树中选择一个文件。', yKiRiVmLd5: '自动',
  DbN79DWvpd: '左侧', UfWUHzL0CF: '右侧', HIc5BpkJZP: '新建会话',
  IYqnbutkNe: '定时任务仅在电脑处于唤醒状态并联网时运行。',
  PC56sEVf9Z: '在日历中的每场会议前提供简短资料，涵盖与会者、背景和议程。',
  Jff654lhcV: '折叠所有文件夹', KR30GhQ0bY: '制表符宽度',
  'SM/PSyq5fS': '没有已展开的文件夹可供折叠。', '42YfXqKAm8': '新建侧边会话',
  '+YWOIDd3uX': '新建分区', 'GhCUil/yVV': '侧面板',
  'aj+qRIDVw2': '在此会话中防止电脑休眠', u8an7PeWN6: '终端（复制命令）',
  stSAN8ehvO: '创建产物后，它们会显示在这里。',
  '09snYUm2u1': '自动',
  Xgq3l5FCB8: '画笔', xZ87eA5X6R: '隐藏标注工具',
  '65lRW0A2LM': '问个简单问题', myljfhoK3X: '选择环境',
  '8DbsasU3Hw': '跳转到行', PTtw6MZuiL: '创建分区',
  '9WSR22vPgm': '保存为环境', fs9XMzW72m: '删除所有会话',
  '39dYTEejsL': '计划', WSsMvxMSFD: '移至会话下',
  '4bX1PIcQOm': '与界面一致', s6OueH6eJQ: '回复字体',
  'MzMg+gIepF': '默认 · {font}', ghSj3dz9nV: '系统',
  GzzPVMOYC7: '减少应用中的动效，或跟随系统设置。', wwA2NzN0nb: 'Unified Claude',
  Dbc6XaCcol: '定时任务', HN0DVKPD6z: '定时任务',
  'N/z7g7gYjM': '新建定时任务', Bfx4Tmj52M: '新建定时任务', gZvh4BnHgf: '暂无定时任务。',
  '/2UegjsIBr': '总结和后续建议', 'biG+krWPOa': '搜索文件夹…',
  '3Wav1LT0EM': '无法使用 SSH。模型提供商的端点在此计算机上，远程主机无法访问。',
  J5MyIE7Qp5: '会话不会使用你为 {name} 设置的值。',
  W90cZ2JcPO: '会话工具', dsFi2Ih7yW: '最近使用的文件夹',
  fz0z4cb6fQ: '套餐', 'P6EE/aQ7SS': 'Token 用量', ZON8uMn14w: '个 Token',
  JtSAKJndrf: '推理强度：{name}',
  nRbgeutU6i: '阻止用户和仓库 Claude Code 文件中的 MCP 服务器',
  ihmEl2gx2L: '允许屏幕主题',
  XPiJIxyAVt: '推荐',
  t8Fg0IL24d: '搜索文件夹和环境',
  b2iVyQo5P4: '搜索文件夹、仓库和环境',
  xYZgUhWJdg: '搜索仓库和环境',
  z3kcAZEZQo: '按{groupBy, select, model_tier {模型} other {产品}}统计的{granularity, select, weekly {每周} other {每日}} Token 用量',
  PfGCRh1viD: '{tokens} <unit>个输入与输出 Token</unit>',
  '/EH3gvo9SF': '产品',
  jkyhIID9Rw: '输入',
  HFfkQyiQSy: '这仅包含你在此设备上的用量。',
  'YASv+BUO8w': '高级',
  AIvzlmeIFj: '用 Claude 编辑',
  cqdeJELJ6i: '侧面板中的下一个标签页',
  'poFt3/vIzP': '侧面板中的上一个标签页',
  EQl029hPjC: '跳转到侧面板中的标签页',
  k5Th1CslJz: '消息格式',
  j76x5NLgGz: '格式化为行内代码',
  S4nAIOfogc: '格式化为代码块',
  'C+ONI7+aNC': '格式化为无序列表',
  wFLxQc44N1: '格式化为有序列表',
  jdR63lm4QP: '为所选内容添加删除线',
  'kJm5R/RPVz': '浏览器',
  jdbsrn6c9o: '{count, plural, other {# 个会话}}'
};
for (const [id, text] of Object.entries(labels)) assert.equal(zh[id], text, `Reported UI label ${id}`);
assert.equal(zh['6eMQjpT3Y9'], 'AWS Bearer 令牌');
assert.match(zh.mAOE6azN2i, /客户端密钥/);
assert.match(zh['82D3DwwJ3k'], /键名.*api_key\[\].*502/);
for (const id of ['nkOqwyf3My', 'hIN2NIHRsS', 'R8n594RwU7']) {
  assert(zh[id].includes('“' + zh.jq4WKOmptI + '”'), 'Scheduled task grant label drifted in ' + id);
}
// A structurally valid ICU expression can still show English inside a branch.
const { parse: parseIcu, TYPE } = require('@formatjs/icu-messageformat-parser');
const frequency = { daily: '每日', weekly: '每周', monthly: '每月', other: '' };
for (const [id, expected] of Object.entries({
  SZgI2LoEVd: '正在读取 # 个文件…', fy9BG3dE9F: '# 个文件',
  tzih3Xv0dl: '# 条规则',
  '+kt/K7MgfU': frequency, F9EkAURhIN: frequency, PP5Xl6ojvp: frequency,
})) {
  const { options } = parseIcu(zh[id]).find(node => node.options);
  const labelsByCase = Object.fromEntries(Object.entries(options).map(([key, option]) => [key,
    option.value.map(node => {
      if (node.type === TYPE.pound) return '#';
      if (node.type === TYPE.argument) return '{' + node.value + '}';
      return node.value;
    }).join('')
  ]));
  assert.deepEqual(labelsByCase, typeof expected === 'string' ? { one: expected, other: expected } : expected, id);
}
// Both the original captions and upstream translations come from the reviewed Windows shell.
const nativeSource = { fAfGa5kWf6: 'New Code Window', jiNGTkwKN8: 'Can’t open {host}',
  'X1Mdz+moJM': 'Reset Window Position', 'ltL+qSk7Rn': 'The server sent an empty page' };
const nativeLabels = { fAfGa5kWf6: '新建 Code 窗口', jiNGTkwKN8: '无法打开 {host}',
  'X1Mdz+moJM': '重置窗口位置', 'ltL+qSk7Rn': '服务器返回了空白页面' };
const nativeBase = require('../core/shell-locale').shellWithNativeFallback(nativeSource, nativeLabels, shellZh);
assert.deepEqual(nativeBase, nativeLabels);
for (const id of Object.keys(nativeLabels)) assert(!Object.hasOwn(shellZh, id), id);
assert.equal(zh['PSqc+fDHA7'], `${zh.ghioPlDq4x} · {reason}`);
assert(zh.JTZVDHtXfD.includes(`“${zh.RHEKezBvK7}”`));
assert(zh['7++lCFayNC'].includes(`“${zh.SglOFFr414}”`));
assert(zh.puCVBxU7hn.includes(`“${zh.O3AYBjYC3g}”`));
assert.equal(shellZh.jO7VoK4TtU, zh['42YfXqKAm8'], 'Native and renderer side chat actions');
assert.equal(zh.dvr19kcO16, '配置第三方推理');
assert.match(zh.EUNG8kCIO9, /<aupLink>Anthropic 使用规范<\/aupLink>/);
assert.match(zh.gMyEweCG72, /<link>插件<\/link>/);
assert.match(zh['0sOiYMHfZ/'], /不会自动添加到新会话/);
assert.match(zh['sI8m4VnN/q'], /<b>[^<]+<\/b> <meta>\{group\}<\/meta> <b>[^<]+\{name\}<\/b>/);
assert.match(zh['5I0K4hnYve'], /危险命令.*无需询问/);
for (const id of ['c5iGGebNhg', 'jxo2Hzkmkc', 'nTUfXdTF9h', 'Rq5R0U6psI',
  'L5fSntp2ig', 'gtm9a/tT6v', 'KvFk8QuGe7', 'uj+aroeUVk', '5JbTL6LpVU', 'Lnbw3pq+rU', 'gKO8vMZH0A', 'drxqOcB89Y']) {
  assert.match(zh[id], /\p{Script=Han}/u, `Permission or template description ${id}`);
}
assert(zh.ZbjF00UhIF.includes(`「${zh['aj+qRIDVw2']}」`), 'The archive tooltip names the current keep-awake menu item');
assert.equal(shellZh.bJNGCgGcoz, '若要在终端中重新打开，请运行 claude --resume。');
assert.equal(zh.viBd1jyCe2, '已请求提高用量上限');
assert.equal(zh['3/wF0Go5Hm'], '斜杠命令', 'The command menu translates its label');
assert.equal(zh.QrY1V2v3Ut, 'Shell 命令仅在本地会话中可用。');
assert.match(zh.FrCOMVagcZ, /(?:^|\s)\/fork\b/, 'The command help preserves the /fork spelling');
assert.match(zh['8Ay0x6KYWg'], /\/auto-mode-setup\b/, 'Auto mode setup keeps the command spelling');
assert.equal(zh.OHBd9phuGo, '已归档');
assert.equal(zh.qSMN007JE4, '全部');
assert.equal(zh['CZffe+47ba'], '不限时间');
assert.equal(zh['1gYjWQ/LxN'], '页面加载后即可最小化。');
assert.equal(zh['Lbrx/FOelI'], '休眠');
assert.equal(zh['3RTPOl/2lY'], 'settings.json');

assert.equal(zh.WSsMvxMSFD, '移至会话下');
assert.equal(zh['7xQcYMI7wE'], '下一个待处理会话');
assert.equal(zh.DAwBVhLq3m, zh['7xQcYMI7wE'], 'The Go menu and the command palette use the same waiting-session label');
assert.equal(zh['356GNzCez5'], '已提交并推送');
assert.equal(zh.vyvqc1MiRx, '{n, plural, one {一条命令} other {# 条命令}}');
assert.equal(zh['3YU0ZXVcGh'], '以预览方式打开 HTML');
assert.equal(zh['i55h/Y/63q'], '{meta}（{n, plural, other {# 项被阻止}}）');

assert.equal(zh['FUvHAfJy+j'], '会话侧栏');
assert.equal(require('../dict/dynamic-zh-CN.json').XPiJIxyAVt, '推荐');
// Both clients reuse the billing key in the permissions editor. Only that
// option should point to the active permission-mode label.
const planOptions = require('../dict/scoped-ui-zh-CN.json').filter(row => row.english === 'Plan');
assert.equal(planOptions.length, 1);
{
  const snapshot = currentUiFixture;
  const option = planOptions.find(row => snapshot.sourceFiles.some(file => file.file === row.file));
  assert.match(option.before, /acceptEdits:.*plan:.*"fz0z4cb6fQ"/);
  const id = option.after.match(/plan:.*id:"([^"]+)"/)[1];
  assert.equal(snapshot.messages[id]?.english, 'Plan');
  assert.equal(zh[id], option.translation);
  assert.equal(zh[id], '计划');
}
assert.equal(zh['kyB55d7T/7'], '自动接受所有文件编辑');
assert.equal(zh.nERxT6kz8p, '“{scope}”中没有搜索结果');
assert.equal(zh['55ZF/CtqvD'], '全部快捷键');
assert.equal(zh['9R/sCdkMme'], '使用设置中的默认值');
assert.equal(zh['3FK+lOD9BG'], '显示或隐藏侧面板');
assert.match(zh.BPZPzLqtYN, /移除站点后，Claude 下次.*再次询问。$/);
assert.equal(zh['aOqECrvF/X'], '设置 Claude 执行在线任务时使用的浏览器。');
assert.match(zh['7JFpUVUscb'], /定时消息.*任务已关闭/);
assert.match(zh.PPwPZtYGY6, /定时任务已暂停.*重新开启/);
assert.match(zh.UolmJx7cC1, /云端运行.*电脑离线.*照常运行/);
assert.equal(shellZh['oUpZT/Xo6m'], zh.cs7k13knl5);
assert.equal(zh.DWFSm0BP3m, '模型提供商拒绝了请求');
assert.match(zh.ZxzEvrxXvt, /切换权限模式超时/);
assert.match(zh.UQwOg45U6C, /wsl --shutdown.*停止正在运行的所有发行版/);
assert.match(zh.OtlpCollectorAuthNoBearer, /请求头辅助脚本/);

// Filter the shared dictionaries by this platform's catalog and verified JS-only IDs.
assert.equal(currentPolicy.clientVersion, currentHelpFixture.clientVersion);
assert.equal(currentPolicy.clientVersion, currentUiFixture.clientVersion);
{
  const { shell, ion } = currentPolicy;
  for (const os of ['win32', 'linux']) {
    assert.deepEqual(catalogPolicy('shell', shell.headerSha256[os]), shell);
    const active = catalogPolicy('ion', ion.headerSha256[os]);
    assert.deepEqual(active.extraIds, os === 'win32' ? [...ion.extraIds, ...ion.win32ExtraIds] : ion.extraIds);
    assert.equal(new Set(active.extraIds).size, active.extraIds.length);
    const inline = inlineIonTranslations([], zh, active);
    const shipped = inlineIonTranslations(ion.win32ExtraIds, zh, active);
    for (const id of ion.win32ExtraIds) {
      assert.equal(Object.hasOwn(inline, id), os === 'win32', id);
      assert.equal(shipped[id], zh[id], id);
    }
    assert.deepEqual(catalogPolicy('ion', shell.headerSha256[os]), {});
  }
  for (const id of [...ion.extraIds, ...ion.win32ExtraIds, ...shell.extraIds]) assert(zh[id]?.trim(), id);
  const merged = mergeTranslations({ title: 'Title' }, { title: '标题', stale: '历史' }, shell.extraIds, zh);
  assert.deepEqual(Object.keys(merged).sort(), ['title', ...shell.extraIds].sort());
  assert.equal(merged.title, '标题');
  assert.equal(merged.OtlpCollectorAuthNoBearer, zh.OtlpCollectorAuthNoBearer);
}
assert.deepEqual(catalogPolicy('ion', 'different-header'), {});
assert.deepEqual(mergeTranslations({ x: 'X' }, { y: 'Y' }, []), { x: 'X' });

// Identical captions can describe unrelated actions. Keep the meaning at each use site.
for (const [id, expected] of Object.entries({
  'USCMzD6r9q': '验证码', '0Aa0N5O99r': '代码', 'BPoWPAUC+Q': 'Code',
  'ZvKSfJ21VM': '活动', '5/jIp5/m4F': '活动', 'DAKbNxXA+d': '活动',
  'tuJiA0ZNUD': '回复不佳', '7gPOUMZwkQ': '回复不佳', 'OSbNg+1qqF': '回复得好',
  'IYLPrk/B9n': '删除定时任务', 'KL/gQqGUU1': '创建定时任务', 'DPJjsItBww': '已安排',
  'UYlPDbWMZe': '添加插件市场', 'oS1PnsWkvn': '再显示 {count} 项',
  'gKUBp3yVGz': '已推荐连接器', '4lWgUGlrk4': '推荐连接器',
  'Iqtyoxfanf': '向上看', 'IHohSNm867': '查找'
})) assert.equal(zh[id], expected, id);
assert.equal(shellZh['sNotLv3TK+'], 'Code');
// Only compare shared messages with the same meaning. The desktop OS
// requirements, for example, name Cowork in one source and Claude's workspace in the other.
for (const id of [
  'kdoUubpNNW', '7lU62JULDn', 'ZJVy4R7mdx', 'Z0+Y9JZBAP', 'V79eYmgxZF', 'RaZ/cp/eey',
  'HoZQmASaw3', 'cA+mQH5u1i', 'Ilyg1edCS2', 'qvHiiashCY', 'wEUySq25ek', 'Bd9fUXrWP2'
]) {
  assert.ok(zh[id], id);
  assert.equal(shellZh[id], zh[id], id);
}
for (const [id, label] of Object.entries(require('../dict/dynamic-zh-CN.json'))) {
  assert.equal(label, zh[id], id);
}
assert.equal(zh['Zyu/cxL2/B'], '消耗使用额度');
assert.equal(zh.U0mtsR78v2, '中');
assert.match(zh['7BkU20KRFT'], /Claude 工作区/);
assert.match(shellZh['7BkU20KRFT'], /Cowork/);
assert.match(shellZh.wEUySq25ek, /产物.*Claude 或其他人/);
assert.match(zh.KbmCcquFST, /Read.*笔记/);
assert.match(zh.LMlAXDdG1A, /备注/);
assert.equal(zh['87i4d+zCuK'], '演讲者备注');
assert.match(zh['labln+DeAV'], /条笔记/);
assert.match(zh['0kfXGd+ONU'], /条备注/);
{
  const gated = require('../dict/gated-zh-CN.json');
  assert.equal(gated['secret:quq4n'], zh.KbmCcquFST);
  assert.match(gated['secret:cwpi27'], /条笔记/);
  assert.match(gated['secret:dp7usn'], /条备注/);
}
for (const id of ['11U+7vd072', 'UtHWsGH7mB', 'DXpxNGgcGH']) {
  assert.match(zh[id], /xhigh \{极高\} max \{最高\}/);
}
assert.match(zh['vAHPjJiPE6'], /claude:\/\/cowork\/shared-artifact\?uuid=/);
assert.match(zh.R35nsmOZCD, /\{artifact\}/);
assert.match(zh['Qvf+OsNqLp'], /artifacts \{产物\}/);

assert.equal(zh.DaNynPyNpH, 'Claude 文件类型');
assert.equal(currentUiFixture.requireSharedModules, true);
assert.match(zh['+wS7mj6Fua'], /仅输入.*切勿输入 PIN 码、密码或支付验证码/);
assert.match(zh['71AQFwFXTi'], /其他|另一个网站/);
assert.match(zh['z/7teU4+2c'], /能看到.*保持登录状态.*以您的身份操作/);
assert.match(zh['xBSnhqUd/J'], /=0 \{没有可删除的登录信息。.*无法撤销/);
assert.match(zh.PkGjvwHRs8, /仅收件邮箱/);
assert.match(zh.HbdDAwMMY9, /无法确定.*先检查已发送/);
assert.match(zh['2pqeRjDRRQ'], /mac \{Command\+Z\} other \{Ctrl\+Z\}/);
for (const [id, record] of Object.entries(currentUiFixture.messages)) {
  if (/\bin a minute or two\b/.test(record.english)) assert.match(zh[id], /一两分钟/, id);
  else if (/\bin a minute\b/.test(record.english)) assert.match(zh[id], /(?:1|一)\s*分钟/, id);
}
assert.equal(currentUiFixture.messages['dgh7u/rfl7'].english, 'Search');
assert.equal(zh['dgh7u/rfl7'], '搜索');
assert.equal(shellZh['675jx5G/tk'], '保存 {count, plural, other {# 个文件}}，共 {size}');
assert.equal(zh.bSwtKn04os, '创建产物');

// The current host supplies output styles as localized message IDs.
// Custom style names must never be rewritten by a generic menu patch.
for (const [id, english, label] of [
  ['7Aqe2/LqFL', 'Default', '默认'], ['fP3lpE6jZm', 'Concise', '简洁'],
  ['PU7g6ODOnN', 'Explanatory', '详尽'], ['8oYUR2OjUo', 'Learning', '启发'],
  ['UVxHtW9jAk', 'Proactive', '主动']
]) {
  assert.equal(currentUiFixture.messages[id].english, english);
  assert.equal(zh[id], label);
}
const customStyles = 'for(let s of[...options.builtIns,...options.customs]){let k=s.toLowerCase();s.length===0||seen.has(k)||(seen.add(k),out.push({value:s,label:s}))}';
for (const rule of JS_LITERAL_PATCHES) {
  assert.equal(customStyles.replace(rule.enPattern, rule.zhSnippet), customStyles, rule.id);
}

{
  const rule = JS_LITERAL_PATCHES.find(p => p.id === 'builtin-cowork-skills-zh-description');
  const named = 'async function c9(){return a?.getSupportedCommands?(await a.getSupportedCommands()).filter(mu):[]}function mu(e){return e.scope==="cowork"}';
  const localized = named.replace(rule.enPattern, rule.zhSnippet);
  assert.notEqual(localized, named);
  assert.equal(localized.replace(rule.zhPattern, rule.restoreEn), named);
  for (const other of [named.replace('"cowork"', '"code"'), named.replace('filter(mu)', 'filter(other)')]) {
    assert.equal(other.replace(rule.enPattern, rule.zhSnippet), other);
  }
  for (const predicate of ['e=>e.scope==="cowork"', '_item7=>_item7.scope==="cowork"']) {
    const source = '(await a.getSupportedCommands()).filter(' + predicate + ')';
    const patched = source.replace(rule.enPattern, rule.zhSnippet);
    assert.notEqual(patched, source);
    assert.equal(patched.replace(rule.enPattern, rule.zhSnippet), patched);
    assert.equal(patched.replace(rule.zhPattern, rule.restoreEn), source);
    const render = vm.runInNewContext('items => items' + patched.slice(source.length));
    const command = { name: 'setup-claude', scope: 'cowork', description: 'not available' };
    const untouched = [
      { ...command, scope: 'local' }, { ...command, scope: undefined },
      { ...command, name: 'constructor' }, { ...command, name: '__proto__' },
      { ...command, name: 'unknown' }, { ...command, name: ['context'] }
    ];
    assert.match(render([command])[0].description, /组织策略不可用/);
    assert.match(render([{ ...command, name: 'context' }])[0].description, /上下文窗口/);
    assert.match(render([{ ...command, description: null }])[0].description, /安装匹配的插件/);
    render(untouched).forEach((item, index) => assert.equal(item, untouched[index]));
    assert.equal(command.description, 'not available');
  }
}

const skillPatch = JS_LITERAL_PATCHES.find(rule => rule.id === 'builtin-api-skills-zh-description');
for (const titleField of ['', '...e.display_name&&{title:e.display_name},', '...e.display_name&&{title:e.display_name},...e.display_name&&{displayName:e.display_name},']) {
  const original = 'function map(e){return{skillId:e.id,skillName:e.name,' + titleField +
    'skillDescription:e.description,creatorType:e.creator_type,updatedAt:e.updated_at}}';
  const localized = original.replace(skillPatch.enPattern, skillPatch.zhSnippet);
  assert.notEqual(localized, original);
  const map = vm.runInNewContext(localized + '; map');
  const skill = { id: 'docx', name: 'docx', display_name: 'My skill', description: 'custom' };
  assert.equal(map(skill).skillDescription, 'custom');
  assert.equal(map({ ...skill, name: 'constructor', creator_type: 'anthropic' }).skillDescription, 'custom');
  assert.match(map({ ...skill, creator_type: 'anthropic' }).skillDescription, /Word 文档/);
  assert.equal(map(skill).title, titleField ? skill.display_name : undefined);
  assert.equal(localized.replace(skillPatch.zhPattern, skillPatch.restoreEn), original);
}

const popoverSkillPatch = JS_LITERAL_PATCHES.find(rule => rule.id === 'builtin-popover-skills-zh-description');
assert.equal(popoverSkillPatch.files, undefined, 'Popover skill description patch must not hard-pin a chunk filename');
assert.equal(zh['3/hTzeFLXO'], '删除产物失败。');
assert.equal(zh.YZl5LT6OZn, '服务端自动模式检查');
{
  const original = 'function og(e,t){return e.skills.filter(OI).map(n=>{var r=Ky(n.name);return{label:r,description:n.description,onSelect:()=>t(gA(n.name,e.name),r,n.description,n.argumentHint)}})}';
  const localized = original.replace(popoverSkillPatch.enPattern, popoverSkillPatch.zhSnippet);
  assert.notEqual(localized, original);
  assert.equal(localized.replace(popoverSkillPatch.zhPattern, popoverSkillPatch.restoreEn), original);
  const picked = [];
  const og = vm.runInNewContext(localized + '; og', { OI: () => true, Ky: x => x, gA: (a, b) => b + ':' + a });
  const menu = p => og(p, (...args) => picked.push(args));
  // The current minifier reuses the plugin's variable for the inner skill.
  const listRule = JS_LITERAL_PATCHES.find(rule => rule.id === 'builtin-plugin-skills-zh-description');
  const list = 'function list(e){return e.skills.map(e=>({name:e.name,description:e.description,argumentHint:e.argumentHint,source:e.source}))}';
  const mapped = list.replace(listRule.enPattern, listRule.zhSnippet);
  assert.notEqual(mapped, list);
  assert.equal(mapped.replace(listRule.zhPattern, listRule.restoreEn), list);
  const render = vm.runInNewContext(mapped + '; list');
  const skills = ['frontend-design', 'docx', 'draft-design-system', 'custom-skill', 'constructor', 'toString', '__proto__']
    .map(name => ({ name, description: 'Original ' + name, argumentHint: 'arg' }));
  const official = { name: 'document-skills', marketplaceName: 'anthropic-agent-skills', marketplaceSourceVerified: true, skills };
  const marketplace = { ...official, marketplaceName: 'claude-plugins-official' };
  for (const plugin of [
    { name: 'local', skills }, { name: 'anthropic', skills },
    marketplace, { ...marketplace, author: 'Community' }, { ...official, marketplaceSourceVerified: 'false' },
    { ...official, marketplaceSourceVerified: false }, { ...official, marketplaceName: 'community' },
    { ...official, source: 'org' }, { ...official, skills: skills.map(s => ({ ...s, source: 'legacy-commands' })) }
  ]) {
    const rows = render(plugin);
    for (const items of [rows, menu(plugin), menu({ ...plugin, skills: rows })]) {
      assert.deepEqual(Array.from(items, r => r.description), skills.map(s => s.description));
    }
  }
  for (const rows of [render(official), menu(official), render({ ...marketplace, author: { name: 'Anthropic' } }),
    menu({ ...marketplace, author: 'Anthropic' })]) {
    assert.match(rows[0].description, /视觉设计指导/);
    assert.match(rows[1].description, /Word 文档/);
    assert.match(rows[2].description, /设计系统文件夹/);
    for (const row of rows.slice(3)) assert.equal(row.description, 'Original ' + (row.name ?? row.label));
  }
  menu(official)[0].onSelect();
  assert.deepEqual(picked[0], ['document-skills:frontend-design', 'frontend-design', 'Original frontend-design', 'arg']);
  const anchors = 'const labels=["managePlugins","browsePlugins","searchPlugins","skillCount"];';
  const source = anchors + original;
  const status = (...texts) => patchStatus(popoverSkillPatch, new Map(texts.map((text, i) => [i + '.js', text])));
  assert.equal(status(original, anchors), 'DRIFTED');
  assert.equal(status(source), 'MATCHED_UNPATCHED');
  assert.equal(status(anchors + localized), 'ACTIVE_PATCHED');
  assert.equal(status(source + original), 'DRIFTED');
  assert.equal(status(source, source), 'DRIFTED');
  assert.equal(status(source, anchors + localized), 'DRIFTED');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-popover-'));
  try {
    const file = path.join(dir, 'renamed.js'), other = path.join(dir, 'other.js');
    const patch = () => patchJsFiles(dir, { [popoverSkillPatch.id]: 0 });
    fs.writeFileSync(file, source + original);
    assert.match(patch().error, /builtin-popover-skills/);
    assert.equal(fs.readFileSync(file, 'utf8'), source + original);
    fs.writeFileSync(file, source);
    fs.writeFileSync(other, source);
    fs.writeFileSync(other + '.orig.bak', 'old version');
    assert.match(patch().error, /builtin-popover-skills/);
    for (const f of [file, other]) assert.equal(fs.readFileSync(f, 'utf8'), source);
    assert.equal(fs.readFileSync(other + '.orig.bak', 'utf8'), 'old version');
    assert.equal(fs.existsSync(file + '.orig.bak'), false);
    fs.writeFileSync(other, original);
    assert.equal(patch().error, null);
    assert.equal(fs.readFileSync(other, 'utf8'), original);
    assert.equal(fs.readFileSync(file, 'utf8'), anchors + localized);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}


// Distinguish the surface, not just the English word or message ID.
assert.equal(zh['6dmn4mbc3j'], '讨论串');
assert.equal(zh.rnKFq9xo1D, '评论串');
assert.equal(zh['7NpQ56ykH0'], 'Slack 消息串');
assert.equal(zh.AeUR6X2Uwi, 'Home');
assert.equal(zh.kuR8DDmFrt, '首页');
assert.equal(zh.vuCXR4HhzH, '贮藏变更');
assert.match(zh.hZKKnRZaSJ, /访问令牌/);
assert.equal(zh['7wJz7kSrLT'], '计划已被拒绝');
assert.equal(zh['l8FLLCol8X'], '取消订阅');
assert.equal(zh['53YYSHTW+6'], '取消订阅');
assert.equal(zh.cs7k13knl5, '套餐用量上限');
assert.match(zh['lQ/+JRSaMV'], /文件夹结构方案/);
assert.equal(zh['+MH0VdRCHz'], 'Claude');
assert.equal(zh.RfG2KsHAez, '计算机使用');
for (const id of ['OdFPpcwd5K', 'TysIKtwo3D', 'fqS8ksg3Cb', '9dZhdXBOnV', 'BSrCTSRGRk']) {
  assert(zh[id].includes(zh.RfG2KsHAez), id);
}
assert.match(zh['0svnMvrkUx'], /仍在等待批准.*未执行.*可能已执行/);
assert.match(zh.eFQ43ljdFt, /已发布.*无法发送给 Claude/);

{
  // Two minified wrapper functions can share a parameter name. Match each
  // body with its own callers, also when the text helper lives in an import.
  const schema = 'function helper(a,b){return{text:a,...b}} export{helper as t}';
  const imports = new Map([['./schema.js', exportedBindings(
    require('acorn').parse(schema, { ecmaVersion: 'latest', sourceType: 'module' }))]]);
  const result = extractHelpDocuments([
    'import{t as h}from"./schema.js"',
    'function first({help:e}){return{long:h(e)}}',
    'function second({help:e}){return{long:h(e)}}',
    'first({help:"First"});second({help:"Second"});second({})'
  ].join('\n'), imports);
  assert.equal(result.references, 2);
  assert.deepEqual(result.hashes, ['First', 'Second'].map(x => crypto.createHash('sha256').update(x).digest('hex')).sort());
  assert.equal(currentHelpFixture.helpReferences, 269);
  const retention = [
    'import{t as h}from"./schema.js"',
    'const policy=e=>h(`Keep: ${e}`), a=policy("pinned"), b=policy(`idle`)',
    'const setting={long:h("General")}'
  ].join(';');
  const scan = extractHelpDocuments(retention, imports);
  assert.equal(scan.references, 3);
  assert.deepEqual(scan.hashes, ['General', 'Keep: pinned', 'Keep: idle']
    .map(x => crypto.createHash('sha256').update(x).digest('hex')).sort());
  assert.throws(() => extractHelpDocuments(retention + ';policy(unknown)', imports), /无法静态求值/);
}
{
  // All anchors and the original or translated literal must occur in the
  // same declared module. Do not count a partial multi-module patch.
  const rule = { files: ['a.js', 'b.js'], anchors: ['feature'], enPattern: /Label/g, zhPattern: /标签/g };
  const chunks = new Map([['a.js', 'Label'], ['other.js', 'feature']]);
  assert.equal(patchStatus(rule, chunks), 'DRIFTED');
  chunks.set('a.js', 'feature Label');
  assert.equal(patchStatus(rule, chunks), 'MATCHED_UNPATCHED');
  chunks.set('b.js', 'feature 标签');
  assert.equal(patchStatus(rule, chunks), 'DRIFTED');
  chunks.set('a.js', 'feature 标签');
  assert.equal(patchStatus(rule, chunks), 'ACTIVE_PATCHED');
  assert.equal(patchStatus(rule, new Map([['other.js', 'feature Label']])), 'OUTSIDE_MODULE_SCOPE');
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-help-render-'));
assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
try {
  fs.writeFileSync(path.join(root, 'factory.js'), 'function _(e,t){return{text:e,...t}};globalThis.doc=_;');
  const result = patchJsFiles(root, Object.fromEntries(JS_LITERAL_PATCHES.map(p => [p.id, 0])));
  assert.equal(result.error, null);
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'factory.js'), 'utf8'), context);
  assert.equal(resolveFixtureDocuments(currentHelpFixture).length, 269);
  // 20.12914.0 reused these IDs with different permission and project scopes.
  const gatedZh = require('../dict/gated-zh-CN.json');
  assert.match(gatedZh['secret:1nxq9zh'], /任何对话或 Code 会话.*计划模式.*撤销/);
  assert.match(gatedZh['secret:nwsiqa'], /只读.*中断的回复不会自动继续/);
  assert.match(gatedZh['secret:zif8w9'], /互发消息/);
  assert.match(gatedZh['secret:xyxbo4'], /无法更改.*发送消息.*重试/);
  assert.match(gatedZh['secret:144ic2q'], /无法恢复.*本次会话.*子文件夹/);
  assert.equal(gatedZh['secret:7kp455'], '尚未推送的更改不会一并移入');
  assert.equal(zh['l8d/kqu5H9'], '近期触发记录');
  assert.match(zh.gbjODrs8YH, /除非.*下次运行前取消归档/);
  assert.match(zh.SeqjylVaE9, /整个会话.*文件内容和命令输出.*Anthropic.*无法撤回/);
  assert.match(shellZh.aWkjW9CA7y, /\{count, plural,.*# 项设置.*登录位置.*发送目标/);
  assert.equal(gatedZh['secret:hkc1yt'], '自动压缩阈值');
  assert.equal(gatedZh['secret:1bfqde1'], '自动');
  assert.equal(gatedZh['secret:z8lhaf'], '会立即压缩');
  for (const secretId of [
    'secret:rmpphu', 'secret:ov9oki', 'secret:13y1onp', 'secret:136drt4',
    'secret:1fo3bpl', 'secret:2hok7t', 'secret:nwmz3p', 'secret:1cgx1jn',
    'secret:nu5qu7', 'secret:uze0t6', 'secret:fefix7', 'secret:fieu20',
    'secret:vpclrp', 'secret:1dgy31v'
  ]) {
    assert(Object.hasOwn(gatedZh, secretId), `Missing gated translation: ${secretId}`);
    assert.match(gatedZh[secretId], /\p{Script=Han}/u, `Gated translation must contain Chinese: ${secretId}`);
  }
  const currentDocs = resolveFixtureDocuments(currentHelpFixture);
  const workspaceFoldersDoc = currentDocs.find(text => text.includes('`%OneDrive%`'));
  assert(workspaceFoldersDoc, 'Dynamic allowedWorkspaceFolders help doc must be included in active fixture');
  assert.match(translatedDocs[workspaceFoldersDoc], /\p{Script=Han}/u, 'allowedWorkspaceFolders help doc must be translated');
  for (const filterId of [
    '+U6ozcnv4r', '0wJ7N+noSq', '3eoQft8aze', '5knGgZnlRq', '8romu1MaJ9',
    'b5rB+5upcX', 'BvKoiIaFdJ', 'D7t8nvHp8w', 'G77BL4679r', 'JCuww4OJ/t',
    'k36uSwr4q5', 'OHBd9phuGo', 'qSMN007JE4', 'QTY4XrXcyt', 'u9D1Xen+Pf',
    'UvLihb5JBI', 'yqhs/ALTJm'
  ]) {
    assert(Object.hasOwn(zh, filterId), `Missing filter menu translation: ${filterId}`);
    assert.match(zh[filterId], /\p{Script=Han}/u, `Filter menu translation must contain Chinese: ${filterId}`);
  }
  // These are the Chat / Artifact source badges on a snippet, not product tabs.
  assert.equal(zh.WTrOy36sdu, '对话');
  assert.equal(zh.PpIQsaWAR2, '产物');
  // Polysemy, tense/POS, and product-name regression assertions
  assert.equal(zh['3P8wOH+Rs0'], '卷轴');
  assert.equal(zh['Q15p+Pl+Ec'], '滚动');
  assert.equal(zh['1nMdA72zn0'], '标签页');
  assert.equal(zh['sGY+lEwp+R'], 'Tab');
  assert.equal(zh['OKCO6f+CVW'], '附加');
  assert.equal(zh['94EBYJJHoA'], '添加附件');
  assert.equal(zh['e8LAonb4VK'], '当前步骤');
  assert.equal(zh['OSOBZUUrbG'], '联系人');
  assert.equal(zh['DAKbNxXA+d'], '活动');
  assert.equal(zh['5AwWZZz2hn'], '设置');
  assert.equal(zh['71ERMHuO8x'], '套餐');
  assert(zh['vnUYqAoXNp'].includes('分叉') && zh['vnUYqAoXNp'].includes('分支') && !/\bbranch\b/i.test(zh['vnUYqAoXNp']));
  assert(zh['HcEINRuudH'].includes('产物') && !zh['HcEINRuudH'].includes('工件'));
  assert.equal(gatedZh['secret:2v80vh'], '已读取应用消息');
  assert.equal(gatedZh['secret:i3hpe5'], '读取应用消息');
  assert.equal(gatedZh['secret:1i165xb'], 'Design');
  assert.equal(gatedZh['secret:17tpzcf'], '设计');
  assert.equal(gatedZh['secret:1prgxi6'], '代码');
  assert.equal(gatedZh['secret:68176v'], '代码');
  assert.equal(gatedZh['secret:2hok7t'], '讨论串默认模型');
  assert.equal(gatedZh['secret:141v2ez'], '与 {count} 人共享');
  assert.equal(gatedZh['secret:v8kxo4'], '使用协调器的项目暂不支持共享。');
  assert(gatedZh['secret:1ybsqyy'].includes('产物') && !gatedZh['secret:1ybsqyy'].includes('工件'));
  assert.equal(zh.bXVTuD9Pe4, '按键');
  assert.equal(zh['EcglP9ZtIw'], '密钥');
  assert.equal(zh.T1DTDIYyZA, '实时');
  assert.equal(zh['FAq+HlOlG7'], '实时');
  assert.equal(zh['IxbsWX4wj4'], '添加标头');
  assert.equal(zh['6hdzCPJQjt'], '请求头');
  assert.equal(zh['vUjsX7qaCx'], '页眉');

  const policy = catalogPolicy('ion', currentPolicy.ion.headerSha256.win32);
  assert.deepEqual(policy.activeHelpHashes, currentHelpFixture.documentHashes);

  const latestAssets = path.join(root, 'reviewed');
  fs.mkdirSync(latestAssets);
  const factory = path.join(latestAssets, 'factory.js');
  fs.writeFileSync(factory, 'function _(e,t){return{text:e,...t}};globalThis.docs=__ZH_DOCS__;');
  assert.equal(patchJsFiles(latestAssets, {}, { isAsarMode: true, activeHelp: policy.activeHelpHashes }).error, null);
  const latestContext = vm.createContext({});
  vm.runInContext(fs.readFileSync(factory, 'utf8'), latestContext);
  assert.deepEqual(Object.keys(latestContext.docs).sort(), resolveFixtureDocuments(currentHelpFixture).sort());

  for (const english of resolveFixtureDocuments(currentHelpFixture)) {
    assert(Object.hasOwn(translatedDocs, english), `Missing complete help body: ${english.split('\n')[0]}`);
    const translated = translatedDocs[english];
    assert(/\p{Script=Han}/u.test(translated), 'Help prose must be translated');
    assert(!/\*\*[^*\n]*[：。，；！？]\*\*(?=[\p{L}\p{N}])/u.test(translated), 'Punctuation at the end of bold Chinese labels needs a following space to render emphasis');
    assert(!/`[^`\n]+`[、，]`[^`\n]+`/u.test(translated), 'Code lists need separating whitespace so the help panel can wrap them');
    assert.deepEqual(protectedParts(translated), protectedParts(english), 'Code examples, configuration keys and documentation links must survive translation');
    const rendered = context.doc(english, { docsUrl: 'https://example.test/docs' });
    assert.equal(rendered.text, translated, 'Expanded help must render the complete current translation');
    assert.equal(rendered.docsUrl, 'https://example.test/docs');
  }

  const digest = value => crypto.createHash('sha256').update(value).digest('hex');
  const activeDocuments = new Set(currentPolicy.ion.activeHelpHashes);
  assert.deepEqual(new Set(Object.keys(translatedDocs).map(digest)), activeDocuments);
  const changedSource = path.join(root, 'changed-upstream');
  const resources = path.join(root, 'client', 'resources');
  const schema = path.join(changedSource, ...currentHelpFixture.sourceFiles[0].file.split('/'));
  fs.mkdirSync(path.dirname(schema), { recursive: true });
  fs.mkdirSync(resources, { recursive: true });
  fs.writeFileSync(schema, '// Upstream help changed after the recorded review.\n');
  packAsarSync(changedSource, path.join(resources, 'ion-dist.asar'));
  assert.throws(() => auditInferenceHelp({ resourcesPath: resources, version: '20.12914.1' }), /源码.*不一致/, 'Changed installed help must require a new review instead of passing an old snapshot');
  console.log('PASS: scoped labels, inference help, and platform policies match the reviewed catalogs');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
