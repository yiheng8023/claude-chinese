# 贡献指南

感谢你对 **Claude-Chinese** 项目的关注与支持！欢迎提交 Issue、翻译校对与功能 Pull Request。

---

## 参与贡献工作流

### 1. 提交新词条或校对翻译

- **词库结构说明**：
  - `dict/en-US.base.json` 保存桌面外壳自译英文基线（1,384 条）。
  - `dict/zh-CN.json`：Electron Shell 原生菜单、托盘与虚拟机会话等词条（切勿将官方 `zh-Hans.json` 译文复制入库）。
  - `dict/ion-zh-CN.json`：Web/Ion 核心界面、设置、文件预览、右键菜单与 `frame-shell` 独立窗口壳层共用词条。
  - `dict/dynamic-zh-CN.json`：模型思考（Thinking）、推理强度徽标等动态特性词条。
  - `dict/gated-zh-CN.json`：主进程门控消息（`secret:*`）中文词典。
  - `dict/long-docs-zh-CN.json`：以完整英文正文为键的第三方推理折叠长文档译文。
  - `dict/scoped-ui-zh-CN.json`：经审核的硬编码界面文案与校验提示，使用业务内容锚点（`anchor`）限定作用模块，严禁全局盲替。
  - `dict/deprecation-zh-CN.json`：配置弃用与服务器兼容性预警的标签及影响说明译文（保留原始英文报告供管理员排查）。
  - `dict/ion-source-variants.json`：跨版本共用同一消息 ID 但英文含义不同时的精确覆写表。
  - `dict/catalog-retirements.json`：按原版归档 Header SHA-256 绑定的退役列表、额外模块引用键、`variantIds` 与活跃说明哈希。
  - 当前词库数量与宿主适配范围见 [README.md](README.md)。

- **词条翻译与边界规范**：
  1. **沿用官方资源键与原文**：不要改写既有资源键。宿主更新后先核对当前键和引用；长文档正文变化时新增对应完整原文键，保留仍需兼容的旧条目。
  2. **严禁破坏 ICU 占位符与标签**：完整保留 `{count, plural...}`、`{apps}`、`{folderName}`、`{percentage}` 等变量、复数/选择分支与富文本标签。
  3. **按语境保持术语统一**：保留 `MCP`、`Claude`、`DeepSeek`、`API`、`CLI`、`JSON`、`URL`、`SSH`、`OAuth`、`BLE`、`QEMU` 等名称。模型输入输出使用 `Token`，认证凭据使用“令牌”，配置键和命令保留原文。`Diff` 译为“差异”，`Change` 译为“变更”；`Fork` 译为“分叉”，`Branch` 译为“分支”；`Plan` 在权限菜单译为“计划”，在计费界面译为“套餐”；Code 的 `Routines` 与 `Scheduled tasks` 指同一功能时统一为“定时任务”。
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

`test/fixtures/` 当前保留 Windows 客户端 `20.10192.1`（`desktop-ui-20.10192.1.json`、`inference-help-20.10192.1.json`）与 Linux `.deb` 实测基线 `6.28899.6`（`desktop-ui-6.28899.6.json`、`inference-help-6.28899.json`）两组自包含快照。`19.56994.1` 起官方移除了 `i18n/en-US.json`，维护快照时请使用 `tools/ui-coverage.js` 的 `collectMessages` 直接从原版归档 `assets/v1/*.js` 提取 `defaultMessage`、三元组编译表及 2/3/4 参数编译调用，核对源码指纹、`requireSharedModules`、`noticeSources` 与 `anchor` 后再运行全部测试与实机校验。

对按需加载的模块启用 `requireConditionalModules`。使用 `isConditionalModule` 遍历原版资源，对含界面消息的模块只登记 `conditional: true`、内容 SHA-256 和完整键列表。消息正文与其他模块去重，缺少官方主词库对应项的键要标注 `inlineOnly` 并核对当版 `ion.extraIds`。仅含变量或符号的原文需给出 `retainReason`。不要将功能开关配置写入快照。装到独立副本后，核对 `audit:ui` 的源码和安装词库检查结果，并确认按需加载的脚本与原版逐字节相同。

---

### 3. Pull Request 提交规范

1. Fork 本仓库并基于 `main` 分支创建功能分支（如 `feat/update-19-56994`）；
2. 遵循清晰的 Git 提交信息规范（如 `feat: ...`、`fix: ...`、`docs: ...`）；
3. 确保自动化测试与审计全绿后发起 Pull Request。
