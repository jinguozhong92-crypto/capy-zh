# Capy 升级后的适配 SOP（以 0.15.x 为例）

补丁依赖两件事：**前端 `assets\*.js` 的内容哈希** 和 **服务端下发的文案键**。Capy 每次发版都可能动前者，动后端则可能改后者。所以升级后的正确做法不是「再点一次安装」，而是**先量、再补、再回归**，全程用命令判定，不靠肉眼。

本文所有命令都在补丁仓库根目录执行；`<Capy>` 指 Capy 安装目录，默认 `%LOCALAPPDATA%\Programs\Capy`。

---

## 0. 先记下现状（升级前）

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
```

记下三行：`版本`、`assets N/1047`、`词典 N 条`。升级后这些数字会变，变了才知道要补哪儿。

## 1. 升级后先量：补丁命中多少

```powershell
# 1.1 官方更新会把 app.asar 和 assets 写回英文，先确认补丁确实掉了
powershell -ExecutionPolicy Bypass -File .\verify.ps1
# 期望：hook=no、assets 0/<新总数>、状态：未打补丁（英文原版）

# 1.2 看新版本的资源布局与命中的文件数（不写任何文件）
node tools\apply.mjs --dry-run

# 1.3 看「词典里还没有的候选文案」，确认新版有没有新增界面文案
node tools\apply.mjs --coverage
```

`--dry-run` 打印将要改动的文件与处数（前 12 个），`--coverage` 把词典未覆盖的候选文案按出现次数写到 `work\coverage.txt` 并打印前 30 条。判读规则：

| 观察 | 含义 | 处理 |
|---|---|---|
| 命中文件数接近新总数（如 250/260） | 布局没变，只是数量变了 | 直接进第 2 步 |
| 命中文件数明显下降（如 180/260） | 部分 bundle 被重命名或拆包 | 看 `--coverage` 的候选清单，进第 3 步重建词典 |
| 只命中个位数 | 打包方式大改（例如改成 chunk 分片） | 先别装，按第 3 步整轮重扫 |

## 2. 装上，然后逐页扫描

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch

# 2.1 带调试端口启动，让扫描脚本能读到真实 DOM
& "$env:LOCALAPPDATA\Programs\Capy\Capy.exe" --remote-debugging-port=9222

# 2.2 扫描全部路由（脚本自己点开设置里的每个页面）
node tools\scan-ui.mjs --out work\ui-scan.json
```

扫描只读 DOM，不改 Capy 的任何文件；`work\` 已被 `.gitignore` 排除，里面的内容**不要提交**（含本机工作区名、账号、用量数字）。

## 3. 差分出真实待翻，补词典

```powershell
# 3.1 生成骨架：左侧英文，右侧留空/与左侧相同 = 待翻译占位
node tools\dict-diff.mjs --scan work\ui-scan.json --write-json dict\09-v015.json

# 3.2 手工把右侧改成中文（占位条目安装时原样保留，不会把英文弄坏）
#     只翻「成句的界面文案」；模型名、集成名、主题名、代码片段保持英文

# 3.3 重新生成运行时层并安装
node tools\build-runtime.mjs --renderer "$env:LOCALAPPDATA\Programs\Capy\resources\renderer" --dict dict
powershell -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch
```

`dict-diff` 会把缺口分成两类输出，**不要**把「按设计保留英文」那批也塞进词典：

- **真实待翻**：含小写单词、带空格的句子，例如 `Deleted thread`、`Start Capy conversation`。
- **按设计保留**：`Anthropic`、`Catppuccin`、`add`、`AWS` 这类专名与碎片。

## 4. 回归验证（四道）

```powershell
# 4.1 补丁状态
powershell -ExecutionPolicy Bypass -File .\verify.ps1
# 期望：hook=yes、assets N/<新总数>、状态：补丁已生效（<新版本>）

# 4.2 覆盖率：真实待翻必须为 0
node tools\dict-diff.mjs --scan work\ui-scan.json --report docs\coverage.md
# 期望：真实待翻 0 条；其余「保留英文」条目逐条确认是有意为之

# 4.3 仓库自检：语法、JSON、数字声明、链接、BOM
node tools\ci-check.mjs
# 期望：通过（0 条错误）

# 4.4 界面抽查：通用 / 外观 / 技能 / 模型 / 安全 五个页面各看一眼
```

## 5. 提交与发版

```powershell
# 5.1 新版本目录下的备份不能进仓库；只提交 dict / docs / README / 截图
git status --short

# 5.2 版本号写进文件名与 README
#     Release 名：v<Capy 版本>-r<N>，例如 v0.15.0.0-r1
powershell -ExecutionPolicy Bypass -File .\package-release.ps1

# 5.3 打 tag、发 Release、附 zip 与 sha256
git tag -a v0.15.0.0-r1 -m "Capy 0.15.0.0 适配"
git push origin main --tags
gh release create v0.15.0.0-r1 output\capy-zh-v0.15.0.0-r1.zip output\capy-zh-v0.15.0.0-r1.zip.sha256 --notes-file output\notes.md
```

改 tag 指向时必须用 `--force-with-lease`，不要用 `--force`；先 `git fetch --tags --force` 再推，否则 lease 会拒绝。

## 6. 回滚（适配失败时）

```powershell
# 回到升级前的英文原版（备份按版本号分目录，0.14 的备份不会被 0.15 覆盖）
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1

# 想保留中文但当前版本装不上：把 Capy 降级回 0.14.0.0 后重跑 install.ps1
```

---

## 判定口径（避免自欺）

| 说法 | 是否算证据 |
|---|---|
| 界面看着是中文 | ❌ 不算，可能是缓存或局部命中 |
| `verify.ps1` 报 `hook=yes` + `assets N/M` | ✅ 算 |
| `asar` 字节数等于某个固定值 | ❌ 不算（重打包会有差异），只看 `hook=yes/no` |
| `dict-diff` 报「真实待翻 0」 | ✅ 算，且要求先跑过第 2 步的真实扫描 |
| `install.ps1` 输出「N 处替换」 | ⚠️ 部分算，只能说明写入了，不能说明翻对了 |

## 已知会反复出现的情况

- **Capy 自动更新会把补丁冲掉**：升级后界面回英文是预期行为，重跑 `install.ps1` 即可；备份按版本号另存，旧版本备份不会被污染。
- **服务端文案（SSR）在没有网络或接口变动时会退化成英文**：运行时层按 `key → 中文` 映射，词典里没有的键原样显示。补法是往 `dict/08-common.json` 或新 `dict/09-*.json` 加一行。
- **扫描脚本读不到 DOM**：多半是没带 `--remote-debugging-port=9222`，或者 Capy 已经在运行（复用了旧进程）。先完全退出 Capy 再带参数启动。
