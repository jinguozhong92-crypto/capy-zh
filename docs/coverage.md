# 汉化覆盖率报告（scan）

> 由 `node tools/dict-diff.mjs --scan work/ui-scan.json --report docs/coverage.md` 生成。数字随词典增长变化，重跑即更新。报告默认已剔除本机个人信息（工作区名、账号、用量与时间戳、本地路径、域名），可直接公开。

## 总览

| 指标 | 数值 |
|---|---|
| 扫描路由数 | 33 |
| 页面上露出的英文条目 | 46 |
| 词典精确命中 | 3（6.5%） |
| 正则规则命中 | 1（2.2%） |
| **真实待翻（成句的界面文案）** | **0** |
| 按设计保留英文（产品名/主题名/碎片） | 42 |

「词典命中」= 静态层或运行时层有精确条目；「规则命中」= 命中 `dict/rules.json` 的正则模板（含变量的文案）。

## 真实待翻

无 —— 界面上成句的文案已经全部是中文。

## 按设计保留英文

模型名、第三方集成名、配色主题名，以及从代码块与资源路径里切出来的碎片。翻它们只会让界面更难认，所以不进词典。下表是当时的完整清单，供核对：

| # | 条目 | 出现路由 |
|---|---|---|
| 1 | `0 / 0 GB` | `/settings/org/billing` |
| 2 | `Absolutely` | `/settings/appearance` |
| 3 | `add` | `/settings/appearance` |
| 4 | `Anthropic` | `/settings/models` `/settings/import` |
| 5 | `API` | `/settings/general` `/settings/appearance` `/settings/profile` `/settings/security` `/settings/referrals` `/settings/experiments` |
| 6 | `AWS` | `/settings/cloud-credentials` |
| 7 | `Azure` | `/settings/cloud-credentials` |
| 8 | `Catppuccin` | `/settings/appearance` |
| 9 | `Claude Opus 5.5` | `/settings/models` |
| 10 | `Codex` | `/settings/appearance` `/settings/import` |
| 11 | `Everforest` | `/settings/appearance` |
| 12 | `Evernight` | `/settings/appearance` |
| 13 | `export` | `/settings/appearance` |
| 14 | `Firecrawl` | `/settings/appearance` |
| 15 | `function` | `/settings/appearance` |
| 16 | `Git` | `/settings/git` |
| 17 | `GitHub` | `/settings/appearance` `/settings/security` `/settings/notifications` `/settings/integrations` |
| 18 | `GitHub Actions` | `/settings/security` |
| 19 | `Google` | `/settings/general` `/settings/security` |
| 20 | `GPT-5.6 Luna` | `/settings/org/usage` |
| 21 | `GPT-6 Luna` | `/settings/org/usage` |
| 22 | `Gruvbox` | `/settings/appearance` |
| 23 | `Hub` | `/settings/appearance` |
| 24 | `JEA` | `/settings/org/general` |
| 25 | `JW` | `/settings/org/general` |
| 26 | `jwk` | `/settings/cloud-credentials` |
| 27 | `Linear` | `/settings/appearance` `/settings/notifications` `/settings/models` `/settings/integrations` |
| 28 | `Lite` | `/settings/org/docks` |
| 29 | `Logo` | `/settings/org/general` |
| 30 | `Notion` | `/settings/appearance` |
| 31 | `number` | `/settings/appearance` |
| 32 | `OLED` | `/settings/appearance` |
| 33 | `openid-configura` | `/settings/cloud-credentials` |
| 34 | `return` | `/settings/appearance` |
| 35 | `Revyl` | `/settings/integrations` |
| 36 | `RTRX` | `/settings/cloud-credentials` |
| 37 | `s.json` | `/settings/cloud-credentials` |
| 38 | `Slack` | `/settings/notifications` `/settings/models` `/settings/integrations` |
| 39 | `Tailscale` | `/settings/integrations` |
| 40 | `tion` | `/settings/cloud-credentials` |
| 41 | `Vault` | `/settings/cloud-credentials` |
| 42 | `Vercel` | `/settings/cloud-credentials` |

## 怎么补

```powershell
# 1. 带调试端口启动 Capy，扫描界面
Capy.exe --remote-debugging-port=9222
node tools\scan-ui.mjs --out work\ui-scan.json
# 2. 把缺口写成骨架（左右相同 = 待翻译，安装时原样保留）
node tools\dict-diff.mjs --scan work\ui-scan.json --write-json dict\09-scan.json
# 3. 手工把右侧改成中文，然后重装
node tools\build-runtime.mjs --renderer <Capy>\resources\renderer --dict dict
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

生成报告：`node tools\dict-diff.mjs --scan work\ui-scan.json --report docs\coverage.md`。
