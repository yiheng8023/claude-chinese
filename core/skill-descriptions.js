// Keep generated snippets independent of the host's minified identifiers.
// Only the host's Cowork command feed, first-party API records and verified
// skill marketplaces identify built-ins. A matching display name is not proof.
const skillDescriptions = {
  "docx": "创建、读取、编辑或处理 Word 文档 (.docx) 与模板 (.dotx)——支持提取或重组内容、插入图片、查找替换、处理修订批注及生成精美文档。",
  "frontend-design": "在构建新 UI 或重构现有界面时提供独具匠心的视觉设计指导，协助把控美学方向与排版布局，避免千篇一律的模板化设计。",
  "pdf": "处理各类 PDF 文件——涵盖读取或提取文本与表格、合并或拆分页面、旋转、添加水印、创建 PDF、填写表单、加解密及扫描件 OCR 识别。",
  "pdf-reading": "从磁盘读取、检查或提取 PDF 文件内容——涵盖内容盘点、文本提取、页面光栅化视觉检查、提取内嵌图片/表格/表单字段及文档读取策略选择。",
  "pptx": "创建、读取、编辑或处理 PowerPoint (.pptx / .potx) 演示文稿——涵盖制作幻灯片与路演文稿、提取文本、合并拆分页面及管理母版版式与备注。",
  "xlsx": "创建、读取、编辑或处理电子表格 (.xlsx / .xlsm / .csv / .tsv)——涵盖添加列、公式计算、格式美化、绘制图表、清洗杂乱数据及格式转换。",
  "draft-design-system": "根据品牌自有素材（Logo、字体、配色、规范或代码库）起草设计系统文件夹，涵盖品牌手册、设计令牌、字体与组件。"
};
const commandDescriptions = {
  "consolidate-memory": "回顾并整理您的记忆文件——合并重复项、修正过期信息、精简索引。",
  "context": "显示当前上下文窗口的占用情况",
  "explain-usage": "使用通俗语言和简洁图表解释本会话的 Token 消耗去向。",
  "schedule": "创建或更新自动运行的定时任务（例如每天、每天早上或指定时间自动执行）。",
  "setup-claude": "引导式设置——安装匹配的插件、体验技能并连接工具。",
  "setup-cowork": "引导式设置——安装匹配的插件、体验技能并连接工具。",
  "design": "使用 Claude Design (claude.ai/design)：创建、导入、导出、同步与登录",
  ...skillDescriptions
};

function fromSkillsMarketplace(plugin) {
  return plugin.marketplaceSourceVerified === true && plugin.source !== 'org' &&
    (plugin.marketplaceName === 'anthropic-agent-skills' || plugin.marketplaceName === 'agent-skills' ||
      (plugin.marketplaceName === 'claude-plugins-official' &&
        (plugin.author === 'Anthropic' || plugin.author?.name === 'Anthropic')));
}

function localizedSkill(skill, labels) {
  return skill.source !== 'legacy-commands' && typeof skill.name === 'string' &&
    Object.hasOwn(labels, skill.name) ? labels[skill.name] : skill.description;
}

function localizedCommand(command, labels) {
  if (command.scope !== 'cowork') return command;
  const name = command.name;
  if (typeof name !== 'string' || !Object.hasOwn(labels, name)) return command;
  const unavailable = (name === 'setup-claude' || name === 'setup-cowork') &&
    typeof command.description === 'string' && command.description.includes('not available');
  return { ...command, description: unavailable ? '引导式设置——根据您的组织策略不可用。' : labels[name] };
}

// Emit self-contained expressions. The original plugin callback shadows its
// parent (e.skills.map(e => ...)), so check the owner before entering it.
const labels = JSON.stringify(skillDescriptions);
const commands = JSON.stringify(commandDescriptions);
// Keep the installed bytes and reverse patterns stable across LF/CRLF checkouts.
const expression = fn => '(' + fn.toString().replace(/\r?\n\s*/g, ' ') + ')';
const trusted = expression(fromSkillsMarketplace);
const lookup = expression(localizedSkill);
const commandMap = `.map(item=>${expression(localizedCommand)}(item,${commands}))`;
const pluginSkills = `(${trusted}($1)?$1.skills.map(item=>({...item,description:${lookup}(item,${labels})})):$1.skills)`;
const apiDescription = `($1.creator_type==="anthropic"?${lookup}($1,${labels}):$1.description)`;
const popoverDescription = `(${trusted}($1)?${lookup}($3,${labels}):$3.description)`;

// Mirror each insertion exactly for detection and loose-file restoration.
const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const injected = text => text.split(/(\$\d+)/).map(part =>
  /^\$\d+$/.test(part) ? '\\' + part.slice(1) : literal(part)).join('');

const apiPattern = /return\{skillId:([a-zA-Z0-9_$]+)\.id,skillName:\1\.name,((?:\.\.\.\1\.display_name&&\{(?:title|displayName):\1\.display_name\},){0,2})skillDescription:\1\.description,creatorType:\1\.creator_type,/g;
const popoverPattern = /([a-zA-Z0-9_$]+)\.skills\.filter\(([a-zA-Z0-9_$]+)\)\.map\(([a-zA-Z0-9_$]+)=>\{var ([a-zA-Z0-9_$]+)=([a-zA-Z0-9_$]+)\(\3\.name\);return\{label:\4,description:\3\.description,onSelect:\(\)=>([a-zA-Z0-9_$]+)\(([a-zA-Z0-9_$]+)\(\3\.name,\1\.name\),\4,\3\.description,\3\.argumentHint\)\}\}\)/g;
const skillPatches = [
  {
    id: 'builtin-cowork-skills-zh-description',
    description: 'Cowork 内置命令和技能简介',
    enGuard: 'getSupportedCommands',
    zhGuard: 'getSupportedCommands',
    // The host either inlines the scope check or declares the named predicate
    // immediately after the loader. An arbitrary .filter(fn) is insufficient.
    enPattern: /\(await [\w$]+\.getSupportedCommands\(\)\)\.filter\((?:([\w$]+)=>\1\.scope==="cowork"\)|([\w$]+)\)(?=:\[\]\}function \2\(([\w$]+)\)\{return \3\.scope==="cowork"\}))(?!\.map\()/g,
    zhSnippet: '$&' + commandMap,
    zhPattern: new RegExp(literal(commandMap), 'g'),
    restoreEn: ''
  },
  {
    id: 'builtin-plugin-skills-zh-description',
    description: '已验证的官方插件技能简介',
    enGuard: '.skills.map',
    zhGuard: '.skills.map',
    enPattern: /([\w$]+)\.skills(?=\.map\(([\w$]+)=>\(\{name:\2\.name,description:\2\.description,argumentHint:\2\.argumentHint,)/g,
    zhSnippet: pluginSkills,
    zhPattern: new RegExp(injected(pluginSkills).replace('\\1', '([\\w$]+)'), 'g'),
    restoreEn: '$1.skills'
  },
  {
    id: 'builtin-api-skills-zh-description',
    description: 'Anthropic 云端技能简介',
    enGuard: 'creator_type',
    zhGuard: 'creator_type',
    enPattern: apiPattern,
    zhSnippet: 'return{skillId:$1.id,skillName:$1.name,$2skillDescription:' + apiDescription + ',creatorType:$1.creator_type,',
    zhPattern: new RegExp(apiPattern.source.replace('skillDescription:\\1\\.description,',
      () => 'skillDescription:' + injected(apiDescription) + ','), 'g'),
    restoreEn: 'return{skillId:$1.id,skillName:$1.name,$2skillDescription:$1.description,creatorType:$1.creator_type,'
  },
  {
    id: 'builtin-popover-skills-zh-description',
    description: '侧边会话插件弹窗内置技能简介',
    anchors: ['"managePlugins"', '"browsePlugins"', '"searchPlugins"', '"skillCount"'],
    unique: true,
    enGuard: '.skills.filter(',
    zhGuard: '.skills.filter(',
    enPattern: popoverPattern,
    zhSnippet: '$1.skills.filter($2).map($3=>{var $4=$5($3.name);return{label:$4,description:' + popoverDescription + ',onSelect:()=>$6($7($3.name,$1.name),$4,$3.description,$3.argumentHint)}})',
    zhPattern: new RegExp(popoverPattern.source.replace('description:\\3\\.description,',
      () => 'description:' + injected(popoverDescription) + ','), 'g'),
    restoreEn: '$1.skills.filter($2).map($3=>{var $4=$5($3.name);return{label:$4,description:$3.description,onSelect:()=>$6($7($3.name,$1.name),$4,$3.description,$3.argumentHint)}})'
  }
];

module.exports = { skillPatches };
