# Claude Chinese Localization Toolkit (claude-chinese)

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

A recoverable Chinese localization toolkit for Anthropic **Claude Desktop**. The supported Windows client version is **19.39161.7**.

> **Windows 10 / 11 (x64)** users can [download Claude Desktop Win32 (Squirrel) from Anthropic](https://releases.claude.com/api/desktop/win32/x64/exe/latest/redirect) and follow the [Windows quick start](#windows) to install the localization.

---

## 🌟 Key Features

- **Native i18n overlays**: generate Chinese catalogs incrementally while keeping official English catalogs as fallback.
- **Reviewed terminology**: distinguish Diff from Change and Branch from Fork; preserve configuration keys, model IDs and protocol names where appropriate.
- **Four catalog layers**: Shell, Ion, dynamic model descriptions and foldable help. Historical translations and terminology are kept for compatibility.
- **Expanded help checks** cover 233 third-party inference configuration help texts in the current Windows build, preserving keys, code, and links.
- **Resilient locale registration**: recognize the main-process locale-map structure without depending on minified symbol names; fail explicitly if registration cannot be verified.
- **Recoverable installation**: stage and verify both ASARs and the executable, then stage complete files beside each target before replacement; persist recovery records before the first write, verify full hashes after rollback, and retain matching original backups.
- **Update detection**: verify file SHA-256, toolkit version and dictionary digest. Prefer a coherent new official installation over stale backups; reject mixed versions and unknown modifications.
- **Actual validation**: parse ICU messages, nested arguments, format types and select branches while allowing Chinese plural grammar; syntax-check modified renderer and main-process JavaScript.
- **Bounded scope**: no mirror client, Cowork eligibility changes, CC Switch routing changes or replacement updater. Save work and exit a running client before patching.

---

## 🗺️ Project Scope and Structure

This project localizes the client UI through four layers: native Shell menus, Ion/Web UI, dynamic model descriptions and foldable long documents. Third-party inference settings are in scope for translation; routing, credential management and account features remain with the client and existing tools such as CC Switch.

This update supports the official Windows **19.39161.7** Squirrel client. Linux supports the ASAR layout in Anthropic's x64 `.deb` packages. Existing loose-resource layouts on macOS and Linux remain supported.

---

## 📋 Prerequisites

1. **Supported Operating Systems**:
   - **Windows**: Windows 10 / 11 (x64). Localization supports Squirrel installations, compatible loose layouts, and independent test copies.
   - **macOS**: macOS 12+ (Apple Silicon M-series & Intel chips)
   - **Linux**. Supports the extracted ASAR layout from official `.deb` packages and compatible loose-resource layouts. Official `.deb` testing covers x64. See Anthropic's instructions for system requirements and downloads. [Install Claude Desktop on Linux](https://support.claude.com/en/articles/10065433-install-claude-desktop)
2. **Node.js Runtime Environment**:
   - **Node.js (Recommended >= 22.12.0 LTS, Minimum Compatible >= 20.x)** with `npm`.
   - Run `node -v` to verify. If not installed, download the LTS release from [Node.js Official Website](https://nodejs.org/).
   - ⚠️ **Engine Dependency Compatibility Note**:
     - **Recommended Baseline (Zero Warning)**: **Node.js ≥ 22.12.0** (Node 22 LTS or Node 24+). The underlying archive dependency `@electron/asar` declares `engines.node: ">=22.12.0"`, providing a native, zero-warning installation and execution environment.
     - **CI compatibility**: CI covers Node.js 20, 22, and 24. Below Node.js 22.12.0, dependency installation may emit `EBADENGINE` or fail with `engine-strict=true`.
3. **Official Claude Desktop installed**. On Windows, use the Win32 (Squirrel) installer above. Its installation root is `%LOCALAPPDATA%\AnthropicClaude`. The general-purpose `ClaudeSetup.exe` and Microsoft Store can deploy MSIX, which this toolkit does not localize in place. Unified Claude combines Chat and Cowork in one interface. Windows features that depend on the virtual machine service follow Anthropic's deployment requirements. [Claude Windows deployment guide](https://support.claude.com/en/articles/12622703-deploy-claude-desktop-for-windows) · [Desktop configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog)

---

Patching changes ASAR files and integrity records in the Windows executable, **invalidating the original publisher signature**. Security software or device policy may reject the operation. Electron Fuse 4 stays enabled; the toolkit does not disable protection or create a second client. Tests cover incomplete staging, replacement denial, rollback and process termination after a single file replacement. Multi-file commits are not atomic; an unfinished transaction blocks later writes and retains recovery records. Power loss, termination inside a replacement system call and concurrent external writers are outside the verified automatic rollback guarantee. Retain original backups.

If the original Language menu offers Simplified or Traditional Chinese, check your usual screens and third-party inference settings first. The option added by this toolkit is **中文（中国）**.

If the interface stays in English, open the account menu at the bottom left and choose **Language → 中文（中国）**. If the picker keeps loading, save your work, dismiss the picker, and press **F5** to reload. We verified this with third-party inference on Windows 19.39161.4 and 19.39161.7. The interface stayed in Chinese after a full exit and relaunch.

The install scripts run `npm ci --ignore-scripts` when dependencies are missing. Before using the CLI directly for the first time, run `npm ci`, then apply the localization with `node cli.js install` or `npm run patch`.

On a Windows test machine, we used Anthropic's Win32 update package to install 18.35363.0, reapplied the localization, and cold-started the Chinese interface through the existing Squirrel shortcut.

We also launched a Cowork task from the unified Claude entry on Windows x64 Win32 6.6395.0 with third-party inference configured through CC Switch. The client logged successful task completion, and we verified the generated CSV row by row. This result covers the tested setup and file-generation task.

The 6.28899.2 update adds 214 native shell strings, 181 interface strings, and 53 configuration help translations. It covers changes to artifact apps, third-party inference, MCP, SSH, and managed settings, and updates the module scopes for context-specific translations. Configuration help preserves the original keys, code, and links. [Desktop changelog](https://claude.com/docs/cowork/changelog#v6-28899-2) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog#v6-28899-2)

The 6.28899.6 update adds 13 translations for new messages, the SSH session picker, and accessibility labels. It rebinds 59 context-specific translations to the current modules. The 180 reviewed configuration help texts are unchanged from 6.28899.2 and use the existing translations. [Desktop changelog](https://claude.com/docs/cowork/changelog#v6-28899-6) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog#v6-28899-6)

The 18.19841.1 update adds 57 native Shell strings, 683 interface strings, and 75 expanded help translations for third-party inference. It updates the module scopes for 59 context-specific translations. The build bundles Claude Code 2.1.334. Self-managed SSH hosts also need this version. [Desktop changelog](https://claude.com/docs/cowork/changelog#v18-19841-1) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog#v18-19841-1)

The 18.35363.0 update adds 89 native shell strings, 728 interface strings, and 18 expanded help translations. The UI translations cover search, browser settings, keyboard shortcuts, and third-party inference, as well as skipped or paused scheduled tasks, gateway request refusals, permission-mode timeouts, and SSH and WSL connection failures. That build bundles Claude Code 2.1.335. [Desktop changelog](https://claude.com/docs/cowork/changelog#v18-35363-2) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog#v18-35363-2)

All three English catalogs in 18.35363.2 match 18.35363.0. This update translates 133 messages shared by both builds, including HTML preview in the Files pane, failed and blocked tool counts, session reconnects, and search states.

The 18.57950.2 update covers native menus, automatic compaction, browser previews and annotations, Auto mode setup, and third-party inference settings. It translates 26 new or revised help texts and supports the new built-in skill list structure. This build bundles Claude Code 2.1.341. [Desktop changelog](https://claude.com/docs/cowork/changelog#v18-57950-2) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog#v18-57950-1)

The 19.9903.0 and 19.9903.1 updates together add 146 shell strings, 1,228 UI strings, one dynamic string, and 34 third-party inference help texts. In 19.9903.1, the local Chinese interface starts loading its catalog early and waits up to two seconds before the first render. It renders as soon as the catalog is ready and can fall back to English on failure or timeout.

Version 19.28495.1 updates catalog loading before the first render and translates “Start from scratch”, personalized greetings, the session permission menu, and tab reordering. It also updates third-party inference help and checks the English source when a message ID has different meanings across versions.

Version 19.39161.4 translates “Recent” in the “Start from scratch” menu and “Lists in full” under the sidebar’s “Show” submenu. It also covers conditional messages for session imports, scheduled tasks, development servers, usage, and pooled budgets. This update adapts first-render loading to the new catalog format and checks 233 third-party inference help texts.

Version 19.39161.7 adds 449 translations covering the “Add or manage plugins” action in the composer, connector tools, device selection, server compatibility warnings, SSH and third-party inference notices, artifact folders and sharing permissions, projects, and task check-ins. Localized notices preserve the original time zone, host names, and configuration keys. Copy report still gives administrators the original text generated by Claude. The installer preserves the built-in Simplified and Traditional Chinese shell catalogs. It adds 12 shell translations and fills 570 gaps with Simplified Chinese entries from the same build after checking their placeholders.

In the account menu, **设置** (Settings) opens general settings and **配置第三方推理** (Setup) opens the separate inference configuration window. Sidebar sections let you organize sessions manually, while folders can group sessions automatically. Workspaces and environments keep distinct labels. App names and key labels such as Windows Terminal and Backspace retain their original spelling.

`npm run audit:ui` checks 258 reviewed modules and 14,169 UI messages against the original source fingerprints for 19.39161.7. It covers shared modules and messages referenced only in code. When the original Win32 archives match this build, the installer skips 14,567 inactive messages and 425 superseded help texts. Account, model, and service-delivered messages depend on the runtime environment. Official feature names such as `Unified Claude` and `Ultracode` are kept in English.

For upstream updates, compare the English catalogs and original UI module sources. Review dialogs, submenus, and error states by feature, and use `tools/audit-inference-help.js` to check the expanded help for third-party inference.

Claude Code formerly called Scheduled tasks “Routines.” Labels, actions, and notices for the same feature now use the same Chinese term, 定时任务. The translation preserves distinctions between local and cloud tasks and between trigger types. [Claude Code scheduled tasks](https://code.claude.com/docs/en/routines)

## 🚀 Quick Start

### Method 1: Installation Scripts

#### Windows

1. Download and install the official Win32 edition linked above. Open Claude and check in About that you have version **19.39161.7**.
2. Save your work and exit Claude completely, then run this project's `install.bat`. If MSIX is also installed, use `install.bat --path "%LOCALAPPDATA%\AnthropicClaude"` to select Win32. To restore English, run `uninstall.bat` with the same `--path` if you specified one.
3. Open Claude from the Start menu or a shortcut. Optionally run `node cli.js shortcut --path "%LOCALAPPDATA%\AnthropicClaude" --output "%USERPROFILE%\Desktop\Claude.lnk" --no-backup` to create a shortcut pointing to the official Squirrel launcher. Run the localization installer again after Claude updates.

#### macOS / Linux
- **Install Patch**: Run `bash ./install.sh` in the terminal
- **Restore English**: Run `bash ./uninstall.sh` in the terminal

For portable or manually unpacked installations, pass the actual `resources` directory with `--path`. Use the same path for installation and restoration, and quote paths that contain spaces.

```bash
bash ./install.sh --path "/path/to/Claude Desktop/resources"
bash ./uninstall.sh --path "/path/to/Claude Desktop/resources"
```

On Linux, the resource directory in an extracted official `.deb` is usually `<extraction directory>/usr/lib/claude-desktop/resources`. Keep the `claude-desktop` executable alongside `resources` and make sure the target directory is writable. Quit the target client before running the install or restore script. For everyday use, launch `claude-desktop` from the parent of `resources`. The patch backs up and modifies `app.asar` and `ion-dist.asar`. The Linux executable stays intact. Run `node cli.js status --path "/path/to/Claude Desktop/resources"` to check the selected path and patch status.

On Ubuntu (WSL 2), the official x64 `.deb` packages **5.11492.5** and **6.28899.6** passed patch installation, native window startup, and byte-for-byte restoration. On Bazzite 45 (KDE Plasma Wayland), **6.28899.6** also displayed Chinese in third-party gateway mode and returned to the original English UI after restoration. [Bazzite test report](https://github.com/yiheng8023/claude-chinese/issues/2#issuecomment-7301434765)

---

### Method 2: CLI Command Line Manager

```bash
# 1. Check current client and patch status
node cli.js status

# 2. Run comprehensive pre-flight health checks (Node version, client paths, file locks, and ACLs)
node cli.js check

# 3. Install the localization (use --path for a side-by-side Windows install or test copy)
node cli.js install

# 4. Optionally watch the current resource directory and catalogs (rerun install.bat after a Squirrel upgrade)
node cli.js watch

# 5. Launch the client (uses the official entry for the Windows Squirrel build)
node cli.js launch

# 6. Run upstream drift scan
node cli.js drift

# 7. Restore a compatible localization target
node cli.js restore
```

---

## 🧪 Automated Testing & Quality Assurance

CI checks resource layouts, installation, restoration, catalogs, and source code on Windows, macOS, and Ubuntu. A local Claude installation enables additional source checks and live verification.

```bash
# Run all core automated test suites (including ASAR rollback, update and restore regressions)
npm test

# Run AST syntax integrity and crash prevention test
npm run test:ast

# Run preflight upstream compatibility matrix and code topology mutation tests
npm run test:matrix

# Run comprehensive localization consistency and ICU terminology audit
npm run audit

# Check npm advisories (fail for moderate or higher severity, or query errors)
npm run audit:deps
```

See [package-lock.json](package-lock.json) for the resolved versions of `@electron/asar`, `glob`, and `minimatch`. Upstream dependency ranges now accept newer glob/minimatch releases, and the temporary overrides have been removed. The locked versions include fixes for GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249, GHSA-cf2h-pxjq-68xw and [GHSA-qxr8-q827-836c](https://github.com/isaacs/node-glob/security/advisories/GHSA-qxr8-q827-836c). Packaging enumerates from inside the source directory so braces or brackets in parent paths are not interpreted as globs. Tests cover traversal cancellation, pattern and ignore expansion limits, long-wildcard compilation work, special directory names, archive inventories, hidden files and multiple unpacked paths; macOS/Linux CI covers symbolic links.

Both regular CI and the daily sentinel run `npm run audit:deps`. `npm run audit` remains a localization audit and does not replace dependency security checks. The security check depends on the npm advisory service; query failures also block the check and do not by themselves indicate a new vulnerability.

- **Dictionary Integrity (`test/verify-dict.js`)**: Verifies baseline dictionary syntax, key-value integrity, and format specs (1,368 shell test baseline keys).
- **ICU Syntax Firewall (`test/test-icu.js`)**: Parse all messages and compare against actual installed English catalogs when available; explicitly mark missing upstream sources as skipped.
- **Lifecycle & Anti-Downgrade Verification (`test/test-restore-cycle.js`)**: Tests isolated install -> status assertion -> double-install idempotence -> pristine restoration, plus dedicated circuit breaker assertions preventing silent upstream update overwrites.
- **Cross-Platform Live Detector (`test/test-cross-platform-live.js`)**: Validates 0-argument system path detection and real sandbox injection/restore across Windows, macOS, and Linux runners.
- **AST Syntax Firewall & Black-Screen Crash Prevention (`test/test-ast-syntax.js`)**: Enforces strict Node.js ESM AST integrity checks across real and sandboxed JS bundles, preventing syntax errors from reaching production.
- **Preflight Compatibility Matrix & Mutation Testing (`tools/upstream-compatibility-matrix.js` / `npm run test:matrix`)**: Simulates extreme bundler minification mutations (variable renaming, arrow functions, Object.assign fallbacks), asserting code topology resilience against available upstream source and synthetic fixtures.
- **Ultimate Localization Consistency Audit (`tools/ultimate-consistency-audit.js` / `npm run audit`)**: Comprehensive audit of thinking efforts, approval workflows, action verbs, Fork vs Branch disambiguation, Diff vs Change isolation, and native state machine enum integrity (8 dedicated suites), reporting detected HTML, ICU and terminology discrepancies with failing exit codes.

---

For a localized Windows installation or test copy, run `npm run verify:client -- "<installation root>"` to check the archives, executable integrity, original backups, English catalog bytes and fuse state.

## 🔄 Self-Evolving Pipeline

```mermaid
flowchart LR
    A[Official release] --> N[Windows app updates and starts through its official entry]
    A --> B[Compare packaged resources and release notes]
    B --> C[Review added and changed strings, ICU and terminology]
    C --> D[Verify resource changes and restoration in an independent copy]
```

---

## 📁 Repository Structure

```text
claude-chinese/
├── .github/
│   └── workflows/
│       ├── ci.yml                    # Cross-platform (Windows/macOS/Linux) CI test pipeline
│       └── upstream-matrix-sentinel.yml # Preflight compatibility & mutation fuzzing daily sentinel
├── dict/                             # Core Chinese dictionaries
│   ├── zh-CN.json                    # Shell layer translation dictionary
│   ├── ion-zh-CN.json                # Web/Ion core UI dictionary
│   ├── long-docs-zh-CN.json          # Full foldable deep documentation guides
│   ├── dynamic-zh-CN.json            # Dynamic features & reasoning placeholders dictionary
│   └── scoped-ui-zh-CN.json          # Module- and source-context-limited UI text patches
├── core/                             # Core injection & architecture engine
│   ├── patcher.js                    # Multi-signature long docs engine, JS whitelist & baseline healing
│   ├── msix-detector.js              # Detects registered packages and other installation layouts
│   ├── squirrel-installation.js      # Resolves the current app from Squirrel's local release index
│   ├── permissions.js                # Windows ACL security permissions and elevation utility
│   └── preflight.js                  # Comprehensive environment health checker (Node/Client/Locks)
├── test/                             # Automated regression test suites
│   ├── verify-dict.js                # Dictionary syntax and integrity assertions
│   ├── test-icu.js                   # 42,000+ entries ICU placeholder and terminology protection
│   ├── test-restore-cycle.js         # Install/restore lifecycle & silent update anti-downgrade assertions
│   ├── test-cross-platform-live.js   # 0-argument path detection & sandbox injection tests
│   ├── test-ast-syntax.js            # AST syntax integrity and crash prevention assertions
│   └── test-ui-coverage.js           # Message coverage, source drift, retained text and rich-text regressions
├── tools/                            # Automation engineering and compatibility toolchains
│   ├── upstream-compatibility-matrix.js # Preflight multi-version compatibility matrix & mutation fuzzer
│   ├── drift-detector.js             # Upstream text diff extraction & drift detector (scan:drift)
│   ├── comprehensive-audit.js        # Full-dimension localization quality & technical enum audit (audit)
│   ├── ultimate-consistency-audit.js # Global terminology, ICU variables & HTML symmetry deep audit
│   ├── audit-ui-coverage.js          # Reviewed UI module coverage against original client sources
│   └── compile-zh-dict.js            # Baseline incremental merge & dictionary compilation tool
├── docs/assets/sponsoring/           # Sponsorship & community assets
├── cli.js                            # Cross-platform CLI lifecycle entry point
├── install.bat / install.sh          # One-click installation scripts
├── launch.bat                        # Windows launcher script
├── uninstall.bat / uninstall.sh      # One-click restore scripts
├── package.json                      # Project configuration & npm scripts
├── LICENSE                           # MIT License
└── README.md / README.en.md          # Bilingual documentation
```

---

## 💖 Voluntary Sponsoring & Support

If the Claude Chinese Localization Toolkit has benefited your work and daily development, and you would like to support ongoing maintenance, documentation improvements, automated testing, and version updates, voluntary donations of any amount are deeply appreciated. Sponsorship is entirely voluntary and does not constitute any service-level agreement.

- **RMB Sponsorship**: Scan the WeChat Pay or Alipay QR codes below.
- **Cross-Border / Other Currencies**: Use our **[PayPal Sponsoring Link](https://www.paypal.com/ncp/payment/LNTF8KXGJXMZY)**. Accepted currencies, payment methods, and exchange rates are subject to PayPal's checkout page.

Please verify the payee name shown on the checkout page before confirming payment. Thank you for your support of open-source software!

<table>
  <tr>
    <td align="center"><strong>WeChat Pay (RMB)</strong><br><img src="docs/assets/sponsoring/wechat-pay.png" alt="WeChat Pay Donation QR Code" width="260"></td>
    <td align="center"><strong>Alipay (RMB)</strong><br><img src="docs/assets/sponsoring/alipay.png" alt="Alipay Donation QR Code" width="260"></td>
  </tr>
</table>

---

## 👥 Contributors

Heartfelt thanks to all developers who contribute code, report bugs, and improve translations and documentation!

<p align="center">
  <a href="https://github.com/yiheng8023/claude-chinese/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=yiheng8023/claude-chinese" alt="Contributors" />
  </a>
</p>

---

## 📈 Star History & Community Growth

[![Star History Chart](https://api.star-history.com/svg?repos=yiheng8023/claude-chinese&type=Date)](https://star-history.com/#yiheng8023/claude-chinese&Date)

---

## ⚠️ Disclaimer & Compliance

1. **Non-Official Project**: This project is an independent open-source localization utility developed by the open-source community. It is **NOT** an official product of Anthropic, PBC and is neither affiliated with nor endorsed by Anthropic, PBC or its subsidiaries.
2. **Trademark Notice**: `Claude`, `Anthropic`, `DeepSeek`, and related trademarks, product names, and copyrights are the property of their respective owners.
3. **Authorized Personal Use**: This toolkit is provided solely for personal learning, technical research, and Chinese localization assistance. This project **DOES NOT** distribute any proprietary binary assets; all patching operations are executed locally on the user's client machine.
4. **Security & Privacy**: This project contains **ZERO** telemetry reporting, network backdoors, or credential extraction mechanisms. All source code is 100% transparent and auditable.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
