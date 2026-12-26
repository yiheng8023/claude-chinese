/**
 * Claude 安装路径与 MSIX/Win32/macOS/Linux 全平台探测器 (精准状态判定)
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { hashFile } = require('./asar-transaction');
const { localizationFingerprint } = require('./localization-state');
const { detectSquirrel } = require('./squirrel-installation');

// A language name in a picker or a Chromium .pak is not a translated UI.
// Inspect only the top-level catalogs of each surface. In particular, shell
// translations are shipped ahead of Ion and do not make Chinese selectable.
function chineseCatalogs(resources, archive, dir, looseDir, originals) {
  const file = path.join(resources, archive + (originals ? '.orig.bak' : ''));
  try {
    let names;
    if (originals || fs.existsSync(file)) {
      if (originals && hashFile(file) !== originals[archive]?.originalHash) return null;
      const asar = require('@electron/asar');
      asar.uncache(file);
      // Read just this directory in the header, without walking JS bundles.
      let folder = asar.getRawHeader(file).header;
      for (const segment of dir.split('/')) folder = folder?.files?.[segment];
      names = Object.keys(folder?.files || {}).filter(name => !folder.files[name].files);
    } else {
      const folder = path.join(resources, looseDir);
      names = fs.existsSync(folder)
        ? fs.readdirSync(folder, { withFileTypes: true }).filter(item => item.isFile()).map(item => item.name)
        : [];
    }
    return names.filter(name => /^zh-(?:CN|SG|Hans(?:-CN|-SG)?|Hant(?:-TW|-HK|-MO)?|TW|HK|MO)\.json$/i.test(name))
      .map(name => name.slice(0, -5)).sort();
  } catch {
    // An unreadable archive is diagnosed by assertReadableArchives in preflight.
    return null;
  }
}

function bundledChinese(resources, originals) {
  return {
    ion: chineseCatalogs(resources, 'ion-dist.asar', 'i18n', 'ion-dist/i18n', originals),
    shell: chineseCatalogs(resources, 'app.asar', 'resources/i18n', '.', originals)
  };
}

function getClaudeInstallation(customPath = null, { inspectOriginals = false } = {}) {
  const result = {
    platform: process.platform,
    type: 'unknown',
    version: null,
    installPath: null,
    resourcesPath: null,
    isPatched: false,
    packageFamilyName: null
  };

  const customSquirrel = process.platform === 'win32' && customPath ? detectSquirrel(path.resolve(customPath)) : null;

  // 0. 支持用户手动指定路径
  if (customSquirrel) {
    Object.assign(result, customSquirrel);
  } else if (customPath) {
    if (!fs.existsSync(customPath) || !fs.statSync(customPath).isDirectory()) {
      result.error = '指定的安装目录不存在或不是目录。';
      return result;
    }
    result.type = 'custom';
    result.installPath = customPath;
    if (fs.existsSync(path.join(customPath, 'resources'))) {
      result.resourcesPath = path.join(customPath, 'resources');
    } else if (fs.existsSync(path.join(customPath, 'app', 'resources'))) {
      result.resourcesPath = path.join(customPath, 'app', 'resources');
    } else if (fs.existsSync(path.join(customPath, 'Contents', 'Resources'))) {
      result.resourcesPath = path.join(customPath, 'Contents', 'Resources');
    } else {
      if (fs.existsSync(path.join(customPath, 'ion-dist.asar')) || fs.existsSync(path.join(customPath, 'ion-dist', 'assets', 'v1'))) {
        result.resourcesPath = customPath;
      }
    }
  } else if (process.platform === 'win32') {
    // 1. 优先检测 Windows MSIX / Appx 安装
    try {
      const output = execSync('powershell -NoProfile -Command "Get-AppxPackage -Name *Claude* | Where-Object { $_.Name -in @(\'Claude\', \'AnthropicPBC.Claude\') } | Select-Object Name, InstallLocation, Version, PackageFamilyName | ConvertTo-Json -Compress"', {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim();

      if (output) {
        const parsed = JSON.parse(output);
        const packages = Array.isArray(parsed) ? parsed : [parsed];
        const pkg = packages.find(p => p.Name === 'Claude') || packages.find(p => p.Name === 'AnthropicPBC.Claude');
        if (pkg && pkg.InstallLocation && fs.existsSync(pkg.InstallLocation)) {
          result.type = 'msix';
          result.version = pkg.Version;
          result.installPath = pkg.InstallLocation;
          result.packageFamilyName = pkg.PackageFamilyName;
          result.distribution = pkg.Name === 'AnthropicPBC.Claude' ? 'store' : 'website';
          
          const resPath = path.join(pkg.InstallLocation, 'app', 'resources');
          if (fs.existsSync(resPath)) {
            result.resourcesPath = resPath;
          }
        }
      }
    } catch (e) {
      // 忽略 PowerShell 错误，继续检测 Win32 路径
    }

    if (!result.installPath && process.env.LOCALAPPDATA) {
      Object.assign(result, detectSquirrel(path.join(process.env.LOCALAPPDATA, 'AnthropicClaude')));
    }

    // 2. 检测既有的散装 Win32 安装路径
    if (!result.installPath) {
      const win32Path = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Claude');
      if (fs.existsSync(win32Path)) {
        result.type = 'win32';
        result.installPath = win32Path;
        const resPath = path.join(win32Path, 'resources');
        if (fs.existsSync(resPath)) {
          result.resourcesPath = resPath;
        }
      }
    }
  } else if (process.platform === 'darwin') {
    // 3. macOS 检测 (/Applications/Claude.app)
    const macPath = '/Applications/Claude.app';
    if (fs.existsSync(macPath)) {
      result.type = 'macos';
      result.installPath = macPath;
      const resPath = path.join(macPath, 'Contents', 'Resources');
      if (fs.existsSync(resPath)) {
        result.resourcesPath = resPath;
      }
    }
  } else if (process.platform === 'linux') {
    // 4. Linux 常见路径探测
    const linuxCandidates = [
      '/usr/lib/claude-desktop/resources',
      '/usr/share/claude-desktop/resources',
      '/opt/Claude/resources',
      '/opt/claude-desktop/resources',
      path.join(process.env.HOME || '', '.local/share/claude-desktop/resources')
    ];

    for (const cand of linuxCandidates) {
      if (fs.existsSync(cand)) {
        result.type = 'linux';
        result.installPath = path.dirname(cand);
        result.resourcesPath = cand;
        break;
      }
    }
  }

  if (result.resourcesPath && !fs.existsSync(path.join(result.resourcesPath, 'ion-dist.asar')) &&
      !(fs.existsSync(path.join(result.resourcesPath, 'ion-dist', 'assets', 'v1')) && fs.existsSync(path.join(result.resourcesPath, 'ion-dist', 'i18n', 'en-US.json')))) {
    result.resourcesPath = null;
    result.error = '指定目录缺少 Claude 前端资源，未执行任何修改。';
  }

  // 5. 检查是否已汉化及是否官方已原生支持中文 (严谨特征判定)
  if (result.resourcesPath) {
    const metaPath = path.join(result.resourcesPath, '.claude_chinese_meta.json');

    const ionAsarPath = path.join(result.resourcesPath, 'ion-dist.asar');
    const ionAsarBakPath = path.join(result.resourcesPath, 'ion-dist.asar.orig.bak');

    // Prefer recorded hashes. Older overlays recorded only the JS patch count.
    let isPatched = false;
    let replacedArchives = false;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (meta) {
          if (meta.mode === 'asar_repack' && meta.archives) {
            const targets = { 'ion-dist.asar': ionAsarPath, 'app.asar': path.join(result.resourcesPath, 'app.asar'), 'claude.exe': path.join(path.dirname(result.resourcesPath), 'claude.exe') };
            const entries = Object.entries(meta.archives);
            const matches = entries.filter(([name, record]) => targets[name] && fs.existsSync(targets[name]) && hashFile(targets[name]) === record.patchedHash);
            isPatched = entries.length > 0 && matches.length === entries.length;
            // A complete upstream replacement can leave our previous metadata
            // beside a newly shipped catalog. Mixed sets still go to rollback checks.
            replacedArchives = matches.length === 0 && !!meta.archives['ion-dist.asar']?.patchedHash;
            if (isPatched && inspectOriginals) result.bundledChinese = bundledChinese(result.resourcesPath, meta.archives);
            if (!isPatched) result.patchStale = true;
          } else if (meta.mode === 'asar_repack') {
            isPatched = (meta.jsPatchedCount > 0) || (meta.totalEntries > 0);
          } else {
            isPatched = typeof meta.jsPatchedCount === 'number' && meta.jsPatchedCount > 0;
            const main = 'ion-dist/i18n/zh-CN.json';
            if (meta.mode === 'incremental_overlay' && meta.catalogHashes?.[main]) {
              const file = path.join(result.resourcesPath, main);
              const matches = fs.existsSync(file) && hashFile(file) === meta.catalogHashes[main];
              isPatched ||= matches;
              if (!matches) result.patchStale = true;
            }
          }
        }
      } catch (e) {}
    } else if (fs.existsSync(ionAsarBakPath)) {
      try {
        const statBak = fs.statSync(ionAsarBakPath);
        const statCur = fs.statSync(ionAsarPath);
        if (statBak.size !== statCur.size || statBak.mtimeMs !== statCur.mtimeMs) {
          isPatched = true;
        }
      } catch (e) {
        isPatched = true;
      }
    } else {
      const assetsDir = path.join(result.resourcesPath, 'ion-dist', 'assets', 'v1');
      if (fs.existsSync(assetsDir)) {
        try {
          const baks = fs.readdirSync(assetsDir).filter(f => f.endsWith('.orig.bak'));
          if (baks.length > 0) isPatched = true;
        } catch (e) {}
      }
    }
    result.isPatched = isPatched;
    result.hasNativeChinese = false;
    if (replacedArchives || (!isPatched && !fs.existsSync(metaPath) && !fs.existsSync(ionAsarBakPath))) {
      result.bundledChinese = bundledChinese(result.resourcesPath);
      // Never write over an existing Simplified Chinese UI. This is a
      // preservation decision, not a claim about the account's language menu.
      result.hasNativeChinese = !!result.bundledChinese.ion?.some(code => /^zh-(?:CN|SG|Hans(?:-CN|-SG)?)$/i.test(code));
    }
    if (isPatched) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        const current = localizationFingerprint();
        result.needsUpdate = !!result.patchStale || meta.toolkitVersion !== current.toolkitVersion || meta.dictionaryDigest !== current.dictionaryDigest;
      } catch (_) { result.needsUpdate = true; }
    }
  }

  if (!result.version && result.resourcesPath) {
    const archive = path.join(result.resourcesPath, 'app.asar');
    if (fs.existsSync(archive)) {
      try { result.version = JSON.parse(require('@electron/asar').extractFile(archive, 'package.json')).version || null; } catch (_) {}
    }
  }

  return result;
}

module.exports = {
  getClaudeInstallation
};
