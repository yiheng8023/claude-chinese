# Claude Desktop Chinese Localization Toolkit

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

A recoverable Chinese localization toolkit for Anthropic **Claude Desktop**. Release **v1.3.15** targets Windows **20.3155.1**.

> **Windows 10 / 11 (x64)**: [Download Claude Desktop Win32 (Squirrel) from Anthropic](https://releases.claude.com/api/desktop/win32/x64/exe/latest/redirect), then follow [Quick Start](#quick-start) to install the localization.

---

## 🌟 Key Features

- **Native i18n overlays**: generate Chinese catalogs incrementally while keeping official English or inline source messages as fallback, without fabricating a missing `i18n/en-US.json`.
- **Multi-layer coverage**: covers native Shell menus, Ion/Web UI, the `frame-shell` standalone window shell, dynamic model descriptions, and expandable third-party inference help texts.
- **Structural and anchor matching**: main-process locale registration, first-paint catalog priming, and scoped UI patches match stable code structures or content anchors instead of depending solely on rotating build chunk hashes and minified names.
- **Consistent terminology and validation**: distinguishes Diff from Change and Branch from Fork, preserves configuration keys, model IDs, and protocol names, parses ICU messages and placeholders, and syntax-checks modified JavaScript.
- **Recoverable installation**: stages and verifies target files before replacement, persists recovery records, retains matching original backups, checks file SHA-256, toolkit version, and dictionary digests, and refuses to downgrade a newer official build with stale backups.
- **Bounded scope**: never creates a mirror client and does not alter Cowork eligibility, CC Switch routing, or the official updater.

---

## 📋 Prerequisites

1. **Operating Systems**:
   - **Windows**: Windows 10 / 11 (x64). Supports official Win32 (Squirrel) installations, compatible loose layouts, and independent test copies.
   - **macOS**: macOS 12+ (Apple Silicon and Intel). Supports loose-resource layouts.
   - **Linux**: supports the extracted ASAR layout from official x64 `.deb` packages and compatible loose-resource layouts. See [Install Claude Desktop on Linux](https://support.claude.com/en/articles/10065433-install-claude-desktop).
2. **Node.js Runtime**:
   - **Node.js ≥ 22.12.0 LTS** recommended (zero-warning native support); minimum compatible **Node.js ≥ 20.x** (`@electron/asar` declares `>=22.12.0`, so older versions may emit `EBADENGINE` or fail when `engine-strict=true`).
   - Run `node -v` to verify. Download LTS releases from the [Node.js website](https://nodejs.org/).
3. **Official Client Distribution**:
   - On Windows, use the Win32 (Squirrel) installer above (default root `%LOCALAPPDATA%\AnthropicClaude`). MSIX builds deployed by the Microsoft Store or `ClaudeSetup.exe` are system-protected and not patched in place. See the [Claude Windows deployment guide](https://support.claude.com/en/articles/12622703-deploy-claude-desktop-for-windows).

---

## 🚀 Quick Start

### Method 1: Installation Scripts

#### Windows

1. Install the official Win32 edition, open it, and check the version in About. Open **Language** in the account menu first. If Simplified Chinese is available, use the built-in option.
2. Save your work, exit Claude completely, and run `install.bat` (if MSIX is also installed, run `install.bat --path "%LOCALAPPDATA%\AnthropicClaude"`).
3. To restore English, exit Claude and run `uninstall.bat` (pass the same `--path` if used during installation).
4. Launch Claude from the Start menu or its shortcut. Optionally create a shortcut pointing to the official Squirrel launcher:
   ```bat
   node cli.js shortcut --path "%LOCALAPPDATA%\AnthropicClaude" --output "%USERPROFILE%\Desktop\Claude.lnk" --no-backup
   ```
   After a Claude update, check the language menu again. If you still need the patch, run `install.bat` from a toolkit version that supports the updated client.

#### macOS / Linux

- **Install localization**: `bash ./install.sh`
- **Restore English**: `bash ./uninstall.sh`

For portable installs or manually extracted packages (including official Linux `.deb` archives), pass the actual `resources` directory with `--path` and reuse the same path for restoration:

```bash
bash ./install.sh --path "/path/to/Claude Desktop/resources"
bash ./uninstall.sh --path "/path/to/Claude Desktop/resources"
```

On Linux, the extracted `.deb` resource directory is typically `<extraction dir>/usr/lib/claude-desktop/resources`. Keep the sibling `claude-desktop` executable intact, ensure the directory is writable, and quit the client first. Only `app.asar` and `ion-dist.asar` are backed up and modified; the Linux executable stays untouched.

Official x64 `.deb` builds **5.11492.5** and **6.28899.6** passed installation, startup, and byte-for-byte restoration on Ubuntu (WSL 2); **6.28899.6** was also verified on Bazzite 45 (KDE Plasma Wayland). [Bazzite test report](https://github.com/yiheng8023/claude-chinese/issues/2#issuecomment-7301434765)

### Method 2: CLI

The install scripts run `npm ci --ignore-scripts` when dependencies are missing. Run `npm ci` once before calling the CLI directly:

```bash
# Check client and localization status
node cli.js status

# Run environment preflight checks (Node version, path, running process, ACLs)
node cli.js check

# Install localization (pass --path for side-by-side installs or test copies)
node cli.js install

# Watch dictionaries and the active resource directory
node cli.js watch

# Launch the client (uses the official entry on Windows Squirrel)
node cli.js launch

# Run upstream text drift detection
node cli.js drift

# Restore the original English build
node cli.js restore
```

---

## ⚠️ Important Notes and FAQ

- **Code signing and security**: patching modifies ASAR archives and integrity records inside the Windows executable, **invalidating the original publisher signature**. Security software or device policy may block it. Electron Fuse 4 stays enabled; keep matching original backups.
- **Transactions and rollback scope**: files are staged and verified before replacement. Pending unfinished transactions block subsequent writes and retain recovery records. Power loss, termination mid-syscall, and concurrent external writers are outside the verified automatic rollback guarantee.
- **Built-in Chinese locales**: if your official build already offers Simplified or Traditional Chinese in the Language menu, check whether it covers your screens and third-party inference settings first. This toolkit adds **中文（中国）** and preserves built-in Simplified and Traditional Chinese shell catalogs.
- **Interface stays in English after install**: open the bottom-left account menu and choose **Language → 中文（中国）**. If the picker stays loading, save your work, close the picker, and press **F5** to reload.
- **Key terminology conventions**:
  - **设置** (Settings) opens general settings; **配置第三方推理** (Setup) opens the separate inference configuration window.
  - Sidebar sections (分区) organize sessions manually while folders (文件夹) group them automatically; workspaces (工作区) and environments (环境) remain distinct.
  - Code's `Routines` and `Scheduled tasks` both use `定时任务`; `Plan` maps to `计划` in permission menus and `套餐` in billing screens.
  - Official feature names (e.g., `Unified Claude`, `Ultracode`), app names, and key labels (`Windows Terminal`, `Backspace`) stay in English.

---

## 📋 Release Adaptation Notes

### Windows 20.3155.1 (v1.3.15)

- **Built-in languages** vary by surface. On the unmodified Squirrel build tested in third-party inference mode, the language menu offered 11 options and neither Chinese script. The shell ships `zh-Hans` and `zh-Hant` catalogs. The main interface has no bundled Chinese catalog. Check your own account menu and the [official language guide](https://support.claude.com/en/articles/10769299-how-to-use-claude-in-your-preferred-language).
- **Installation and restore** both skip an original client that already ships a Simplified Chinese main interface catalog. `node cli.js status` reports the shell and main catalogs separately. On patched dual-ASAR installations it checks the verified original backups.
- **UI dictionary changes** include 3,709 new entries and 17 corrections. Translations cover the 1,171 new main interface keys and 105 new window frame keys since the previous build. The two sets share 103 keys. Updates cover first paint, session permissions, WSL folders, plugins and third-party inference settings.
- **On-demand UI** includes browser actions, passkeys, human verification, undo notices and sharing invitations. We reviewed 2,709 messages across 41 such modules and added 1,815 entries, including three variable templates that keep their original formatting. The patch leaves feature availability unchanged.
- The review covers 205 desktop modules, 17,443 messages and 248 help texts bundled with the client. The screens available to each account may vary.

### Published v1.3.14 (19.56994.1)

- **No-`i18n/en-US.json` layout support**: `19.56994.1` removes `i18n/en-US.json` from `ion-dist.asar` (English now ships inline in JS). The toolkit extracts `defaultMessage` directly from renderer bundles for drift analysis and checks, never fabricates `en-US.json`, and keeps version-specific disambiguation via reviewed `variantIds`.
- **`frame-shell` localization**: generates `i18n/frame-shell/zh-CN.json` and registers `zh-CN` inside `frame-shell.html` (`data-shipped` / `data-catalogs`).
- **Resilient structural and anchor matching**: `core/first-paint.js` matches structural anchors across renamed minified symbols; `dict/scoped-ui-zh-CN.json` and `core/deprecation-ui.js` match explicit content anchors instead of brittle chunk hashes; the obsolete hidden developer-menu patch was removed.
- **Catalog and help updates**:
  - Shell layer adds 12 new translations (the build's native `zh-Hans.json` covers the remaining 631 gaps) and syncs `dict/en-US.base.json` to `1,381` entries.
  - Ion UI adds **1,264** translations and updates 3 existing entries (**44,223** total keys; reviewed scope covers **133** active desktop modules / **12,742** messages), including Settings, Usage charts, Keyboard shortcuts (message formatting and side-panel tabs), search inputs, environment secrets, SSH connections, plugin connectors, split-view and change diagrams, compatibility notices, and compiled call messages absent from `ja-JP.json`; registers **63** `variantIds` and **285** `extraIds`.
  - Expandable third-party inference help adds 30 new or revised entries (**235** total reviewed bodies), updates 4 `claude-sonnet-5` validation hints, and adds new `deprecation-zh-CN.json` notices.
  - Updates `builtin-api-skills-zh-description` to tolerate the new `displayName` spread field, adds `builtin-popover-skills-zh-description` for the side-panel plugin popover, and adds the `draft-design-system` built-in skill description.
  - References: [Claude Desktop changelog](https://claude.com/docs/cowork/changelog) · [Configuration changelog](https://claude.com/docs/third-party/claude-desktop/configuration-changelog).

<details>
<summary>Expand previous adaptation history (6.28899.2 – 19.39161.7)</summary>

- **19.39161.7**: added 449 UI translations and 12 shell entries covering composer plugin menus, connector tools, server compatibility warnings (preserving original time zones and admin report text), artifact folders, and sharing permissions; preserved native Chinese shell catalogs and reused validated official Simplified Chinese entries for gaps.
- **19.39161.4**: localized "Recent" under "Start from scratch", "Lists in full" under "Show", and conditional notices for session imports, scheduled tasks, dev servers, and budgets; adapted first-paint loading and reviewed 233 inference help texts.
- **19.28495.1**: adapted first-render loading and localized "Start from scratch", personalized greetings, permission-mode submenus, and tab reordering; introduced exact-English disambiguation for reused message IDs.
- **19.9903.0 / 19.9903.1**: added 146 shell entries, 1,228 UI entries, 1 dynamic entry, and 34 help texts; added local Chinese first-paint catalog priming (up to 2 s wait, falling back to English on failure or timeout).
- **18.57950.2**: covered native menus, auto-compaction, browser previews/annotations, Auto mode setup, and 26 help texts; bundled Claude Code 2.1.341.
- **18.35363.0 / 18.35363.2**: added 89 shell entries, 861 UI entries, and 18 help texts covering search, browser settings, HTML preview, blocked tool counts, and SSH/WSL connection failures.
- **18.19841.1**: added 57 shell entries, 683 UI entries, and 75 help texts; bundled Claude Code 2.1.334.
- **6.28899.2 / 6.28899.6**: added 214 shell entries, 194 UI entries, and 53 help texts covering artifact apps, third-party inference, MCP, SSH, and managed settings; 6.28899.6 serves as the Linux `.deb` baseline.

</details>

```mermaid
flowchart LR
    A[Official release] --> N[Update and launch via official entry]
    A --> B[Compare packaged assets and release notes]
    B --> C[Translate deltas and check ICU and terminology]
    C --> D[Verify install, launch, and byte-level restore in isolation]
```

---

## 🧪 Testing and Quality Assurance

CI runs dependency auditing, the full test suite, the compatibility matrix, localization audits, and drift detection across Windows, macOS, and Ubuntu (Node.js 20.x / 22.x / 24.x). The daily sentinel runs on Windows + Node.js 22.x.

```bash
# Core test suites (dual-ASAR and no-en-US.json transaction regressions)
npm test

# AST syntax integrity and crash prevention checks
npm run test:ast

# Upstream compatibility matrix and mutation testing
npm run test:matrix

# Consistency, expandable help, and UI coverage audits
npm run audit

# Reviewed desktop module coverage check (20.3155.1, 205 modules / 17,443 messages)
npm run audit:ui

# npm dependency advisory audit (fails on moderate+ or query error)
npm run audit:deps

# Byte-level verification of an installed Windows client
npm run verify:client -- "<installation root>"
```

See [package-lock.json](package-lock.json) for resolved versions of `@electron/asar` and transitive dependencies. `npm run audit:deps` requires access to the npm advisory service; query errors fail closed and do not by themselves indicate a vulnerability.

- **Dictionary integrity (`test/verify-dict.js`)** checks the 1,382 baseline keys in `dict/en-US.base.json` and the entries in `dict/zh-CN.json` for completeness, non-empty strings and replacement characters.
- **ICU firewall (`test/test-icu.js`)**: parses every ICU message and compares against the installed English catalogs when available.
- **Lifecycle and transactions (`test/test-restore-cycle.js`, `test/test-asar-lifecycle.js`, `test/test-asar-transaction.js`)**: checks install, idempotence, rollback, upgrade protection, native Chinese shell preservation, and the `19.56994.1+` layout without `i18n/en-US.json`.
- **Cross-platform probing (`test/test-cross-platform-live.js`)**: validates auto-detection and loose-layout patching/restoration across Windows, macOS, and Linux.
- **AST syntax firewall (`test/test-ast-syntax.js`)**: runs `node --check` in ESM mode on all modified renderer JS bundles.
- **Compatibility matrix (`tools/upstream-compatibility-matrix.js`)**: tests minification mutations and checks active patches plus main-process locale registration.
- **Consistency audit (`tools/ultimate-consistency-audit.js`)**: checks Effort, permission modes, action verbs, Fork/Branch and Diff/Change isolation, ICU variables, HTML tag symmetry, and state-machine enums.

---

## 📁 Repository Structure

```text
claude-chinese/
├── .github/workflows/
│   ├── ci.yml                         # Cross-platform CI test pipeline
│   └── upstream-matrix-sentinel.yml   # Daily compatibility & security sentinel
├── dict/                              # Localization dictionaries and retirement data
│   ├── en-US.base.json                # Shell baseline English keys (1,382 entries)
│   ├── zh-CN.json                     # Shell menu dictionary
│   ├── ion-zh-CN.json                 # Web/Ion core UI & frame-shell shared dictionary
│   ├── dynamic-zh-CN.json             # Dynamic model feature & badge dictionary
│   ├── long-docs-zh-CN.json           # Expandable third-party inference help texts
│   ├── scoped-ui-zh-CN.json           # Anchor-scoped UI context patches (95 rules)
│   ├── deprecation-zh-CN.json         # Deprecation & server compatibility notice labels
│   ├── ion-source-variants.json       # Exact-English overrides for reused message IDs
│   └── catalog-retirements.json       # Archive retirement policies, extra IDs & help hashes
├── core/                              # Injection, detection, and transaction engine
│   ├── patcher.js                     # Core patch and restore engine
│   ├── catalogs.js                    # Catalog reader, inline source extractor & variant matcher
│   ├── asar-transaction.js            # Dual-ASAR staging, recovery records & rollback
│   ├── file-replacement.js            # Same-directory replacement and flush verification
│   ├── launch-lock.js                 # Launch and write mutex
│   ├── msix-detector.js               # Cross-platform installation detector
│   ├── squirrel-installation.js       # Windows Squirrel release index resolver
│   ├── localization-state.js          # Toolkit version and dictionary digest fingerprint
│   ├── localization-target.js         # Protected installation guard
│   ├── first-paint.js                 # Structural first-paint catalog priming patch
│   ├── scoped-ui.js                   # Anchor-scoped patch registry and fast guard
│   ├── deprecation-ui.js              # Notice localization patch (preserves raw admin report)
│   ├── shell-locale.js                # Main-process locale registration & native fallback
│   ├── permissions.js                 # Windows ACL inspection and cleanup
│   ├── preflight.js                   # Environment preflight checker
│   ├── windows-package.js / .ps1      # Windows registered-package inspection helper
│   ├── windows-official-repair.ps1    # Windows pending-update repair helper
│   └── windows-shortcut.js / .ps1     # Windows shortcut creator
├── test/                              # Automated regression suites & pruned fixtures/
│   ├── fixtures/                      # Current 20.3155.1 and Linux 6.28899.6 snapshots
│   ├── verify-dict.js                 # Dictionary syntax and completeness assertions
│   ├── test-icu.js                    # ICU syntax & installed English comparison
│   ├── test-icu-structure.js          # Nested ICU structure checks
│   ├── test-restore-cycle.js          # Loose-layout install, idempotence & restore
│   ├── test-cross-platform-live.js    # Cross-platform discovery & sandbox layout test
│   ├── test-ast-syntax.js             # ESM AST syntax firewall test
│   ├── test-asar-lifecycle.js         # ASAR lifecycle & Fuse 4 integrity test
│   ├── test-asar-transaction.js       # Rollback, anti-downgrade & no-en-US.json layout test
│   ├── test-asar-dependency-compat.js # @electron/asar packaging compatibility test
│   ├── test-dependency-security.js    # glob/minimatch security regression
│   ├── test-corrupt-archives.js       # Corrupt archive rejection test
│   ├── test-file-replacement.js       # File replacement safety test
│   ├── test-shell-locale.js           # Shell locale registration & native fallback test
│   ├── test-first-paint.js            # Structural first-paint priming test
│   ├── test-scoped-ui.js              # Anchor-scoped UI & deprecation notice test
│   ├── test-long-docs-safety.js       # Long-document lookup & prototype safety test
│   ├── test-reported-localization.js  # Terminology, formatting, markup & retirement test
│   ├── test-ui-coverage.js            # AST message collection & validation test
│   ├── test-cli-safety.js             # CLI error & protected-install guards
│   └── test-windows-launch.js         # Windows launch, repair & shortcut test
├── tools/                             # Audit, compatibility, and verification tools
│   ├── upstream-compatibility-matrix.js # Compatibility matrix & mutation harness
│   ├── drift-detector.js              # Upstream drift analyzer
│   ├── comprehensive-audit.js         # Dictionary, HTML tag, term & ICU audit
│   ├── ultimate-consistency-audit.js  # 8-point global consistency audit
│   ├── audit-inference-help.js        # Expandable help source-fingerprint check
│   ├── audit-ui-coverage.js           # Reviewed desktop module coverage check
│   ├── ui-coverage.js                 # AST message extraction & validation library
│   ├── icu-validator.js               # ICU parser and comparator
│   ├── native-translation.js          # Upstream-standardized patch helper
│   ├── verify-client.js               # Byte-level client verifier
│   └── compile-zh-dict.js             # Shell dictionary compiler check
├── docs/assets/sponsoring/            # Sponsorship QR assets
├── cli.js                             # Cross-platform CLI entry point
├── install.bat / install.sh           # Install scripts
├── launch.bat                         # Windows launcher script
├── uninstall.bat / uninstall.sh       # Restore scripts
├── package.json / package-lock.json   # Package manifest and lockfile
├── CONTRIBUTING.md                    # Contribution guide
├── CODE_OF_CONDUCT.md                 # Code of conduct
├── SECURITY.md                        # Security policy
├── LICENSE                            # MIT License
└── README.md / README.en.md           # Bilingual documentation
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

## 📈 Star History

[![Star History Chart](https://api.star-history.com/svg?repos=yiheng8023/claude-chinese&type=Date)](https://star-history.com/#yiheng8023/claude-chinese&Date)

---

## ⚠️ Disclaimer & Compliance

1. **Non-Official Project**: This project is an independent open-source localization utility developed by the community. It is **NOT** an official product of Anthropic, PBC and is neither affiliated with nor endorsed by Anthropic, PBC or its subsidiaries.
2. **Trademark Notice**: `Claude`, `Anthropic`, `DeepSeek`, and related trademarks, product names, and copyrights are the property of their respective owners.
3. **Authorized Personal Use**: This toolkit is provided solely for personal learning, technical research, and Chinese localization assistance. This project **DOES NOT** distribute any proprietary binary assets; all patching operations are executed locally on the user's machine.
4. **Security & Privacy**: This project contains **ZERO** telemetry reporting, network backdoors, or credential extraction mechanisms. All source code is 100% transparent and auditable.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
