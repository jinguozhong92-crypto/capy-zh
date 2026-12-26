# 兼容性与补丁状态判定

本文件说明这套补丁能装在哪、装在别的环境会怎样，以及装完之后怎样用命令而不是靠肉眼判断它生效到了哪一步。

## 一、环境兼容矩阵

| 环境 | 状态 | 说明 | 出问题怎么判断 |
| --- | --- | --- | --- |
| Windows 10 / 11 x64 + Capy **0.14.0.0** | ✅ 唯一实测组合 | 全部脚本、词典、判据都在这套组合上跑通，单次安装约 20 秒 | `verify.ps1` 输出 `hook=yes`、`assets 248/1047`、`状态：补丁已生效` 即正常（字节数仅作参考） |
| Windows + Capy **0.15.x** | ⚠️ 待适配 | 0.15 起前端资源与设置页结构有变动，直接装通常是「大部分中文 + 局部英文」；按 [`upgrade.md`](upgrade.md) 的 SOP 跑一遍扫描 → 补词 → 回归即可 | 装完先 `verify.ps1` 看 `assets N/1047`，再跑 `scan-ui.mjs` + `dict-diff.mjs`，看「真实待翻」是否为 0 |
| Windows + Capy 其他版本 | ⚠️ 未验证 | 备份按版本号分目录，互不污染；但前端 `assets\*.js` 文件名带内容哈希，改版后命不中的文件会被跳过，结果通常是「大部分中文 + 局部英文」，不是崩溃 | 先跑 `apply.mjs --dry-run` 看命中文件数，明显低于 248 就说明资源布局变了 |
| Capy 自动更新 | ⚠️ 会覆盖补丁 | 安装目录里有 `app-update.yml`，升级会把官方 `app.asar` 与新 assets 写回 | 升级后界面回英文 → 重跑 `install.ps1`，脚本会为新版本号另建一份备份 |
| macOS / Linux | ❌ 不支持 | 目录布局、asar 位置、进程名都不同，脚本未适配 | 运行即报「没找到 Capy 安装目录」 |
| 装在 `Program Files` | ⚠️ 需要管理员 | 写 `resources\app.asar` 需要提权；装在 `%LOCALAPPDATA%` 时不需要管理员 | 打包阶段报 `EPERM` / `EBUSY` → 用管理员 PowerShell 重跑，并加 `-CapyPath` 指定目录 |
| 杀软 / EDR | ⚠️ 可能告警 | 改写 asar 加向主进程注入代码属行为敏感操作；本补丁脚本全明文、零外联、无持久化 | 脚本被拦、`app.asar` 被回滚、`zh-runtime.js` 被删 → 见 `troubleshooting.md` 的「杀软拦截」 |
| Node.js | 必需 **18 LTS 或更高** | `tools\` 只用 Node 内置模块，零 npm 依赖，不需要 `npm install` | `install.ps1` 第一步就报 node 找不到 → 见 `troubleshooting.md` |
| PowerShell 5.1 | ✅ 支持 | Windows 自带版本是主目标；脚本只调用 `node`，自身不依赖 7.x 语法 | 中文日志乱码但流程走完 = 控制台代码页问题，不影响补丁结果 |
| PowerShell 7.x | ✅ 可用 | 同一行命令即可 | 若报执行策略错误，仍加 `-ExecutionPolicy Bypass` |
| 路径含空格或中文 | ✅ 支持 | 脚本内部全部用 `Join-Path` / 参数传递，不拼裸路径 | 若日志里出现被截断的路径，说明是在别处手拼了路径，请把该行日志贴出来 |
| 多用户同一台机器 | ⚠️ 部分支持 | 补丁作用于安装目录，对机器上所有用户生效；备份与日志写在当前用户的 `%LOCALAPPDATA%\CapyZh` | 换用户卸载时会找不到备份 → 用原用户执行 `uninstall.ps1` |

## 二、补丁状态判定表

判据只用三个量：`app.asar` 字节数、主进程 hook 标记、前端资源命中文件数。界面看着像中文不算证据。

```powershell
# 一次性核对这三项
powershell -ExecutionPolicy Bypass -File .\verify.ps1

# 字节数只作参考：英文原版 5141279 / 已打补丁 5137244，重打包会有差异，判定以 hook 与 assets 命中数为准
(Get-Item "$env:LOCALAPPDATA\Programs\Capy\resources\app.asar").Length

# 手工核对 asar 能否被解析（解析失败说明文件损坏）
node tools\asar.js list "$env:LOCALAPPDATA\Programs\Capy\resources\app.asar"
```

| 状态 | 数据特征 | 含义 | 处置 |
| --- | --- | --- | --- |
| **正常** | `asar=5137244`、`hook=yes`、`assets 248/1047` | 两层都生效 | 无需动作 |
| **半失效** | `hook=yes` 但 `assets 命中 < 248`；界面表现为大部分中文、设置页或菜单局部英文 | Capy 小版本更新改了部分资源文件名，运行时层仍在，静态层部分落空 | 重跑 `install.ps1`；仍缺的短语用 `08-common.json` 补，改完 `build-runtime.mjs` 即可生效 |
| **完全失效** | `hook=no`、`assets 0/1047 个 js 含中文` | 被 Capy 更新覆盖，或从未装成功 | 重跑 `install.ps1`；装完再跑一次 `verify.ps1` 确认 |
| **asar 损坏** | `node tools\asar.js list <路径>` 抛 JSON 解析错误，或 Capy 白屏/起不来 | 打包过程中断，或写入时文件被占用 | 立刻 `uninstall.ps1` 用备份盖回；备份不存在则只能重装官方安装包 |

字节数基准的来源：`5137244` 是本机 0.14.0.0 注入钩子后重新打包的大小，英文版在首次备份时抓到的原始文件约 `5135203`；重新打包会重排目录填充，字节数会有几十字节级差异。因此**不要只看字节数**：判定一律以 `hook=yes|no` 和 `assets N/1047` 为准，换版本后这两个字节数都会变。

## 三、安装前的三条检查

1. `node -v` 输出 `v18` 或更高。低于 18 会在 `apply.mjs` 的语法检查环节失败。
2. Capy 已完全退出（托盘图标也不在），否则 `app.asar` 被占用导致打包失败。
3. 确认 `%LOCALAPPDATA%\CapyZh\backup\<版本号>\` 可写，或该目录已有 `app.asar.orig`。备份是唯一回退手段。

## 四、不支持的能力

- 不改界面布局、字号、字体，只换文字。
- 不翻译代码块、终端输出、日志、文件内容。
- 不影响账号、订阅、模型调用与网络行为。
- 不在 macOS / Linux 上工作，也不提供 Capy 本体的任何下载。
