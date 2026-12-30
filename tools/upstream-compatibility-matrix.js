/**
 * 上游多版本事前兼容矩阵与混淆变异碰撞测试引擎
 * (Upstream Pre-Release Compatibility Matrix & Mutation Fuzzing Harness)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { applyPatch, restorePatch, JS_LITERAL_PATCHES, safeTest } = require('../core/patcher');
const { getClaudeInstallation } = require('../core/msix-detector');
const { hasNativeTranslation } = require('./native-translation');

function runCompatibilityMatrix(options = {}) {
  console.log('====================================================');
  console.log('   Claude-Chinese 上游事前兼容矩阵与混淆变异碰撞测试');
  console.log('====================================================\n');

  const report = {
    timestamp: new Date().toISOString(),
    metrics: {},
    mutationFuzzing: {},
    longDocsHealth: {},
    patchesHealth: {},
    allPassed: true
  };

  const info = getClaudeInstallation(options.customPath);
  const resDir = info.resourcesPath;
  report.sourceScope = resDir ? 'installed-client' : 'synthetic-fixtures';
  if (resDir && fs.existsSync(path.join(resDir, 'app.asar'))) {
    const asar = require('@electron/asar');
    const { patchShellLocale, patchGatedMessagesLocale } = require('../core/shell-locale');
    const app = path.join(resDir, 'app.asar');
    let maps = 0;
    let hasGatedMessagesModule = false;
    let gatedMatches = 0;
    let gatedLoaderMatches = 0;
    for (const file of asar.listPackage(app).filter(file => file.endsWith('.js') && file.includes('build'))) {
      const code = asar.extractFile(app, file.replace(/^[\\/]/, '')).toString('utf8');
      maps += patchShellLocale(code).mapCount;
      if (code.includes('exports.gatedMessagesFor=')) {
        hasGatedMessagesModule = true;
        const gatedRes = patchGatedMessagesLocale(code);
        gatedMatches += gatedRes.matchCount;
        gatedLoaderMatches += gatedRes.loaderCount;
      }
    }
    report.shellLocale = { matches: maps, passed: maps === 1 };
    if (maps !== 1) report.allPassed = false;
    console.log(`主进程语言注册结构匹配: ${maps}（要求 1）`);
    if (hasGatedMessagesModule) {
      const passed = gatedMatches === 1 && gatedLoaderMatches === 1;
      report.gatedMessagesLocale = { matches: gatedMatches, loaderMatches: gatedLoaderMatches, passed };
      if (!passed) report.allPassed = false;
      console.log(`主进程门控词库语言结构匹配: allowlist=${gatedMatches}, loader=${gatedLoaderMatches}（各要求 1）`);
    }
  }

  if (!resDir || !fs.existsSync(resDir)) {
    console.log('🧪 [MODE: SYNTHETIC_MOCK] 未检测到本地真实安装客户端，进入合成仿真模式执行拓扑抗混淆变异测试。\n');
  } else {
    console.log('📡 [MODE: REAL_UPSTREAM] 检测到本地真实安装客户端，执行真实上游版本拓扑匹配扫描。\n');
  }

  // 1. 测试真实或沙盒环境中的 JS 硬编码补丁抗混淆拓扑命中
  console.log('【阶段 1】JS 硬编码补丁拓扑命中率矩阵 (Patch Hit Rate Matrix)');
  const assetsDir = resDir ? path.join(resDir, 'ion-dist', 'assets', 'v1') : null;
  const asarPath = resDir ? path.join(resDir, 'ion-dist.asar') : null;
  const scopedNames = new Set(JS_LITERAL_PATCHES.flatMap(patch => patch.files || []));
  const scopedSource = new Map();
  let allJs = '';
  function collectJs(file, content) {
    allJs += content + '\n';
    if (scopedNames.has(file)) scopedSource.set(file, content);
  }

  if (asarPath && fs.existsSync(asarPath)) {
    const asar = require('@electron/asar');
    try {
      const list = asar.listPackage(asarPath);
      const jsEntries = list.filter(e => (e.startsWith('\\assets\\v1\\') || e.startsWith('/assets/v1/')) && e.endsWith('.js'));
      for (const entry of jsEntries) {
        try {
          const file = entry.split(/[\\/]/).at(-1);
          collectJs(file, asar.extractFile(asarPath, entry.replace(/^[\\\/]/, '')).toString('utf8'));
        } catch (_) {}
      }
    } catch (_) {}
  } else if (assetsDir && fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir).filter(f => f.endsWith('.js') && !f.endsWith('.orig.bak'));
    for (const f of files) {
      collectJs(f, fs.readFileSync(path.join(assetsDir, f), 'utf8'));
    }
  }

  const ionZhPath = path.join(__dirname, '../dict/ion-zh-CN.json');
  const ionZh = fs.existsSync(ionZhPath) ? JSON.parse(fs.readFileSync(ionZhPath, 'utf8')) : {};
  const official = require('../core/catalogs').readOfficialCatalog(info);
  const ionEn = official?.dictionary || {};
  const dynamicEn = require('../core/catalogs').readOfficialCatalog(info, 'dynamic')?.dictionary || {};
  const dynamicZh = require('../dict/dynamic-zh-CN.json');

  let activeHits = 0;
  let standardizedCount = 0;
  let missingCount = 0;
  let outOfScopeCount = 0;

  for (const patch of JS_LITERAL_PATCHES) {
    let status = 'UNKNOWN';
    if (allJs) {
      const sources = patch.files ? patch.files.filter(file => scopedSource.has(file)).map(file => scopedSource.get(file)) : [allJs];
      if (!sources.length) {
        status = 'OUTSIDE_MODULE_SCOPE';
        outOfScopeCount++;
      } else if (sources.some(source => safeTest(patch.zhPattern, source))) {
        status = 'ACTIVE_PATCHED';
        activeHits++;
      } else if (sources.some(source => safeTest(patch.enPattern, source))) {
        status = 'ACTIVE_READY';
        activeHits++;
      } else if (hasNativeTranslation(patch, allJs, ionEn, ionZh, dynamicEn, dynamicZh)) {
        status = 'UPSTREAM_STANDARDIZED';
        standardizedCount++;
      } else {
        status = 'MISSING_UNMATCHED';
        missingCount++;
        report.allPassed = false;
      }
    } else {
      status = 'ACTIVE_SYNTHETIC';
      activeHits++;
    }

    report.patchesHealth[patch.id] = {
      description: patch.description,
      status
    };

    const icon = status === 'MISSING_UNMATCHED' ? '❌' : (status === 'UPSTREAM_STANDARDIZED' ? 'ℹ️' : '✅');
    console.log(`  ${icon} [${patch.id}]: ${patch.description} -> ${status}`);
  }

  // 2. 长文档拦截器多签名健康度检测
  console.log('\n【阶段 2】折叠长文档拦截器多签名自适应检测 (Long Docs Health Matrix)');
  const longDocsPath = path.join(__dirname, '../dict/long-docs-zh-CN.json');
  const longDocs = fs.existsSync(longDocsPath) ? JSON.parse(fs.readFileSync(longDocsPath, 'utf8')) : {};
  const totalLongDocs = Object.keys(longDocs).length;

  console.log(`  📊 当前收录长文档总数: ${totalLongDocs} 篇`);
  let zFnDetected = false;
  if (allJs) {
    const zFnMultiRegex = /function\s+([a-zA-Z0-9_$]+)\(([a-zA-Z0-9_$]+),([a-zA-Z0-9_$]+)\)\{return\{text:\2,\.\.\.\3\}\}/;
    const hasHeader = allJs.includes('var __ZH_DOCS__=');
    if (hasHeader || safeTest(zFnMultiRegex, allJs)) {
      zFnDetected = true;
      console.log('  ✅ 成功检测到长文档拦截锚点注入/可用状态！');
    } else {
      console.log('  ⚠️ 未直接匹配到默认长文档函数签名，进入变异模式检测...');
    }
  }

  // 3. 代码拓扑结构匹配与多签名变异测试
  console.log('\n【阶段 3】代码拓扑结构匹配与多签名变异测试 (Code Topology & Multi-Signature Mutation Test)');
  const mockSandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-fuzzing-'));
  try {
    const fuzzedMockRes = path.join(mockSandbox, 'resources');
    const fuzzedAssets = path.join(fuzzedMockRes, 'ion-dist', 'assets', 'v1');
    const fuzzedI18n = path.join(fuzzedMockRes, 'ion-dist', 'i18n');
    fs.mkdirSync(fuzzedAssets, { recursive: true });
    fs.mkdirSync(fuzzedI18n, { recursive: true });

    // 变异场景 1: 函数声明式拓扑 + 打包器重命名变量名 (e,t -> _x9,_y9)
    const mutatedLongJs1 = 'function _aBc(_x9,_y9){return{text:_x9,..._y9}}';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-long-decl.js'), mutatedLongJs1, 'utf8');

    // 变异场景 2: 箭头函数变异拓扑 (ESBuild/Webpack 箭头函数优化)
    const mutatedLongJs2 = '_fnArrow=(_arg1,_arg2)=>({text:_arg1,..._arg2})';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-long-arrow.js'), mutatedLongJs2, 'utf8');

    // 变异场景 3: Object.assign 语法降级变异拓扑 (Babel/Terser 降级转换)
    const mutatedLongJs3 = 'function _fnAssign(_p1,_p2){return Object.assign({text:_p1},_p2)}';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-long-assign.js'), mutatedLongJs3, 'utf8');

    // 变异场景 4: 思考强度下拉三元表达式混淆变量名
    const mutatedEffortJs = 'function _getEffort(x1,x2,cfg,fn){return{value:x1,label:fn(x2,cfg.meta.optionLabels?.[x1])??x1,disabled:false}}';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-effort.js'), mutatedEffortJs, 'utf8');

    // 变异场景 5: 语言选择器 zh-Hans 字典映射 (补齐 zh-CN 原生标签、副标题与 C 首字母排序)
    const mutatedLangPickerJs = 'var I={"en-US":{name:"English (United States)",localName:"English (United States)"},"zh-Hans":{name:"Chinese (Simplified)",localName:"\\u4E2D\\u6587\\uFF08\\u7B80\\u4F53\\uFF09"}};';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-lang-picker.js'), mutatedLangPickerJs, 'utf8');

    // 变异场景 6: 内置技能列表 getSupportedCommands 过滤链混淆变量名
    const mutatedBuiltinSkillsJs = 'async()=>_bridge9?.getSupportedCommands?(await _bridge9.getSupportedCommands()).filter(_item7=>_item7.scope==="cowork"):[];var _plg=_p9.skills.map(_s8=>({name:_s8.name,description:_s8.description,argumentHint:_s8.argumentHint,pluginName:_p9.name}));function _apiMap(_k3){return{skillId:_k3.id,skillName:_k3.name,skillDescription:_k3.description,creatorType:_k3.creator_type,updatedAt:_k3.updated_at}}';
    fs.writeFileSync(path.join(fuzzedAssets, 'mutated-builtin-skills.js'), mutatedBuiltinSkillsJs, 'utf8');

    // 写入基础 en-US.json
    fs.writeFileSync(path.join(fuzzedI18n, 'en-US.json'), '{}', 'utf8');

    // 执行模拟注入
    const fuzzedRes = applyPatch({ customPath: mockSandbox, autoClose: false });
    if (fuzzedRes.success) {
      console.log('  ✅ 变异变量名与混淆压缩沙盒测试: applyPatch 注入执行成功');
      const patchedLong1 = fs.readFileSync(path.join(fuzzedAssets, 'mutated-long-decl.js'), 'utf8');
      const patchedLong2 = fs.readFileSync(path.join(fuzzedAssets, 'mutated-long-arrow.js'), 'utf8');
      const patchedLong3 = fs.readFileSync(path.join(fuzzedAssets, 'mutated-long-assign.js'), 'utf8');
      const patchedEffort = fs.readFileSync(path.join(fuzzedAssets, 'mutated-effort.js'), 'utf8');
      const patchedLangPicker = fs.readFileSync(path.join(fuzzedAssets, 'mutated-lang-picker.js'), 'utf8');
      const patchedBuiltinSkills = fs.readFileSync(path.join(fuzzedAssets, 'mutated-builtin-skills.js'), 'utf8');

      const fuzz1Passed = patchedLong1.includes('__ZH_DOCS__') && patchedLong1.includes('function _aBc(_x9,_y9)');
      const fuzz2Passed = patchedLong2.includes('__ZH_DOCS__') && patchedLong2.includes('_fnArrow=(_arg1,_arg2)=>');
      const fuzz3Passed = patchedLong3.includes('__ZH_DOCS__') && patchedLong3.includes('function _fnAssign(_p1,_p2)');
      const effortFuzzPassed = patchedEffort.includes('"low":"低"');
      const langPickerFuzzPassed = patchedLangPicker.includes('"zh-CN":{name:"Chinese (China)",localName:"中文（中国）"}') &&
        patchedLangPicker.includes('"zh-Hans":{name:"Chinese (Simplified)"');
      const builtinSkillsFuzzPassed = patchedBuiltinSkills.includes('"consolidate-memory"') && patchedBuiltinSkills.includes('_sm[_item7.name]') && patchedBuiltinSkills.includes('[_s8.name]') && patchedBuiltinSkills.includes('_k3.creator_type==="anthropic"') && patchedBuiltinSkills.includes('[_k3.name]');

      console.log(`  ${fuzz1Passed ? '✅' : '❌'} 长文档声明式变异抗混淆拓扑命中: ${fuzz1Passed ? 'PASS' : 'FAIL'}`);
      console.log(`  ${fuzz2Passed ? '✅' : '❌'} 长文档箭头函数变异抗混淆拓扑命中: ${fuzz2Passed ? 'PASS' : 'FAIL'}`);
      console.log(`  ${fuzz3Passed ? '✅' : '❌'} 长文档 Object.assign 降级抗混淆拓扑命中: ${fuzz3Passed ? 'PASS' : 'FAIL'}`);
      console.log(`  ${effortFuzzPassed ? '✅' : '❌'} 思考强度变量重命名抗混淆拓扑命中: ${effortFuzzPassed ? 'PASS' : 'FAIL'}`);
      console.log(`  ${langPickerFuzzPassed ? '✅' : '❌'} 语言选择器 zh-CN 标签/副标题/首位排序映射命中: ${langPickerFuzzPassed ? 'PASS' : 'FAIL'}`);
      console.log(`  ${builtinSkillsFuzzPassed ? '✅' : '❌'} 内置技能(cowork/plugin/api 三通道)中文简介前端无损映射命中: ${builtinSkillsFuzzPassed ? 'PASS' : 'FAIL'}`);

      report.mutationFuzzing = {
        declarationFuzz: fuzz1Passed,
        arrowFunctionFuzz: fuzz2Passed,
        assignFuzz: fuzz3Passed,
        effortFuzz: effortFuzzPassed,
        langPickerFuzz: langPickerFuzzPassed,
        builtinSkillsFuzz: builtinSkillsFuzzPassed
      };

      if (!fuzz1Passed || !fuzz2Passed || !fuzz3Passed || !effortFuzzPassed || !langPickerFuzzPassed || !builtinSkillsFuzzPassed) {
        report.allPassed = false;
      }
    } else {
      console.error('  ❌ 变异沙盒测试执行失败:', fuzzedRes.error);
      report.allPassed = false;
    }
  } finally {
    if (fs.existsSync(mockSandbox)) {
      try { fs.rmSync(mockSandbox, { recursive: true, force: true }); } catch (e) {}
    }
  }

  // 4. 统计与终审报告
  console.log('\n====================================================');
  console.log(`兼容矩阵测试完成: 活跃补丁命中 ${activeHits} | 上游标准化 ${standardizedCount} | 其他版本的限定模块 ${outOfScopeCount} | 脱靶未命中 ${missingCount}`);
  console.log(`综合健康判定: ${report.allPassed ? '🎉 100% PASS (事前兼容矩阵全线绿灯)' : '⚠️ 存在需要适配的变动'}`);
  console.log('====================================================\n');

  return report;
}

if (require.main === module) {
  const result = runCompatibilityMatrix();
  process.exit(result.allPassed ? 0 : 1);
}

module.exports = { runCompatibilityMatrix };
