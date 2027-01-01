# 贡献指南

感谢你对 **Claude-Chinese** 项目的关注与支持！欢迎提交 Issue、翻译校对与功能 Pull Request。

---

## 参与贡献工作流

### 1. 提交新词条或校对翻译

- **词库结构说明**：
  - `dict/en-US.base.json` 保存桌面外壳自译词条逐键对应的英文基线（1,216 条）。
  - `dict/zh-CN.json`：Electron Shell 原生菜单、托盘与虚拟机会话等词条。以同一消息键的英文原文和实际界面为准，可参考官方 `zh-Hans.json` 和 `zh-Hant.json` 辨义。简体译文采用中国大陆常用术语，核对权限主体、否定条件、作用范围和 ICU 结构。不要机械转简或整批复制官译。
  - `dict/ion-zh-CN.json`：Web/Ion 核心界面、设置、文件预览、右键菜单与 `frame-shell` 独立窗口壳层共用词条。
  - `dict/dynamic-zh-CN.json`：模型思考（Thinking）、推理强度徽标等动态特性词条。
  - `dict/gated-zh-CN.json`：主进程门控消息（`secret:*`）中文词典。
  - `dict/long-docs-zh-CN.json`：以完整英文正文为键的第三方推理折叠长文档译文。
  - `dict/scoped-ui-zh-CN.json` 中的 `file` 指定已审核的模块。需要 `anchor` 时，必须在同一模块内命中，严禁全局替换。
  - `dict/deprecation-zh-CN.json`：配置弃用与服务器兼容性预警的标签及影响说明译文（保留原始英文报告供管理员排查）。
  - `dict/catalog-policy.json` 记录当前版本、两端原版归档头的 SHA-256、额外引用键、动态消息键和活跃说明哈希。宿主换版后以原版资源为准清理失效数据。旧客户端沿用对应发布包。
  - 当前词库数量与宿主适配范围见 [README.md](README.md)。

- **词条翻译与边界规范**：
  1. **以当前宿主为准**。每个平台只维护当前已核对的版本。更新时同时检查两个平台的原版词库、模块引用、条件路径和帮助正文。删除两端均不再使用的旧键、规则和快照。旧客户端请用相应历史发行包。同版本的还原备份不属于过期数据。
  2. **严禁破坏 ICU 占位符与标签**：完整保留 `{count, plural...}`、`{apps}`、`{folderName}`、`{percentage}` 等变量、复数/选择分支与富文本标签。
  3. **按语境统一术语**。保留 `MCP`、`Claude`、`DeepSeek`、`API`、`CLI`、`JSON`、`URL`、`SSH`、`OAuth`、`BLE`、`QEMU`、模型 ID、配置键和命令。模型用量写 `Token`，认证凭据写“令牌”。`Diff` 与 `Change` 分别译为“差异”和“变更”，`Fork` 与 `Branch` 分别译为“分叉”和“分支”，Git `stash` 用“贮藏”，`stage` 用“暂存”。权限模式中的 `Plan` 用“计划”，计费用“套餐”。`Thread` 根据项目、评论、邮件等上下文区分“讨论串”“评论串”和“邮件会话”。Code 中的 `Routines` 与 `Scheduled tasks` 指同一功能时统一为“定时任务”。
  4. **规格与单位规范**：上下文窗口（如 `128k`、`1M`、`3M`）严禁翻译为时间单位。
  5. **长文档排版规则**：粗体中文标签末尾带标点且后接文字/数字时留空格；多个反引号代码并列时以空格分隔，避免面板无法折行。

---

### 2. 运行自动化测试与质量审计

提交 PR 前请确保本地全量校验通过：

```bash
# 核心测试套件（含双 ASAR 与无 en-US.json 新布局回归）
npm test

# 兼容矩阵、本地化与一致性审计、依赖安全检查
npm run test:matrix
npm run audit
npm run audit:deps

# 上游文本漂移检测
npm run scan:drift
```

宿主维护还需核查官方产品日志与真实客户端界面。无宿主的 CI 使用隔离快照；快照测试不能替代实机验收。

宿主更新后，先检查未打补丁的客户端在当前账户模式下提供哪些语言。再用 `node cli.js status` 分别核对外壳和主界面。外壳的 `zh-Hans`、`zh-Hant`、Chromium 语言包及语言名称表都不能单独证明用户能选中文。核对补丁时请确认原有语言文件逐字节保留，且安装、还原都不会覆盖原版简体中文主界面词库。

`test/fixtures/` 保存 Windows 与 Linux `20.12914.0` 共用的 `desktop-ui-<版本>.json` 和 `inference-help-<版本>.json`。当两端模块的消息键相同但文件名或哈希不同时，用 `linuxFile` 或 `linuxSha256` 记录差异，并按原版归档头选择对应的平台。两端均需补入的内嵌消息放在 `ion.extraIds`，仅 Windows 需要补入的放在 `ion.win32ExtraIds`。请从原版归档中提取英文消息并与现有英文词库交叉核对。缺少 `i18n/en-US.json` 时，使用 `tools/ui-coverage.js` 的 `collectMessages` 读取 `assets/v1/*.js` 内的 `defaultMessage`、三元组表、2 至 5 参数调用和间接引用。核对源码指纹、`literalSources`、`requireSharedModules`、`noticeSources` 与 `anchor`，检查条件分支和同文异义，再运行回归测试及安装副本校验。

对按需加载的模块启用 `requireConditionalModules`。使用 `isConditionalModule` 遍历原版资源，对含界面消息的模块只登记 `conditional: true`、内容 SHA-256 和完整键列表。消息正文与其他模块去重，缺少官方主词库对应项的键要标注 `inlineOnly` 并核对当版 `ion.extraIds`。仅含变量或符号的原文需给出 `retainReason`。不要将功能开关配置写入快照。装到独立副本后，核对 `audit:ui` 的源码和安装词库检查结果，并确认按需加载的脚本与原版逐字节相同。

---

### 3. Pull Request 提交规范

1. Fork 本仓库并基于 `main` 分支创建功能分支（如 `feat/update-19-56994`）；
2. 遵循清晰的 Git 提交信息规范（如 `feat: ...`、`fix: ...`、`docs: ...`）；
3. 确保自动化测试与审计全绿后发起 Pull Request。
