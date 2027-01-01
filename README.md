# Claude 桌面端中文汉化工具包

<p align="center">
  <a href="https://github.com/yiheng8023/claude-chinese/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/yiheng8023/claude-chinese/ci.yml?branch=main&label=CI&logo=github" alt="CI Status"></a>
  <a href="https://github.com/yiheng8023/claude-chinese/releases/latest"><img src="https://img.shields.io/github/v/release/yiheng8023/claude-chinese?color=blue&label=Release" alt="Latest Release"></a>
  <a href="https://github.com/yiheng8023/claude-chinese/releases"><img src="https://img.shields.io/github/downloads/yiheng8023/claude-chinese/total?style=flat&color=3388ff&logo=github&label=Downloads" alt="Total Downloads"></a>
  <a href="https://github.com/yiheng8023/claude-chinese/stargazers"><img src="https://img.shields.io/github/stars/yiheng8023/claude-chinese?style=flat&logo=github&color=ffaa00" alt="GitHub Stars"></a>
  <a href="https://github.com/yiheng8023/claude-chinese/network/members"><img src="https://img.shields.io/github/forks/yiheng8023/claude-chinese?style=flat&logo=github&color=grey" alt="GitHub Forks"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.x%20(Rec%20%3E%3D22.12)-brightgreen?logo=node.js" alt="Node Version">
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Platform Support">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/yiheng8023/claude-chinese?color=green" alt="License"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> | <a href="README.en.md">English</a>
</p>

用于 Anthropic **Claude Desktop** 的可恢复中文汉化工具包。当前适配 Windows 和 Linux x64 **20.12914.0**。如果客户端尚未升级，请继续使用[对应版本的汉化包](https://github.com/yiheng8023/claude-chinese/releases)。

> **Windows 10 / 11（x64）** 请从 [Anthropic 下载 Claude Desktop Win32（Squirrel）版](https://releases.claude.com/api/desktop/win32/x64/exe/latest/redirect)，然后按 [快速开始](#快速开始) 安装汉化。

---

## 🌟 核心特性

- **沿用原生 i18n**：增量挂载中文资源，保留官方英文或源码内嵌原文作为回退，不伪造缺失的 `i18n/en-US.json`。
- **多层资源覆盖**：涵盖原生 Shell 菜单、主进程门控词库（`secret:*`）、Ion/Web 主界面、`frame-shell` 独立窗口壳层、动态模型说明与第三方推理折叠长文档。
- **结构化与锚点匹配**：按代码结构定位主进程语言注册与首屏词库预加载。限定界面补丁只在已核对的模块中生效，并按需核对同一模块内的业务锚点。
- **统一术语与校验**：区分 Diff（差异）与 Change（变更）、Branch（分支）与 Fork（分叉），保留配置键、模型 ID 和协议名；使用 ICU 解析器校验语法与占位符，并对修改后的 JS 执行语法检查。
- **可恢复安装**：在临时目录完成准备与校验后替换目标文件，前置保存恢复记录并保留同版本原版备份；检测文件 SHA-256、工具版本与词库摘要，拒绝混用旧备份覆盖新版官方客户端。
- **克制边界**：不创建镜像客户端，不改动 Cowork 安装资格、CC Switch 路由或官方更新机制。

---

## 📋 前置要求

1. **操作系统**：
   - **Windows**：Windows 10 / 11（x64），支持官网 Win32（Squirrel）安装、兼容的散装布局与独立测试副本。
   - **macOS**：macOS 12+（Apple Silicon 及 Intel），支持散装资源布局。
   - **Linux**：支持官方 x64 `.deb` 解包后的 ASAR 布局和兼容的散装资源布局。官方要求与下载方式见 [Anthropic Linux 安装说明](https://support.claude.com/en/articles/10065433-install-claude-desktop)。
2. **Node.js 环境**：
   - 推荐 **Node.js ≥ 22.12.0 LTS**（零警告原生支持）；兼容最低 **Node.js ≥ 20.x**（依赖 `@electron/asar` 声明 `>=22.12.0`，低于 22.12.0 时安装可能提示 `EBADENGINE`，若启用 `engine-strict=true` 则会被阻断）。
   - 在终端运行 `node -v` 检查版本，未安装请前往 [Node.js 官网](https://nodejs.org/) 下载。
3. **官方客户端形态**：
   - Windows 请使用上方链接的 Win32（Squirrel）安装器（默认根目录 `%LOCALAPPDATA%\AnthropicClaude`）。微软商店与通用 `ClaudeSetup.exe` 部署的 MSIX 受系统保护，本项目不支持原位汉化。详情参见 [Claude Windows 部署说明](https://support.claude.com/en/articles/12622703-deploy-claude-desktop-for-windows)。

---

## 🚀 快速开始

### 方式一：安装脚本

#### Windows

1. 安装官方 Win32 版并启动一次，在“关于”中核对版本。先打开账户菜单中的 **Language（语言）**。如果能直接选择简体中文，请优先使用官方选项。
2. 保存工作并完全退出 Claude，运行本项目根目录的 `install.bat`（如果同时装着 MSIX，可执行 `install.bat --path "%LOCALAPPDATA%\AnthropicClaude"`）。
3. 恢复官方英文时，退出 Claude 后运行 `uninstall.bat`（如安装时指定了 `--path`，请传入相同路径）。
4. 平时通过开始菜单或原快捷方式启动；如需手动生成指向官方 Squirrel 启动入口的快捷方式，可运行：
   ```bat
   node cli.js shortcut --path "%LOCALAPPDATA%\AnthropicClaude" --output "%USERPROFILE%\Desktop\Claude.lnk" --no-backup
   ```
   Claude 更新后，先核对语言菜单。如果仍需汉化，请使用适配该版本的工具重新运行 `install.bat`。

#### macOS / Linux

- **安装汉化**：`bash ./install.sh`
- **恢复英文**：`bash ./uninstall.sh`

便携安装或手动解包（含官方 Linux `.deb` 解包目录）请通过 `--path` 传入实际的 `resources` 目录，并在安装与还原时保持一致：

```bash
bash ./install.sh --path "/path/to/Claude Desktop/resources"
bash ./uninstall.sh --path "/path/to/Claude Desktop/resources"
```

在 Linux 上，`.deb` 解包后的资源目录通常为 `<解包目录>/usr/lib/claude-desktop/resources`。请保留同级的 `claude-desktop` 主程序并确保目录可写，退出客户端后执行脚本。补丁仅备份并修改 `app.asar` 与 `ion-dist.asar`，不修改 Linux 主程序。

官方 x64 `.deb` **20.12914.0** 已在 Ubuntu（WSL 2）解包副本上验证安装、词库覆盖和逐字节还原。Bazzite 45（KDE Plasma Wayland）的[实机反馈](https://github.com/yiheng8023/claude-chinese/issues/2#issuecomment-7301434765)对应旧版 **6.28899.6**。

### 方式二：CLI 命令行

安装脚本在缺少依赖时会自动执行 `npm ci --ignore-scripts`。首次直接使用 CLI 前请先运行 `npm ci`：

```bash
# 查看客户端与汉化状态
node cli.js status

# 前置环境健康预检（Node 版本、路径、进程与写权限）
node cli.js check

# 安装汉化（多版本并存或测试副本请加 --path）
node cli.js install

# 监听词库与当前资源目录
node cli.js watch

# 启动客户端（Windows Squirrel 版通过官方入口启动）
node cli.js launch

# 上游文本漂移分析
node cli.js drift

# 还原为官方英文原版
node cli.js restore
```

---

## ⚠️ 使用须知与常见问题

- **数字签名与安全边界**：补丁会修改 ASAR 及 Windows 主程序内的完整性记录，**原发布者数字签名会失效**，安全软件或企业设备策略可能拦截操作。工具始终保留 Electron Fuse 4 开启状态，不关闭系统防护。请保留同版本原版备份。
- **事务与回滚范围**：安装前会先准备并校验全部目标文件。发现未完成事务时会中止后续写入并保留恢复记录；断电、系统调用中途中止或外部进程并发写入不属于自动回滚保证范围。
- **官方自带中文**：若客户端原版语言菜单已提供简体或繁体中文，可先检查常用界面与第三方推理设置是否满足需求。本工具提供的语言项为 **中文（中国）**，安装时会保留客户端自带的简体与繁体外壳词库。
- **安装后仍显示英文**：打开左下角账户菜单，选择 **Language → 中文（中国）**。若语言选择器停留在加载状态，保存工作后关闭该窗口并按 **F5** 重新加载。
- **常见术语约定**：
  - 账户菜单中的 **设置**（Settings）打开常规设置，**配置第三方推理**（Setup）打开独立的推理配置窗口。
  - 侧边栏的“分区”用于手动整理会话，“文件夹”可作为自动分组依据；“工作区”与“环境”保持各自含义。
  - Code 的 `Routines` 与 `Scheduled tasks` 统一译为“定时任务”；`Plan` 在权限菜单译为“计划”，在计费界面译为“套餐”。
  - 官方功能名（如 `Unified Claude`、`Ultracode`）及应用名/按键标识（如 `Windows Terminal`、`Backspace`）保留原文。

---

## 📋 版本适配说明

### 已发布版本 v1.3.19（20.12914.0）

- **覆盖范围**　Windows 和 Linux x64 共用 **46,408** 个界面消息键。审计核对 **268** 个桌面模块中的 **25,580** 条消息、**1,912** 条主进程条件消息和 **269** 篇推理配置说明。
- **场景用语**　明确项目回复能否自动继续、权限适用的会话范围，以及保留期限对文件的影响。保留官方简体和繁体中文外壳资源。
- **维护**　限定内置技能说明的翻译范围，保留自定义名称。输出风格改用宿主消息键，清理重复的外壳词条和过期的配置警告。

### 已发布版本 v1.3.18（20.10192.1）

- **版本选择**　Windows 和 Linux x64 本版均适配 **20.10192.1**。仍使用 Windows **20.3155.2**、**20.3155.1** 或 Linux **6.28899.6** 的用户可继续使用 [v1.3.16](https://github.com/yiheng8023/claude-chinese/releases/tag/v1.3.16)。请保留与客户端版本匹配的原版备份。
- **场景用词**　权限菜单的 `Plan` 显示为“计划”，订阅页显示为“套餐”。`Code` 按场景区分产品名、代码和验证码。项目讨论串、评论串、邮件会话分开处理，Git 的“贮藏”和“暂存”也各有对应操作。
- **覆盖范围**　两端共用 **46,289** 个主界面、独立窗口与内嵌消息键。审计核对 **208** 个桌面模块中的 **18,034** 条消息，另检查 **1,832** 条主进程条件消息和 **262** 篇推理配置说明。
- **词库维护**　移除旧版专用译文和补丁规则，复用经校验的官方简体中文外壳译文。分别校验两端原版文件的哈希，并检查缺译、过期键和安装后写入的内容。安装、覆盖和还原继续校验备份与文件完整性。

### 已发布版本 v1.3.17（20.10192.1）

- **外壳层**新增 2 条官方 `zh-Hans.json` 未覆盖词条（`ZsohOqOTmK`、`pL1+CmvJlk`），同步 `dict/en-US.base.json` 至 **1,384** 条。
- **主进程门控词库与安装后英文回退修复**：新增 `dict/gated-zh-CN.json`（完整覆盖 **1,832** 条 `secret:*` 门控消息），在 `core/shell-locale.js` 注册 `zh-CN` 白名单与懒加载模块（`.vite/build/gated-zh-CN.js`），并在 `core/first-paint.js` 修复渲染进程门控词库回退导致的安装/更新后英文死锁问题。
- **主界面与独立窗口全量词库**：向 `dict/ion-zh-CN.json` 纯增量新增 **18,036** 条译文（总量达 **65,968** 条），实现对 `20.10192.1` 全部 **44,267** 个主界面键、**3,225** 个 `frame-shell` 键及 **2,019** 个 `inlineOnly` 额外键的 100% 覆盖，并修复 `frame-shell/zh-CN.json` 遗漏非主词库键的问题。
- **第三方推理折叠说明**：补译 **35** 篇新增、改写及动态生成正文，AST 覆盖全部 **262** 篇活跃文档（含全部 11 处动态/包装调用展开出的 14 篇，同步更新 `activeHelpHashes`）；更新 `core/deprecation-ui.js` 与 2 条 `dict/deprecation-zh-CN.json` 预警说明。
- **限定上下文界面补丁**：更新 95 条既有规则的源码文件映射与 9 条变量/文本改写，新增 7 条配置校验提示（`dict/scoped-ui-zh-CN.json` 合计 **102** 条）；在首屏引导映射中登记 `20.10192.1`（`shared-32-C-qa5qCI.js`）。
- **零盲区审计门禁**：新增 `tools/audit-gated-messages.js` 与 `tools/audit-full-catalog.js`，升级 `tools/audit-inference-help.js` 支持动态调用 AST 求值与 `activeHelpHashes` 核对，全部纳入 `npm run audit`；保持审阅基线 **208** 个桌面模块、**17,950** 条消息（含 **43** 个按需加载模块 / **2,469** 条消息），`app.asar` 与 `ion-dist.asar` 新增 `20.10192.1` 归档头策略并保留既有策略。

### 已发布版本 v1.3.16（20.3155.2）

- `20.3155.2` 为 `20.3155.1` 的构建重打包版本，外壳、主界面、独立窗口、动态词条与折叠配置说明均无文本变更。
- 更新 `app.asar` 与 `ion-dist.asar` 归档头策略，并通过 `compatibleHeaderSha256s` 保持对 `20.3155.1` 的兼容。
- 同步 41 个按需加载模块中 33 个重建后的源码 SHA-256 指纹，并在首屏引导映射中登记 `20.3155.2`。
- 审阅范围维持 205 个桌面模块、17,443 条消息与 248 篇配置说明。

<details>
<summary>展开历史版本适配记录（6.28899.2 ~ 20.3155.1）</summary>

- **20.3155.1**：界面词库新增 3,709 条、修订 17 条（覆盖主界面 1,171 个与独立窗口 105 个新增键，共用 103 个），核查 41 个按需加载模块的 2,709 条消息并补齐 1,815 个键；合计审阅 205 个模块、17,443 条消息与 248 篇配置说明；`node cli.js status` 分开报告外壳与主界面随附中文词库，若原版主界面已附带简体中文词库则跳过安装与还原。

- **19.56994.1**：适配移除 `i18n/en-US.json` 的新布局（源码内嵌英文提取与 `variantIds` 多义词区分），新增 `frame-shell` 独立窗口壳层汉化，首屏加载与限定界面补丁改用结构化/内容锚点匹配并移除失效调试菜单补丁；外壳补译 12 条，Ion 主界面新增 1,264 条、修订 3 条（审阅 133 个模块 / 12,742 条消息），折叠说明补译 30 篇（合计 235 篇），同步更新 `builtin-api-skills-zh-description`、`builtin-popover-skills-zh-description` 与 `draft-design-system`。

- **19.39161.7**：新增 449 条主界面译文与 12 条外壳译文，涵盖输入框插件菜单、连接器工具、旧服务器兼容性预警（保留原时区与管理员报告原文）、产物文件夹与共享权限等；安装时保留原生简繁外壳词库并复用通过参数校验的同版本官方简体缺口补齐。
- **19.39161.4**：补齐“从头开始 → 最近”、“显示 → 完整列表”及会话导入、定时任务、开发服务器与用量预算条件提示，适配新版预加载词库流程，核对 233 篇配置说明。
- **19.28495.1**：适配首屏词库加载流程，补齐“从头开始”、个性化问候、权限模式子菜单和标签页“调整顺序”，新增按英文原文区分同 ID 多义词机制。
- **19.9903.0 / 19.9903.1**：新增 146 条外壳文案、1,228 条界面文案、1 条动态文案和 34 篇配置说明；实现本地中文首屏词库预加载（最多等待 2 秒，失败或超时自动回退英文）。
- **18.57950.2**：补齐原生菜单、自动压缩、浏览器预览与标注、自动模式引导与 26 篇配置说明，适配新版内置技能列表。随附 Claude Code 2.1.341。
- **18.35363.0 / 18.35363.2**：补齐 89 条外壳文案、861 条界面文案与 18 篇配置说明，覆盖搜索、浏览器设置、HTML 预览、工具阻止计数与 SSH/WSL 连接失败状态。
- **18.19841.1**：补齐 57 条外壳文案、683 条界面文案与 75 篇配置说明。随附 Claude Code 2.1.334。
- **6.28899.2 / 6.28899.6**：增补 214 条外壳文案、194 条界面文案与 53 篇配置说明，覆盖产物应用、第三方推理、MCP、SSH 与托管设置；当时的 Linux `.deb` 实机验证使用 6.28899.6。

</details>

```mermaid
flowchart LR
    A[官方新版本] --> N[官方入口更新与启动]
    A --> B[比对归档资源与官方日志]
    B --> C[补译新增与变更项并校验 ICU 与术语]
    C --> D[隔离副本验证安装、启动与字节级还原]
```

---

## 🧪 自动化测试与质量保证

CI 在 Windows、macOS 与 Ubuntu（Node.js 20.x / 22.x / 24.x）上自动执行依赖安全审计、全量测试、兼容矩阵、内容审计与漂移扫描。每日定时巡检哨兵运行于 Windows + Node.js 22.x。

```bash
# 核心测试套件（含双 ASAR 及无 en-US.json 新布局事务回归）
npm test

# AST 语法完整性与防黑屏检查
npm run test:ast

# 上游兼容矩阵与拓扑变异测试
npm run test:matrix

# 本地化一致性、折叠说明、UI 覆盖、门控词库与全量词库审计
npm run audit

# 单独校验已审阅桌面模块覆盖（20.12914.0，268 个模块 / 25,580 条消息）
npm run audit:ui

# npm 依赖安全审计（中危及以上或查询失败返回非零）
npm run audit:deps

# 实机字节级核验（检查 ASAR、备份、完整性哈希、frame-shell 注册与 Fuse 4）
npm run verify:client -- "<安装根目录>"
```

`@electron/asar` 等依赖的锁定版本见 [package-lock.json](package-lock.json)。`npm run audit:deps` 依赖 npm 公告服务，若查询失败会阻断检查，并不代表发现新漏洞。

- **字典完整性 (`test/verify-dict.js`)** 检查 `dict/en-US.base.json` 的 1,216 条基线和 `dict/zh-CN.json`，确保结构完整、无空值且无乱码替换字符。
- **ICU 语法防火墙 (`test/test-icu.js`)**：解析全部词库 ICU 语法，并在存在宿主资源时对照真实英文校验占位符与分支。
- **生命周期与事务回归 (`test/test-restore-cycle.js` / `test/test-asar-lifecycle.js` / `test/test-asar-transaction.js`)**：验证安装、幂等重装、失败回滚、升级防旧备份降级、原生简繁保留及无 `i18n/en-US.json` + `frame-shell` 新布局。
- **跨平台探测 (`test/test-cross-platform-live.js`)**：在 Windows / macOS / Linux 验证自动探测与散装布局注入还原。
- **AST 语法防火墙 (`test/test-ast-syntax.js`)**：对修改后的前端 JS 执行严格的 `node --check` ESM 语法检查。
- **兼容矩阵与变异测试 (`tools/upstream-compatibility-matrix.js`)**：模拟混淆变异并核查活跃补丁与主进程语言注册匹配状态。若本机 ASAR 汉化待更新且有完整的哈希清单，兼容矩阵和 JS 漂移扫描会使用经校验的原版备份，并标明检查来源。
- **全维度一致性审计 (`tools/ultimate-consistency-audit.js`)**：检查 Effort、审批模式、高频动词、Fork/Branch 与 Diff/Change 隔离、ICU 变量、HTML 标签对称性与状态机枚举。

---

## 📁 仓库结构

```text
claude-chinese/
├── .github/workflows/
│   ├── ci.yml                         # 跨平台 CI 自动化测试流水线
│   └── upstream-matrix-sentinel.yml   # 每日兼容矩阵与依赖安全巡检哨兵
├── dict/                              # 汉化词库与平台配置
│   ├── en-US.base.json                # 外壳层自译英文基线（1,216 条）
│   ├── zh-CN.json                     # Shell 壳层中文词典
│   ├── ion-zh-CN.json                 # Web/Ion 核心 UI 与 frame-shell 共用词典
│   ├── dynamic-zh-CN.json             # 动态模型特性与徽标词典
│   ├── gated-zh-CN.json               # 主进程门控词库（1,912 条 secret:* 词条）
│   ├── long-docs-zh-CN.json           # 第三方推理折叠长文档词典
│   ├── scoped-ui-zh-CN.json           # 限定模块和上下文的界面补丁（102 条）
│   ├── deprecation-zh-CN.json         # 配置与服务器兼容性预警译文
│   └── catalog-policy.json            # 按原版归档选择额外键与活跃说明哈希
├── core/                              # 注入、探测与事务引擎
│   ├── patcher.js                     # 核心注入与还原引擎
│   ├── catalogs.js                    # 英文目录读取、源码提取与策略合并
│   ├── asar-transaction.js            # 双 ASAR 事务暂存、恢复记录与回滚
│   ├── file-replacement.js            # 同目录文件替换与刷盘校验
│   ├── launch-lock.js                 # 启动与写入互斥锁
│   ├── msix-detector.js               # 跨平台安装路径与状态探测
│   ├── squirrel-installation.js       # Windows Squirrel 发行索引识别
│   ├── localization-state.js          # 工具版本与词库摘要指纹
│   ├── localization-target.js         # 受保护安装拦截
│   ├── first-paint.js                 # 结构化首屏词库预加载与门控回退补丁
│   ├── scoped-ui.js                   # 限定模块与业务锚点的界面补丁
│   ├── skill-descriptions.js          # 内置技能简介与来源判定
│   ├── deprecation-ui.js              # 兼容性预警本地化补丁（保留原始报告）
│   ├── shell-locale.js                # 主进程语言与门控词库加载注册、原生简体回退
│   ├── permissions.js                 # Windows ACL 权限检查与收敛
│   ├── preflight.js                   # 前置环境健康预检
│   ├── windows-package.js / .ps1      # Windows 注册包检测辅助
│   ├── windows-official-repair.ps1    # Windows 官网待注册更新修复脚本
│   └── windows-shortcut.js / .ps1     # Windows 快捷方式创建工具
├── test/                              # 自动化回归测试套件与精简快照（fixtures/）
│   ├── fixtures/                      # 20.12914.0 桌面模块与推理说明快照
│   ├── verify-dict.js                 # 字典语法与完整性断言
│   ├── test-icu.js                    # ICU 语法与宿主英文对照校验
│   ├── test-icu-structure.js          # 嵌套 ICU 结构校验
│   ├── test-restore-cycle.js          # 散装布局安装、幂等与还原回归
│   ├── test-cross-platform-live.js    # 跨平台探测与沙盒布局测试
│   ├── test-ast-syntax.js             # ESM AST 语法防火墙测试
│   ├── test-asar-lifecycle.js         # ASAR 生命周期与 Fuse 4 完整性回归
│   ├── test-asar-transaction.js       # 事务回滚、升级保护与无 en-US.json 新布局测试
│   ├── test-asar-dependency-compat.js # @electron/asar 打包兼容测试
│   ├── test-dependency-security.js    # glob/minimatch 依赖安全回归
│   ├── test-corrupt-archives.js       # 损坏归档拦截测试
│   ├── test-file-replacement.js       # 文件替换原子性测试
│   ├── test-shell-locale.js           # 主进程语言注册与原生简体回退测试
│   ├── test-first-paint.js            # 首屏预加载结构化匹配测试
│   ├── test-scoped-ui.js              # 内容锚点限定补丁与兼容性预警测试
│   ├── test-long-docs-safety.js       # 长文档查找安全与原型隔离测试
│   ├── test-reported-localization.js  # 核心译文、排版、富文本与平台策略回归
│   ├── test-ui-coverage.js            # AST 消息采集与覆盖率规则测试
│   ├── test-cli-safety.js             # CLI 边界与受保护安装拦截测试
│   └── test-windows-launch.js         # Windows 启动、修复与快捷方式测试
├── tools/                             # 审计、兼容矩阵与诊断工具
│   ├── upstream-compatibility-matrix.js # 事前兼容矩阵与混淆变异测试
│   ├── drift-detector.js              # 上游版本漂移分析
│   ├── comprehensive-audit.js         # 字典、HTML 标签、专有名词与 ICU 审计
│   ├── ultimate-consistency-audit.js  # 8 项全局术语与一致性深度体检
│   ├── audit-inference-help.js        # 第三方推理折叠说明 AST 与活跃哈希核查
│   ├── audit-ui-coverage.js           # 已审阅桌面模块源码指纹与译文核查
│   ├── audit-gated-messages.js        # 主进程门控词库完整性与一致性审计
│   ├── audit-full-catalog.js          # 渲染进程全量主词库、frame-shell 与 inlineOnly 覆盖审计
│   ├── ui-coverage.js                 # AST 消息采集与校验核心库
│   ├── icu-validator.js               # ICU 解析与对比校验器
│   ├── native-translation.js          # 原版资源校验与补丁命中判定
│   ├── verify-client.js               # 已安装客户端字节级核验
│   └── compile-zh-dict.js             # 外壳词库编译校验脚本
├── docs/assets/sponsoring/            # 赞助二维码资源
├── cli.js                             # 跨平台 CLI 入口
├── install.bat / install.sh           # 安装脚本
├── launch.bat                         # Windows 启动脚本
├── uninstall.bat / uninstall.sh       # 还原脚本
├── package.json / package-lock.json   # 项目清单与依赖锁文件
├── CONTRIBUTING.md                    # 贡献指南
├── CODE_OF_CONDUCT.md                 # 行为准则
├── SECURITY.md                        # 安全策略
├── LICENSE                            # MIT 开源许可证
└── README.md / README.en.md           # 中英双语说明文档
```

---

## 💖 自愿赞助与支持

如果 Claude 中文汉化项目对你的工作与日常开发有所帮助，并且你愿意支持本项目的持续维护、文档优化、自动化测试与版本迭代，诚挚感谢任意金额的自愿赞助。赞助完全自愿，不构成任何服务级承诺。

- **人民币赞助**：可扫描下方微信支付或支付宝收款码。
- **跨境赞助 / 其他币种**：可以使用 **[PayPal 赞助链接](https://www.paypal.com/ncp/payment/LNTF8KXGJXMZY)**。实际可用币种、付款方式与换汇以 PayPal 结算页为准。

付款前请核对结算页面显示的收款方。感谢你对开源项目的认可与支持！

<table>
  <tr>
    <td align="center"><strong>微信支付（人民币）</strong><br><img src="docs/assets/sponsoring/wechat-pay.png" alt="微信支付自愿赞助收款码" width="260"></td>
    <td align="center"><strong>支付宝（人民币）</strong><br><img src="docs/assets/sponsoring/alipay.png" alt="支付宝自愿赞助收款码" width="260"></td>
  </tr>
</table>

---

## 👥 贡献者

诚挚感谢所有为本项目贡献代码、反馈问题、完善词库与文档的开发者们！

<p align="center">
  <a href="https://github.com/yiheng8023/claude-chinese/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=yiheng8023/claude-chinese" alt="Contributors" />
  </a>
</p>

---

## 📈 Star 增长趋势

[![Star History Chart](https://api.star-history.com/svg?repos=yiheng8023/claude-chinese&type=Date)](https://star-history.com/#yiheng8023/claude-chinese&Date)

---

## ⚠️ 免责声明与合规说明

1. **非官方项目**：本项目为社区发起的开源本地化辅助工具，**非 Anthropic 官方产品**，与 Anthropic, PBC 及其关联公司无官方从属或背书关系。
2. **商标声明**：`Claude`、`Anthropic`、`DeepSeek` 等相关商标、产品名称及版权均归其各自所有者所有。
3. **合法使用**：本项目仅供个人学习、技术研究及中文本地化辅助使用。本项目**绝不分发**任何官方专有二进制资产，所有修改均在用户本地客户端完成。
4. **安全与隐私**：本项目**不包含**任何遥测上报、网络后门或用户凭据读取逻辑。代码 100% 开源透明。

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 协议开源。
