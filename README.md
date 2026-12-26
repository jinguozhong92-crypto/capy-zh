# Capy 中文补丁（capy-zh）

[![CI](https://github.com/jinguozhong92-crypto/capy-zh/actions/workflows/ci.yml/badge.svg)](https://github.com/jinguozhong92-crypto/capy-zh/actions/workflows/ci.yml)

给 **Capy 桌面客户端**（Electron，Windows）套的简体中文界面。不是插件，也不是修改版安装包：它是一个**对已安装目录打补丁、可一键还原**的本机工具。

**简体中文** | [English](README.en.md)

| 项目 | 说明 |
|---|---|
| 支持版本 | Capy **0.14.0.0**（Windows 10/11 x64），唯一实测组合；0.15.x 按 [适配 SOP](docs/upgrade.md) 处理 |
| 词典规模 | **3284 条词条 + 91 条正则模板**（去重后 3080 个唯一键，其中 3066 条生效、14 条原样保留项不参与替换） |
| 覆盖范围 | 前端资源 **248 个文件 / 4860 处** + 服务端下发文案与探索市场（插件、MCP 服务器、技能、主题、详情页及 257 个市场条目的页面标题）的运行时替换 |
| 安装耗时 | 约 **20 秒**（含自动重启 Capy） |
| 依赖 | Node.js 18+；零 npm 依赖，不需要 `npm install` |
| 还原 | 备份完整，`uninstall.ps1` 一键回英文 |
| 联网 | 无。不下载 Capy、不联网校验、无遥测 |

| 设置 · 通用 | 设置 · 技能 |
|---|---|
| ![设置通用](assets/screenshots/settings.png) | ![设置技能](assets/screenshots/skills.png) |

---

## 30 秒开始用

### 第 0 步：确认环境（自己配好，脚本不做安装）

| 需要 | 检查命令 | 没有怎么办 |
|---|---|---|
| **Windows 10/11 x64** | `winver` | 其他系统不支持 |
| **Capy 0.14.0.0 已安装** | 打开能正常用 | 先装官方 Capy，本补丁不含本体 |
| **Node.js 18 LTS+** | `node -v` 应输出 `v18.x` 及以上 | 装 [Node.js LTS](https://nodejs.org/)，装完**重开** PowerShell 再验 |
| **PowerShell 5.1 或 7** | `$PSVersionTable.PSVersion` | 系统自带 5.1，无需额外装 |

> 不需要管理员权限（Capy 装在 `%LOCALAPPDATA%\Programs\Capy` 时）。装在 `Program Files` 才需要用管理员 PowerShell。

### 第 1 步：拿到补丁

两种都行：

```powershell
# 方式 A：Git 克隆（推荐，方便以后更新）
git clone https://github.com/jinguozhong92-crypto/capy-zh.git
cd capy-zh
```

或到 [Releases](../../releases) 下载 `capy-zh-v0.14.0.0-r2.zip`（在 Releases 页面的 Assets 里），解压到任意目录（**路径含空格或中文也没问题**）。

### 第 2 步：先体检，再安装

```powershell
# 只看会改什么，不写盘（推荐第一次跑）
powershell -ExecutionPolicy Bypass -File .\install.ps1 -DryRun

# 确认无误，正式安装
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

脚本会自己：**关闭 Capy → 备份原文件 → 注入运行时 → 重新打包 asar → 修补前端资源 → 启动 Capy**。打开后界面就是中文。

### 第 3 步：确认状态

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
```

期望输出类似：

```
asar   5137244 bytes  hook=yes
assets 248/1047 个 js 含中文
zh-runtime.js  671.7 KB
词典   3066 条（与构建同规则：区分大小写去重，跳过占位）
状态：补丁已生效（0.14.0.0）
```

### 卸载还原

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

会把 `app.asar` 和前端资源逐文件还原成官方原版，删掉 `zh-runtime.js`，再重启 Capy。

---

## 常用操作速查

| 我想…… | 命令 |
|---|---|
| 静默安装不自动启动 | `.\install.ps1 -NoLaunch` |
| Capy 装在非默认目录 | `.\install.ps1 -CapyPath "D:\Apps\Capy"` |
| 跳过版本确认（自动化） | `.\install.ps1 -Force` |
| 只看影响不写盘 | `.\install.ps1 -DryRun` |
| 卸载后不自动启动 | `.\uninstall.ps1 -NoLaunch` |
| 查补丁状态 | `.\verify.ps1` |

---

## Capy 升级了怎么办

**重跑 `install.ps1` 就行。** 脚本按版本号各存一份备份（旧的不删），不会把已打补丁的文件当成原版污染新备份。

升级后常见现象：界面中英混杂 = 补丁半失效，不是坏了 → 重跑安装即可。

想给新版补全中文（前端改版后通常要补词），按 [`docs/upgrade.md`](docs/upgrade.md) 的 SOP 走：量命中率 → 扫描界面 → 差分补词 → 四道回归。

---

## 改某个词的翻译（不用重打包）

词典在 `dict/`，格式就是「英文原文: 中文译文」，UTF-8：

| 文件 | 内容 |
|---|---|
| `dict/01-core.json` | 通用界面、按钮、菜单 |
| `dict/02-settings.json` | 设置页 |
| `dict/03-ui.json` | 设置页补充 |
| `dict/04-ssr.json` | 服务端下发的文案 |
| `dict/05-extra.json` | 兜底常用词 |
| `dict/06-ssr-a.json` / `07-ssr-b.json` | 大块服务端文案（分批） |
| `dict/08-common.json` | 界面通用词（**自建词条放这里最安全**） |
| `dict/08-marketplace.json` | 探索市场：分类、筛选、排序、搜索与空状态 |
| `dict/09-listings.json` | 市场卡片：队长、插件、技能、主题的名称与简介 |
| `dict/10-embedded-skills.json` | 插件详情页内嵌技能的名称与说明 |
| `dict/11-preview-variants.json` | 插件/技能预览文案的截断变体与标点变体 |
| `dict/12-detail-dynamics.json` | 详情页动态文案：自动化、安装前提、输入项、版本说明 |
| `dict/13-display-titles.json` | 市场详情页标题（257 个插件、技能、MCP 条目的通用名称与描述性标题） |
| `dict/rules.json` | 带变量的模板，如 `^Edit shortcut for (.+)$` |

词典**按文件名顺序加载，后面的覆盖前面的**。所以想改任何一条，自己新建一个 json 写一条就够，不用动别人的文件。

- **只改界面文本**（推荐）：加进 `dict/08-common.json` → `node tools/build-runtime.mjs` → 重启 Capy。**不重打包 asar，秒级生效。**
- **改按钮/菜单等写死在资源包里的文案**：加进 `dict/01-core.json` → 重跑 `install.ps1`。

---

## 还有英文？自己扫一遍

```powershell
# 1) 以调试端口启动 Capy（先完全退出 Capy）
& "$env:LOCALAPPDATA\Programs\Capy\Capy.exe" --remote-debugging-port=9222

# 2) 另开一个 PowerShell 扫描（脚本会自动遍历侧栏里的所有设置页路由）
node tools\scan-ui.mjs
```

输出「未翻译英文 N 条」并写入 `work/ui-scan.json`。

先说清楚**该保留的**：品牌名（GitHub、Slack、Linear、Capy）、模型名、人名、工作区名、仓库名、代码片段——这些是故意不翻的。
**漏网的**才加词典：

```powershell
node tools\build-runtime.mjs      # 重建 zh-runtime.js
# 重启 Capy 生效
```

---

## 原理（一句话两层）

Capy 的界面文字有两个来源，所以补丁也必须分两层：

```
┌─ 第 1 层：前端资源包（静态） ────────────────────────────┐
│ resources\renderer\assets\*.js                            │
│ 1047 个 js 里命中 248 个 → 替换写死的英文字面量 4860 处  │
│ 安装时执行；先 restore 再 apply，重复安装幂等             │
└───────────────────────────────────────────────────────────┘
┌─ 第 2 层：运行时（动态） ────────────────────────────────┐
│ resources\app.asar → 主进程入口注入 ~90 行钩子            │
│ 页面加载后读 renderer\zh-runtime.js 的词典                │
│ 替换文本节点 + placeholder / aria-label / title           │
│ MutationObserver 跟进后续渲染，800ms / 2500ms 各补扫一轮  │
└───────────────────────────────────────────────────────────┘
```

为什么必须有第 2 层：侧栏、通用设置这些文案是**服务端下发的 HTML**，本地资源包里根本没有，只改资源包永远翻不干净。

细节见 [docs/how-it-works.md](docs/how-it-works.md)。

---

## 已知未汉化

以下英文是**有意保留**的，不是漏翻。完整清单（含出现路由）见 [docs/coverage.md](docs/coverage.md)，随时可用 `node tools\dict-diff.mjs --scan work\ui-scan.json --report docs\coverage.md` 重算。

| 类别 | 例子 | 为什么不翻 |
|---|---|---|
| 模型与厂商名 | `Anthropic`、`OpenAI`、`AWS`、`Azure` | 专有名词，翻了反而找不到 |
| 第三方集成名 | `GitHub Actions`、`Linear`、`Notion` | 对方品牌，官方界面也用英文 |
| 配色主题名 | `Catppuccin`、`Absolutely` | 主题的作者命名，改了会对不上别人的截图与配置 |
| 单位与代码片段 | `0 / 0 GB`、`API`、短标识符 | 数字与标识符不该本地化 |
| 你本机的内容 | 工作区名、账号名、用量数字、时间戳 | 属于数据不属于界面，词典里也没有 |

当前扫描结论：**成句的界面文案 0 条待翻**；上面这些按设计保留。

## 已知限制

- **品牌名、模型名、人名、工作区名、仓库名保留原文**——翻了反而看不懂。
- **多段拼接的句子**（例如 `Worked for 1s` 被拆成三个文本节点）只能逐段直译，读起来会略断。
- **服务端以后新增的文案**没收录就显示英文。往 `dict/04-ssr.json` 加一行即可。
- **只测过 Windows + Capy 0.14.0.0**；其他版本未验证（脚本会警告）。
- **备份是唯一退路**：`%LOCALAPPDATA%\CapyZh\backup\<版本号>\` 被删就回不到官方原版，只能重装 Capy。
- **Capy 自动更新会覆盖补丁**：升级后重跑 `install.ps1`。

兼容性矩阵与失效判定见 [docs/compatibility.md](docs/compatibility.md)；排错见 [docs/troubleshooting.md](docs/troubleshooting.md)。

---

## 目录

```
capy-zh/
  install.ps1        安装 / 更新（关 Capy → 备份 → 注入 → 打包 → 修补 → 启动）
  uninstall.ps1      卸载还原（只依赖备份）
  verify.ps1         状态自检（asar 字节数 + hook 标记 + 命中数）
  dict/              翻译词典（CC0）
  tools/             补丁工具（asar 读写、字符串扫描、注入、词典构建、漏翻扫描）
  docs/              兼容性、原理、排错
  assets/screenshots/ 界面截图
  work/              运行时产生的解包目录与日志（不入库，可随时删）
```

---

## 许可与声明

- 脚本与工具：**MIT**（见 [LICENSE](LICENSE)）
- 词典：**CC0-1.0**（公共领域，随便用）
- 不含、不下载、不再分发 Capy 的任何代码或二进制；非官方项目，与 Capy 官方无关联
- 使用前请读 [NOTICE.md](NOTICE.md) 与 [DISCLAIMER.md](DISCLAIMER.md)

## 参与

- 只改 `dict/` 的漏翻 PR 最受欢迎。
- 适配新版本请附 `verify.ps1` 输出与 `install.ps1` 日志。
- 请勿提交 Capy 的二进制、asar 内容或反编译代码。
