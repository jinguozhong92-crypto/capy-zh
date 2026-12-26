# 更新记录

## v0.14.0.0-r1（2026-12-26）

首个公开发布版，对应 **Capy 0.14.0.0（Windows）**。

**补丁能力**
- 前端资源静态汉化：`resources/renderer/assets/*.js`，命中 248 个文件 / 4860 处。
- 主进程注入运行时词典：`renderer/zh-runtime.js`，覆盖服务端下发文案与延迟渲染节点（`MutationObserver` + 800ms/2500ms 补扫）。
- 词典 1377 条词条 + 31 条正则模板，按文件名顺序覆盖，支持用户自建 json 盖词。
- 幂等安装：每次先还原为英文再应用中文，重复安装不会二次翻译。
- 完整备份与一键还原：`%LOCALAPPDATA%\CapyZh\backup\<版本>\`。

**工程**
- `tools/` 只依赖 Node.js 内置模块，零 npm 依赖，无安装钩子。
- 新增 `verify.ps1`：以 asar 字节数 + hook 标记 + 资源命中数三重判定补丁状态。
- `install.ps1` 新增 `-DryRun` / `-NoLaunch` / `-CapyPath` / `-Force`，并在任一步失败时自动用备份回滚 `app.asar`。
- `uninstall.ps1` 在备份缺失时明确提示「需重装官方包」，不再静默跳过。
- `apply.mjs` 支持 `--dry-run` 显式只读预演。

**已知问题**
- 仅实测 Windows 10/11 x64 + Capy 0.14.0.0。
- 拼接型句子（多个文本节点组成的一句）只能逐段翻译。
- Capy 自动更新会覆盖补丁，升级后需重跑 `install.ps1`。
