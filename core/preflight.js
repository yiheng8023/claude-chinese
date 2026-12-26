/**
 * 前置环境全维预检引擎 (Pre-flight Health Check)
 * 包含 Node.js 弹性最低版本判定 (>= 20.0.0 绝不锁死高版本，全面支持 Node 20/22 LTS 与 Node 24+)、客户端安装探测、进程文件锁占用与目录读写权限全维断言。
 */
const fs = require('fs');
const path = require('path');
const { getClaudeInstallation } = require('./msix-detector');
const { isClaudeRunning, closeClaude, linuxAsarExecutable } = require('./patcher');
const { canWriteDirectory } = require('./permissions');
const { assertReadableArchives } = require('./asar-transaction');
const { localizationTargetError } = require('./localization-target');

const MIN_NODE_VERSION = 20;

function runPreflightCheck(options = {}) {
  const checks = [];
  let allPassed = true;

  // 1. Node.js 运行时最低版本检测 (支持所有更高版本，绝不限制上限)
  const nodeVerStr = process.version.replace(/^v/, '');
  const [majorVer, minorVer] = nodeVerStr.split('.').map(Number);
  const nodePassed = !isNaN(majorVer) && majorVer >= MIN_NODE_VERSION;
  let nodeDetail = `当前: v${nodeVerStr} (要求: >= v${MIN_NODE_VERSION}.0.0)`;
  if (nodePassed) {
    if (majorVer < 22 || (majorVer === 22 && minorVer < 12)) {
      nodeDetail += ' [@electron/asar 要求 Node.js ≥22.12.0，npm 安装可能出现引擎警告]';
    } else {
      nodeDetail += ' [满足 @electron/asar 的 Node.js 版本要求]';
    }
  }
  checks.push({
    id: 'node-runtime',
    name: 'Node.js 运行时版本',
    detail: nodeDetail,
    passed: nodePassed,
    critical: true
  });
  if (!nodePassed) allPassed = false;

  // 2. 客户端安装与资源路径自动探测
  const info = getClaudeInstallation(options.customPath);
  const targetError = localizationTargetError(info);
  const installPassed = !!(info.installPath && info.resourcesPath && !targetError);
  checks.push({
    id: 'client-installation',
    name: 'Claude 客户端安装状态',
    detail: installPassed ? `${info.type.toUpperCase()} 安装 (版本: ${info.version || '未知'})` : (targetError || info.error || '未检测到客户端安装路径'),
    passed: installPassed,
    critical: true
  });
  if (!installPassed) allPassed = false;
  if (targetError) return { allPassed, info, checks };

  if (installPassed) {
    let archiveError = null;
    try { assertReadableArchives(info.resourcesPath); } catch (error) { archiveError = error.message; }
    checks.push({ id: 'client-archives', name: '客户端资源归档', detail: archiveError || '归档头可读', passed: !archiveError, critical: true });
    if (archiveError) allPassed = false;
    if (info.hasNativeChinese) return { allPassed, info, checks };
  }

  // 3. 运行中进程占用与文件锁释放探测
  const isRunning = installPassed && isClaudeRunning(info);
  let processDetail = '已就绪 (未运行，无文件锁占用)';
  if (isRunning) {
    if (linuxAsarExecutable(info.resourcesPath)) {
      processDetail = '正在运行 (请手动退出客户端)';
    } else if (options.autoClose === true) {
      const closed = closeClaude(info);
      processDetail = closed ? '已就绪 (检测到正在运行，已安全退出释放文件占用)' : '正在运行 (请手动退出客户端)';
    } else {
      processDetail = '运行中 (安装器将在执行前提示您保存工作并确认退出)';
    }
  }
  checks.push({
    id: 'process-locking',
    name: '进程占用与文件锁状态',
    detail: processDetail,
    passed: true,
    critical: false
  });

  // 4. 目录写权限探测
  let writePassed = false;
  if (installPassed) {
    const isAsarMode = fs.existsSync(path.join(info.resourcesPath, 'ion-dist.asar'));
    const appDir = path.dirname(info.resourcesPath);
    if (isAsarMode) {
      writePassed = canWriteDirectory(info.resourcesPath) && canWriteDirectory(appDir);
    } else {
      writePassed = canWriteDirectory(info.resourcesPath);
    }
  }
  checks.push({
    id: 'filesystem-permissions',
    name: '资源目录读写权限',
    detail: installPassed ? (writePassed ? '可写' : '当前目标目录不可写，请检查目录权限') : '尚未找到可用的汉化目标',
    passed: true,
    critical: false
  });

  return {
    allPassed,
    info,
    checks
  };
}

module.exports = {
  MIN_NODE_VERSION,
  runPreflightCheck
};
