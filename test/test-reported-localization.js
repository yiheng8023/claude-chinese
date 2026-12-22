const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { patchJsFiles, packAsarSync, JS_LITERAL_PATCHES } = require('../core/patcher');
const { retiredTranslations, mergeTranslations, matchIonTranslations } = require('../core/catalogs');
const { hasNativeTranslation } = require('../tools/native-translation');
const { auditInferenceHelp, resolveFixtureDocuments } = require('../tools/audit-inference-help');
const zh = require('../dict/ion-zh-CN.json');
const translatedDocs = require('../dict/long-docs-zh-CN.json');
const fixture = require('./fixtures/inference-help-4.4212.json');
const currentFixture = require('./fixtures/inference-help-4.16336.json');
const latestFixture = require('./fixtures/inference-help-4.23118.json');
const v5Fixture = require('./fixtures/inference-help-5.1231.json');
const v5LatestFixture = require('./fixtures/inference-help-5.11492.json');
const v6Fixture = require('./fixtures/inference-help-6.6395.json');
const v628899Fixture = require('./fixtures/inference-help-6.28899.json');
const v1835363Fixture = require('./fixtures/inference-help-18.35363.0.json');
const v1857950Fixture = require('./fixtures/inference-help-18.57950.2.json');
const v19Fixtures = [require('./fixtures/inference-help-19.9903.0.json'), require('./fixtures/inference-help-19.9903.1.json')];
const retired = require('../dict/catalog-retirements.json').find(row => row.clientVersion === v1835363Fixture.clientVersion);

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
  yg7hCzm7lg: '在侧边栏显示', ghioPlDq4x: '已自动关闭', 'KmZGokg/4C': '已关闭',
  'vXX3bY6A/C': '先回退到此处，再发送编辑后的消息', jlXY1qCwxf: '回退到此处',
  'x+veFm1mg9': '发送时会回退到此处', xPrBeIYyem: '回退并发送',
  EcywJAdvxf: '回退并发送编辑后的消息？', 'o48+uwPSEx': '仅回退对话，文件保持原样。',
  D3idYvSLF9: '设置', dvr19kcO16: '配置第三方推理', lm0lb3nOJM: '我的 Claude',
  'fJNj3+uHty': '新建分区', vS5md8GpLr: '新建分区', '5xkWpa1rVR': '新建环境',
  YxxUA60sT0: '新建环境', bz16qO90l5: '新建环境', cLjxg1Jvsh: '新建环境',
  HWE0OVebZ5: '文件夹', q1Cd7mwNKK: '分区', rOZptgrtp0: '工作区', K7kuIZkkhY: '环境',
  'knT+SNLC/R': '移至文件夹', S6P7VPVyVT: '移至分区', mLyz7hxj2b: '将会话移至文件夹',
  'FbbFN8iQ9+': '将会话移至分区', 'j5P4C7qmjr': '要新建环境吗？', LXwSCn3BGu: '创建环境',
  'XAHe3+PZvG': '创建环境', 'CdNqolGBse': '新建文件夹', 'sMDUSpVWrd': '分组依据',
  '64p+4x5FQf': '连接器', jFSXzjWZPj: '连接器', gbCKHa5HyY: '技能',
  '/LaGrOfG+E': '筛选你的插件', a1uNOwOcPO: '暂无插件', Uti9bGkYCA: '由你创建',
  // The composer shows either a combined plugin action or separate management and browsing actions.
  hjDOmypKyj: '添加或管理插件', EXoZxGhXPy: '管理插件', 'uY5OjtEg/e': '浏览插件',
  d9EjtbV4vG: '正在加载连接器工具', YaCA3LP3T4: '无法加载工具',
  YLsvuTNuQO: '更改未保存，{nameSaid} 仍处于启用状态。',
  'GYcpyyfcf+': '存储文件夹',
  u2ts2oC47Y: '受信任的文件夹', pwA1vWyDel: '搜索会话', Vk8gzCWEU9: '已于 {time} 压缩',
  'Fa9/R7HZD+': '简报', '3iyTdW9juF': '邮件分类', RdPldf0Fji: '系统健康检查',
  GlMj2BEvru: '问题分类', g3kQxNOL13: 'PR 审查摘要', KVaaV6V6h1: '依赖更新检查',
  neecnpXH1U: '起草发行说明', kLH2DJIS8k: '不稳定测试跟踪',
  DajEsL0bgK: '文件树位置', MmisWi8T3N: '在文件树中选择一个文件。', yKiRiVmLd5: '自动',
  DbN79DWvpd: '左侧', UfWUHzL0CF: '右侧', HIc5BpkJZP: '新建会话',
  IYqnbutkNe: '定时任务仅在电脑处于唤醒状态并联网时运行。',
  PC56sEVf9Z: '在日历中的每场会议前提供简短资料，涵盖与会者、背景和议程。',
  Jff654lhcV: '折叠所有文件夹', KR30GhQ0bY: '制表符宽度',
  'SM/PSyq5fS': '没有已展开的文件夹可供折叠。', '42YfXqKAm8': '新建侧边会话',
  '+YWOIDd3uX': '新建分区', yAKpn3XCPe: '侧面板',
  'aj+qRIDVw2': '在此会话中防止电脑休眠', u8an7PeWN6: '终端（复制命令）',
  stSAN8ehvO: '创建产物后，它们会显示在这里。', kL3sk2lqth: '自动压缩阈值',
  WuSMZ8CGlY: '自动', zvcsz7dzFQ: '会立即压缩',
  Xgq3l5FCB8: '画笔', xZ87eA5X6R: '隐藏标注工具',
  '65lRW0A2LM': '问个简单问题', myljfhoK3X: '选择环境',
  '8DbsasU3Hw': '跳转到行', PTtw6MZuiL: '创建分区',
  '9WSR22vPgm': '保存为环境', fs9XMzW72m: '删除所有会话',
  uXinBOnUV7: '计划', Q2QyZ42lOG: '移至会话下',
  '4bX1PIcQOm': '与界面一致', s6OueH6eJQ: '回复字体',
  'MzMg+gIepF': '默认 · {font}', ghSj3dz9nV: '系统',
  GzzPVMOYC7: '减少应用中的动效，或跟随系统设置。', wwA2NzN0nb: 'Unified Claude',
  Dbc6XaCcol: '定时任务', HN0DVKPD6z: '定时任务',
  ZTK8vIOPS5: '新建定时任务', 'nqu1699+6Q': '暂无定时任务。',
  '/2UegjsIBr': '总结和后续建议', 'biG+krWPOa': '搜索文件夹…',
  '3Wav1LT0EM': '无法使用 SSH。模型提供商的端点在此计算机上，远程主机无法访问。',
  J5MyIE7Qp5: '会话不会使用你为 {name} 设置的值。',
  'okFGaP/EGD': '部分会话未列出。要恢复其中一个，请在主机上的此文件夹中运行 <code>claude --resume</code>。',
  W90cZ2JcPO: '会话工具', dsFi2Ih7yW: '最近使用的文件夹',
  fz0z4cb6fQ: '套餐', 'P6EE/aQ7SS': 'Token 用量', ZON8uMn14w: '个 Token'
};
for (const [id, text] of Object.entries(labels)) assert.equal(zh[id], text, `Reported UI label ${id}`);
assert.equal(zh['PSqc+fDHA7'], `${zh.ghioPlDq4x} · {reason}`);
assert(zh.JTZVDHtXfD.includes(`“${zh.RHEKezBvK7}”`));
assert(zh['7++lCFayNC'].includes(`“${zh.SglOFFr414}”`));
assert(zh.puCVBxU7hn.includes(`“${zh.O3AYBjYC3g}”`));
for (const [id, english] of Object.entries({
  yg7hCzm7lg: 'Show in sidebar', ghioPlDq4x: 'Turned off automatically',
  'vXX3bY6A/C': 'Rewinds to here, then sends your edit'
})) {
  const review = require('./fixtures/desktop-ui-19.9903.1.json');
  assert.equal(review.messages[id].english, english);
  assert(review.sourceFiles.some(file => file.ids?.includes(id)), `Missing source module for ${english}`);
}
assert.equal(require('../dict/zh-CN.json').jO7VoK4TtU, zh['42YfXqKAm8'], 'Native and renderer side chat actions');
assert.equal(zh.dvr19kcO16, zh.on79ZcGd72, 'Setup opens the third-party inference configuration');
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
assert.equal(zh.qbSSn3IFFx, '已允许申请提高限额', 'Limit increase settings must not display a slash-command tooltip');
assert.equal(zh['3/wF0Go5Hm'], '斜杠命令', 'The command menu translates its label');
assert.equal(zh['SRfvtxpa+5'], '仅在本地会话中可用', 'Local-only command availability uses its own message');
assert.match(zh.z7VbR5tywS, /(?:^|\s)\/fork(?=\s|$)/, 'The command help preserves the /fork spelling');
assert.match(zh['8Ay0x6KYWg'], /\/auto-mode-setup\b/, 'Auto mode setup keeps the command spelling');
assert.equal(zh.OHBd9phuGo, '已归档');
assert.equal(zh.qSMN007JE4, '全部');
assert.equal(zh['CZffe+47ba'], '不限时间');
assert.equal(zh['1gYjWQ/LxN'], '页面加载后即可最小化。');
assert.equal(zh['Lbrx/FOelI'], '休眠');
assert.equal(zh['3RTPOl/2lY'], 'settings.json');
assert.match(zh.KrvxKoClp1, /如果文件尚不存在，打开时会创建。$/);
assert.equal(require('../dict/zh-CN.json')['X1Mdz+moJM'], '重置窗口位置');
assert.equal(require('../dict/zh-CN.json')['ltL+qSk7Rn'], '服务器返回了空白页面');
assert.equal(zh.WSsMvxMSFD, zh.Q2QyZ42lOG, 'Both session nesting menus use the same label');
assert.equal(zh['7xQcYMI7wE'], '下一个待处理会话');
assert.equal(zh.DAwBVhLq3m, zh['7xQcYMI7wE'], 'The Go menu and the command palette use the same waiting-session label');
assert.equal(zh['356GNzCez5'], '已提交并推送');
assert.equal(zh.vyvqc1MiRx, '{n, plural, one {一条命令} other {# 条命令}}');
assert.equal(zh['3YU0ZXVcGh'], '以预览方式打开 HTML');
assert.equal(zh['i55h/Y/63q'], '{meta}（{n, plural, other {# 项被阻止}}）');
assert.equal(zh.APq4i8rOrs, 'Claude 完成本轮回复后即可使用 /{commandName}。');
assert.equal(zh['FUvHAfJy+j'], '会话侧栏');
const menuBadge = JS_LITERAL_PATCHES.find(patch => patch.id === 'effort-menu-recommended-badge');
assert.equal(menuBadge.intlLayer, 'dynamic');
assert.equal(require('../dict/dynamic-zh-CN.json')[menuBadge.intlKey], '推荐', 'The new native dynamic badge must have its translation');
assert.equal(zh['kyB55d7T/7'], '自动接受所有文件编辑');
assert.equal(zh.nERxT6kz8p, '“{scope}”中没有搜索结果');
assert.equal(zh['55ZF/CtqvD'], '全部快捷键');
assert.equal(zh['9R/sCdkMme'], '使用设置中的默认值');
assert.equal(zh['3FK+lOD9BG'], '显示或隐藏侧面板');
assert.match(zh.BPZPzLqtYN, /移除站点后，Claude 下次.*再次询问。$/);
assert.equal(zh['aOqECrvF/X'], '设置 Claude 执行在线任务时使用的浏览器。');
assert.equal(zh['7JFpUVUscb'], zh.PEoY2vRXUY, 'Legacy Routines and Scheduled tasks use the same disabled-state text');
assert.equal(zh.PPwPZtYGY6, zh.m1WkcsA2vF, 'Paused-task wording stays consistent across both entry points');
assert.match(zh.mHHaQuSP0u, /重新上线后.*自动恢复调度/);
assert.match(zh.o0RtzSfRNT, /约一天内.*超过该时限需设置新时间/);
assert.equal(zh.DWFSm0BP3m, '模型提供商拒绝了请求');
assert.match(zh.ZxzEvrxXvt, /切换权限模式超时/);
assert.match(zh['6MB9DLuGiJ'], /wsl --shutdown.*停止正在运行的所有发行版/);
assert.match(require('../dict/zh-CN.json').OtlpCollectorAuthNoBearer, /请求头辅助脚本/);
const sampleRetiredId = retired.ion.ids[0];
const matchedRetirement = retiredTranslations('ion', retired.ion.headerSha256);
for (const layer of ['shell', 'ion']) {
  assert.ok(retired[layer].compatibleHeaderSha256s.length);
  for (const header of retired[layer].compatibleHeaderSha256s) {
    assert.deepEqual(retiredTranslations(layer, header), retired[layer]);
  }
}
assert(!Object.hasOwn(mergeTranslations({}, zh, matchedRetirement.ids), sampleRetiredId));
assert.equal(mergeTranslations({ [sampleRetiredId]: 'Active message' }, zh, matchedRetirement.ids)[sampleRetiredId], zh[sampleRetiredId]);
assert.equal(mergeTranslations({}, zh, retiredTranslations('ion', 'different-header').ids)[sampleRetiredId], zh[sampleRetiredId]);
for (const [index, help] of v19Fixtures.entries()) {
  const row = require('../dict/catalog-retirements.json').find(item => item.clientVersion === help.clientVersion);
  const ion = retiredTranslations('ion', row.ion.headerSha256);
  assert.equal(retiredTranslations('shell', row.shell.headerSha256).ids.length, 166);
  assert.equal(ion.ids.length, index === 0 ? 2082 : 2081);
  assert.equal(ion.ids.includes('qdwlAMIQoT'), index === 0, 'The hotfix reintroduced the session detail label');
  assert(!ion.ids.includes('1CiyV+eCJe'), 'A restored ID must survive later deltas');
  assert(!ion.ids.includes('OfqjM2Yfl0'));
  assert.equal(ion.helpHashes.length, index === 0 ? 33 : 37);
  assert(!ion.helpHashes.some(hash => help.documentHashes.includes(hash)));
  assert.equal(help.helpReferences, 224);
  assert.equal(resolveFixtureDocuments(help).length, 218);
}
{
  const current = require('./fixtures/desktop-ui-19.39161.4.json');
  const ion = require('../dict/catalog-retirements.json').find(row => row.clientVersion === current.clientVersion).ion;
  assert.equal(current.requireSharedModules, true);
  const picker = current.sourceFiles.find(file => file.file.includes('/cd34402bb-'));
  const sidebar = current.sourceFiles.find(file => file.file.includes('/shared-27-'));
  const labels = [
    [picker, 'M2L6PYIb+a', 'Recent', '最近'],
    [picker, 'rhzb4TUbV+', 'Couldn’t load branches', '无法加载分支'],
    [sidebar, 'IqyBJRfRu/', 'Lists in full', '完整列表'],
    [sidebar, '6Q1v7FDVHN', 'Terminal sessions', '终端会话'],
    [current.sourceFiles.find(file => file.file.includes('/c432d56b4-')), '5G+AHNgMTR', 'Terminal sessions', '终端会话']
  ];
  const base = Object.fromEntries(labels.map(([, id, english]) => [id, english]));
  const merged = mergeTranslations(base, matchIonTranslations(base, zh), ion.ids, ion.extraIds);
  for (const [file, id, english, translation] of labels) {
    assert(file.ids.includes(id), id);
    assert.equal(current.messages[id].english, english);
    assert.equal(merged[id], translation);
  }
  for (const id of ['DqyGIE2qIM', 'EzljiDtWk2', 'M2L6PYIb+a', 'fjm/l1jE62', 'iXpep1vGVo']) assert.equal(zh[id], '最近', id);
  for (const id of ['1oSgb4C6UR', '29OOipYKDc', '62nsdyMyIO', 'FsVDHZdwH3', 'OUy0GZrkce', 'TI7ANk95H7', 'pFCCcRfIoo']) assert.equal(zh[id], '重试', id);
  assert.equal(zh['3Y7pYU5W5A'], '没有最近使用的文件夹');
  assert.equal(zh.zOtgVycaRs, '没有其他最近使用的文件夹');
  // These fallbacks occur only in compiled tables, outside en-US.json.
  assert.equal(merged['je/IrpfQzV'], '服务器已启动，地址为');
  assert.equal(merged.zXHjbWxplF, '通过邮件邀请');
  assert.match(merged['QlSw2Nct6O'], /GitHub 允许列表/);
  assert.equal(zh.sHRXIdTx3F, '自动充值');
  assert.equal(zh['+kGCBQXRwJ'], '自动充值已开启');
  assert.match(zh['iI+5t3BMbZ'], /立即.*扣款.*\{amount\}.*税费/);
  // All of these can pass an ICU check even if nearby translations are shifted.
  for (const [id, label] of Object.entries({
    'q+uBnWx4Cq': '没有匹配的文档。', q79ToqmdbE: '音频设置', 'qDLLxsKn/m': '插件市场同步失败',
    'qV+TFmE3ks': '付款失败', qs1y2yKQaa: '切换账户', 'quEvpG+W0m': '管理插件', r1RQpT54GL: '启用 Dispatch'
  })) assert.equal(zh[id], label, id);
  const cloud = 'Xbp8wFUZuT';
  assert.match(matchIonTranslations({ [cloud]: current.messages[cloud].english }, zh)[cloud], /云端 Claude/);
  assert.match(zh[cloud], /云端 Cowork/);
  const importMenu = current.sourceFiles.find(file => file.file.includes('/cce09bf6c-'));
  for (const [id, reason] of [
    ['IWjBDBbA+o', '此会话无法导入'],
    ['MY28IqWiwL', '第三方提供商或网关'],
    ['RAPjNiBU2L', '远程控制或 Dispatch'],
    ['YIWJ/1Wi+k', '没有文件夹'],
    ['pxVIcdt7wn', '共享文件夹的侧边会话']
  ]) {
    assert(importMenu.ids.includes(id), id);
    assert(zh[id].startsWith('来自个人账户的此会话为只读。') && zh[id].includes(reason), id);
  }
  assert.match(zh['xWh8BvMx8K'], /<code>claude --resume<\/code>/);
}
const nativeStyles = JS_LITERAL_PATCHES.filter(patch => patch.intlMessages);
{
  const current = require('./fixtures/desktop-ui-19.28495.1.json');
  const help = require('./fixtures/inference-help-19.28495.1.json');
  assert.equal(resolveFixtureDocuments(help).length, 225);
  const variants = require('../dict/ion-source-variants.json');
  const { validatePair } = require('../tools/icu-validator');
  for (const [id, { english, translation }] of Object.entries(variants)) {
    assert(Object.hasOwn(zh, id));
    assert(validatePair(id, english, translation).valid, id);
  }
  const key = '+MH0VdRCHz';
  assert.equal(matchIonTranslations({ [key]: 'Claude' }, zh)[key], 'Claude');
  assert.equal(matchIonTranslations({ [key]: 'Cowork' }, zh)[key], 'Cowork');
  assert.equal(matchIonTranslations({}, zh)[key], 'Cowork');
  assert.equal(zh[key], 'Cowork');
  assert.equal(zh.FLQIBvtPPO, '权限模式 · 本次会话');
  assert.equal(zh.xkFqt8HCCM, '调整顺序');
  assert.equal(zh.QN9AL2Nzpe, zh.fGhwMpK3XG, 'Both new-session entry points should agree');
  for (const [id, label] of Object.entries({
    QN9AL2Nzpe: '从头开始', '6f7CnsPPHQ': '个性化问候',
    SGBkQO2soY: '在此浏览器或应用中，用您的名字向您问好。',
    '0yN2BZJNeh': '调整顺序', Q4wxIPw3sG: '左移', wM9fkQZrGd: '右移',
    '2ybHqnnB4O': '左移', 'rZ1B/OLmT7': '右移',
    gXFSFZlGVY: '在侧边栏显示', gtnMnydDY8: '先回退到此处，再发送编辑后的消息',
    ghioPlDq4x: '已自动关闭', 'aj+qRIDVw2': '在此会话中防止电脑休眠', I4eqdupW3I: '隐藏分区'
  })) {
    assert.equal(zh[id], label);
    assert(current.sourceFiles.some(file => file.ids?.includes(id) || file.idsFrom &&
      require('./fixtures/desktop-ui-19.9903.1.json').sourceFiles.some(old => old.file === file.idsFrom && old.ids?.includes(id))), id);
  }
  const slider = JS_LITERAL_PATCHES.find(patch => patch.id === 'effort-slider-recommended-badge');
  const badge = 'j=i[A]?.badge?.message??"",M=i[A]?.name??"",N=N2($,5,j,M,0)||($[7]={name:M,badge:j}),P=cV("effortLevelBadged",N)';
  const patched = badge.replace(slider.enPattern, slider.zhSnippet);
  assert(patched.includes('推荐'));
  assert.equal(patched.replace(slider.zhPattern, slider.restoreEn), badge);
  const unrelated = badge.replace('effortLevelBadged', 'other');
  assert.equal(unrelated.replace(slider.enPattern, slider.zhSnippet), unrelated);
  const menu = JS_LITERAL_PATCHES.find(patch => patch.id === 'effort-menu-recommended-badge');
  const option = 'a=b.badge?.message?b.badge:void 0,c=d(b)';
  const localized = option.replace(menu.enPattern, menu.zhSnippet);
  assert(localized.includes('推荐'));
  assert.equal(localized.replace(menu.zhPattern, menu.restoreEn), option);
}
assert.equal(nativeStyles.length, 3);
const stylesSource = '{default:{defaultMessage:"Default",id:"7Aqe2/LqFL"},Concise:{defaultMessage:"Concise",id:"fP3lpE6jZm"},Explanatory:{defaultMessage:"Explanatory",id:"PU7g6ODOnN"},Learning:{defaultMessage:"Learning",id:"8oYUR2OjUo"},Proactive:{defaultMessage:"Proactive",id:"UVxHtW9jAk"}}';
for (const rule of nativeStyles) {
  const en = rule.intlMessages;
  assert(hasNativeTranslation(rule, stylesSource, en, zh));
  const compiled = 'M7(cy("default","Default","7Aqe2/LqFL","Concise","Concise","fP3lpE6jZm","Explanatory","Explanatory","PU7g6ODOnN","Learning","Learning","8oYUR2OjUo","Proactive","Proactive","UVxHtW9jAk"))';
  assert(hasNativeTranslation(rule, compiled, en, zh));
  assert(!hasNativeTranslation(rule, compiled.replace('fP3lpE6jZm', 'unknown'), en, zh));
  assert(!hasNativeTranslation(rule, stylesSource.replace('Concise:', 'Other:'), en, zh));
  assert(!hasNativeTranslation(rule, stylesSource, en, { ...zh, fP3lpE6jZm: 'Concise' }));
}

const skillPatch = JS_LITERAL_PATCHES.find(rule => rule.id === 'builtin-api-skills-zh-description');
for (const titleField of ['', '...e.display_name&&{title:e.display_name},']) {
  const original = 'function map(e){return{skillId:e.id,skillName:e.name,' + titleField +
    'skillDescription:e.description,creatorType:e.creator_type,updatedAt:e.updated_at}}';
  const localized = original.replace(skillPatch.enPattern, skillPatch.zhSnippet);
  assert.notEqual(localized, original);
  const map = vm.runInNewContext(localized + '; map');
  const skill = { id: 'docx', name: 'docx', display_name: 'My skill', description: 'custom' };
  assert.equal(map(skill).skillDescription, 'custom');
  assert.match(map({ ...skill, creator_type: 'anthropic' }).skillDescription, /Word 文档/);
  assert.equal(map(skill).title, titleField ? skill.display_name : undefined);
  assert.equal(localized.replace(skillPatch.zhPattern, skillPatch.restoreEn), original);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-help-render-'));
assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
try {
  // Exact current schema helper; body fixtures include constants, interpolation,
  // and the three generated OIDC variants, not only formatMessage IDs.
  fs.writeFileSync(path.join(root, 'factory.js'), 'function _(e,t){return{text:e,...t}};globalThis.doc=_;');
  const result = patchJsFiles(root, Object.fromEntries(JS_LITERAL_PATCHES.map(p => [p.id, 0])));
  assert.equal(result.error, null);
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'factory.js'), 'utf8'), context);
  assert.equal(resolveFixtureDocuments(fixture).length, 124);
  assert.equal(resolveFixtureDocuments(currentFixture).length, 129);
  assert.equal(resolveFixtureDocuments(latestFixture).length, 132);
  assert.equal(v5Fixture.helpReferences, 141);
  assert.equal(resolveFixtureDocuments(v5Fixture).length, 139);
  assert.equal(v5LatestFixture.helpReferences, 147);
  assert.equal(resolveFixtureDocuments(v5LatestFixture).length, 145);
  assert.equal(v6Fixture.helpReferences, 156);
  assert.equal(resolveFixtureDocuments(v6Fixture).length, 152);
  assert.equal(v628899Fixture.helpReferences, 184);
  assert.equal(resolveFixtureDocuments(v628899Fixture).length, 180);
  // Identical English labels can have different meanings in distinct components.
  assert.equal(zh['IG5n0mukdA'], '键');
  assert.equal(zh['EcglP9ZtIw'], '密钥');
  assert.equal(zh['UAxIHLpY5k'], '进行中');
  assert.equal(zh['Dn82ALx/+V'], '实时');
  assert.equal(zh['IxbsWX4wj4'], '添加标头');
  assert.equal(zh['79IWiafC91'], '标头');
  assert.equal(zh['vUjsX7qaCx'], '页眉');
  const recent = [require('./fixtures/inference-help-19.28495.1.json'), require('./fixtures/inference-help-19.39161.4.json')];
  const reviewed = require('../dict/catalog-retirements.json').find(row => row.clientVersion === recent[1].clientVersion);
  const policy = retiredTranslations('ion', reviewed.ion.headerSha256);
  assert.deepEqual(policy.activeHelpHashes, recent[1].documentHashes);
  for (const extras of [policy.extraIds, policy.dynamicExtraIds, retiredTranslations('shell', reviewed.shell.headerSha256).extraIds]) {
    const extra = extras[0];
    assert(extra);
    assert.deepEqual(mergeTranslations({ active: 'Active', fallback: 'Fallback' },
      { active: '活跃', [extra]: '模块引用', stale: '过期' }, [], extras),
    { active: '活跃', fallback: 'Fallback', [extra]: '模块引用' });
  }
  const latestAssets = path.join(root, 'reviewed');
  fs.mkdirSync(latestAssets);
  const factory = path.join(latestAssets, 'factory.js');
  fs.writeFileSync(factory, 'function _(e,t){return{text:e,...t}};globalThis.docs=__ZH_DOCS__;');
  assert.equal(patchJsFiles(latestAssets, {}, { isAsarMode: true, activeHelp: policy.activeHelpHashes }).error, null);
  const latestContext = vm.createContext({});
  vm.runInContext(fs.readFileSync(factory, 'utf8'), latestContext);
  assert.deepEqual(Object.keys(latestContext.docs).sort(), resolveFixtureDocuments(recent[1]).sort());
  for (const english of new Set([fixture, currentFixture, latestFixture, v5Fixture, v5LatestFixture, v6Fixture, v628899Fixture, v1857950Fixture, ...v19Fixtures, ...recent].flatMap(resolveFixtureDocuments))) {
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
  const currentHelp = resolveFixtureDocuments(v1835363Fixture);
  const retiredHelp = Object.keys(translatedDocs).filter(english => matchedRetirement.helpHashes.includes(digest(english)));
  assert.equal(retiredHelp.length, matchedRetirement.helpHashes.length);
  assert(retiredHelp.every(english => !currentHelp.includes(english)));
  assert(retiredHelp.every(english => context.doc(english).text === translatedDocs[english]));
  const currentAssets = path.join(root, 'current');
  fs.mkdirSync(currentAssets);
  const currentFactory = path.join(currentAssets, 'factory.js');
  fs.writeFileSync(currentFactory, 'function _(e,t){return{text:e,...t}};globalThis.doc=_;globalThis.docs=__ZH_DOCS__;');
  assert.equal(patchJsFiles(currentAssets, {}, { isAsarMode: true, retiredHelp: matchedRetirement.helpHashes }).error, null);
  const currentContext = vm.createContext({});
  vm.runInContext(fs.readFileSync(currentFactory, 'utf8'), currentContext);
  assert(retiredHelp.every(english => !Object.hasOwn(currentContext.docs, english)));
  for (const english of currentHelp) {
    assert.equal(currentContext.doc(english).text, translatedDocs[english]);
    assert.deepEqual(protectedParts(currentContext.doc(english).text), protectedParts(english));
  }
  const changedSource = path.join(root, 'changed-upstream');
  const resources = path.join(root, 'client', 'resources');
  const schema = path.join(changedSource, ...fixture.sourceFiles[0].file.split('/'));
  fs.mkdirSync(path.dirname(schema), { recursive: true });
  fs.mkdirSync(resources, { recursive: true });
  fs.writeFileSync(schema, '// Upstream help changed after the recorded review.\n');
  packAsarSync(changedSource, path.join(resources, 'ion-dist.asar'));
  assert.throws(() => auditInferenceHelp({ resourcesPath: resources, version: '4.4213.0' }), /源码.*不一致/, 'Changed installed help must require a new review instead of passing an old snapshot');
console.log('PASS: scoped labels, inference help, and archive-specific retirement preserve current and historical translations');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
