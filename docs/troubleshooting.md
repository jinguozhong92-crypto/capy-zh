# 排错手册：症状 → 诊断命令 → 处置

本文件按「你看到什么」组织，每条给出可直接粘贴的诊断命令和对应的处置动作，先诊断再动手，不要急着重装。

## 0. 通用现场信息（先收集这三条）

```powershell
node -v
powershell -ExecutionPolicy Bypass -File .\verify.ps1
Get-Content .\work\install.out -Tail 40
```

`verify.ps1` 的三项（`asar` 字节数、`hook` 布尔、`assets` 命中数）与 `work\install.out` 的最后 40 行，足够定位绝大多数问题。

## 1. 白屏或 Capy 打不开

**诊断**

```powershell
(Get-Item "$env:LOCALAPPDATA\Programs\Capy\resources\app.asar").Length
node tools\asar.js list "$env:LOCALAPPDATA\Programs\Capy\resources\app.asar"
```

- 字节数是 `5137244`，且 `asar.js list` 能正常输出文件树 → asar 本身完好，问题在前端资源。
- 字节数异常，或 `list` 抛 JSON 解析错误 → asar 损坏，打包中断或被写入时占用。

**处置**

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

还原后仍白屏，说明不是补丁引起，用官方安装包覆盖安装。能还原就重跑 `install.ps1`，并在重跑前确认 Capy 完全退出。

## 2. 界面出现乱码（方块、问号、`锟斤拷`）

**诊断**：先判断是哪一个分辨率，看乱码出现在静态按钮还是 SSR 文案里。

```powershell
node tools\apply.mjs --renderer "$env:LOCALAPPDATA\Programs\Capy\resources\renderer" --dict dict --dry-run
```

- 若 `apply.mjs` 报冲突行里的中文正常显示，说明词典文件编码正确，乱码来自控制台代码页而非补丁。
- 若词典本身读出来就是乱码 → 词典被存成了 GBK/ANSI。

**处置**

1. 把对应 `dict\*.json` 用编辑器另存为 **UTF-8（无 BOM 也可，有 BOM 亦可）**。
2. 重跑 `install.ps1`。
3. 控制台日志乱码不影响结果，可用 `chcp 65001` 后再执行以获得可读日志。

## 3. 一部分仍然是英文

**诊断**

```powershell
node tools\apply.mjs --renderer "$env:LOCALAPPDATA\Programs\Capy\resources\renderer" --dict dict --coverage
node tools\scan-ui.mjs --out work\ui-scan.json
```

`--coverage` 列出字典没覆盖到的候选文案；`scan-ui.mjs` 需要 Capy 以 `--remote-debugging-port=9222` 启动，它会自动从侧栏链接发现 `/settings*` 路由并逐页扫描。

**处置**：分两类处理，别把品牌名当成漏翻。

1. 该保留的：品牌名、模型名、人名、仓库名、工作区名、代码片段——故意不翻。
2. 漏网的：把扫描出的条目加进 `dict\08-common.json`（只作用于界面文字，最安全），然后：

```powershell
node tools\build-runtime.mjs --renderer "$env:LOCALAPPDATA\Programs\Capy\resources\renderer" --dict dict
```

重启 Capy 生效，不需要重打包 asar。若漏的是按钮、菜单这类写死在 `assets\*.js` 里的文案，改 `01-core.json` 后必须重跑 `install.ps1`。

## 4. install 报 node 找不到

**症状**：`"node" 不是内部或外部命令` 或 `上一步失败，退出码 ...：node tools\...`

**诊断**

```powershell
where.exe node
node -v
```

**处置**：装 Node.js **18 LTS 或更高**，安装后重开 PowerShell 让 PATH 生效。本补丁零 npm 依赖，**不需要** `npm install`，也不需要装 asar 之类的全局包。

## 5. install 报「没找到 Capy 安装目录」

**诊断**

```powershell
Test-Path "$env:LOCALAPPDATA\Programs\Capy\Capy.exe"
Get-ChildItem "C:\Program Files\Capy\Capy.exe","C:\Program Files (x86)\Capy\Capy.exe" -ErrorAction SilentlyContinue
```

脚本按 `%LOCALAPPDATA%\Programs\Capy` → `Program Files\Capy` → `Program Files (x86)\Capy` 顺序探测。三处都没有就说明装在了自定义路径。

**处置**：显式传路径。

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -CapyPath "D:\Apps\Capy"
```

`-CapyPath` 指向包含 `Capy.exe` 的那个目录，不是 `resources`。

## 6. 打包失败、asar 被占用

**症状**：日志停在 `[3/6]` 的「打包 asar」，报 `EBUSY` / `EPERM` / `resource busy or locked`。

**诊断**

```powershell
Get-Process Capy,CapyHelper -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,Path
```

**处置**

1. 从托盘退出 Capy，确认进程列表为空。
2. 若 Capy 由更新程序拉起，等几秒再查一次。
3. 重跑 `install.ps1`，脚本第 1 步会 `Stop-Process -Force` 并等 3 秒。
4. 仍被占用说明有别的进程持有句柄（同步盘、杀软扫描），关掉后重试。

## 7. 杀软或 EDR 拦了

**症状**：脚本报无法写入、`app.asar` 在几秒后被还原、`renderer\zh-runtime.js` 装完就不见了。

**诊断**

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
Get-ChildItem "$env:LOCALAPPDATA\Programs\Capy\resources\renderer\zh-runtime.js"
```

**处置**

1. 本补丁全部脚本可直接打开阅读：无网络请求、无外链下载、无服务注册、无启动项、不读凭据。先把 `tools\` 与自己要跑的 `install.ps1` 看完再决定是否放行。
2. 在杀软里把 **Capy 安装目录** 与 **本补丁目录** 加入排除项后重跑。
3. 不要为了绕过检测去加壳或混淆脚本——那会让别人无法审计，也更容易被判为恶意。

## 8. 卸载后仍然是中文

**诊断**

```powershell
powershell -ExecutionPolicy Bypass -File .\verify.ps1
Test-Path "$env:LOCALAPPDATA\CapyZh\backup"
```

**处置**

1. 若 `hook=yes`：`app.asar` 没被盖回，备份可能缺失或不匹配版本号。检查 `%LOCALAPPDATA%\CapyZh\backup\<版本号>\app.asar.orig` 是否存在。
2. 若 `hook=no` 但界面仍中文：属于前端资源层的残留（或被另一份补丁盖住），重跑 `uninstall.ps1`。
3. 界面在重启后自己变回中文，说明有第二个 Capy 安装在别的路径且仍带补丁，用 `-CapyPath` 分别处理。

## 9. 备份丢失

**症状**：`uninstall.ps1` 打印「没有找到备份，跳过 app.asar」，界面保持中文。

**处置**：备份是唯一回退手段，删了就无法用脚本逆向还原。

1. 用官方安装包覆盖安装，或卸载后重装 Capy——两者都会把 `app.asar` 与 `renderer` 恢复为原版。
2. 之后先跑一次 `install.ps1` 让脚本重新生成本版本的备份，再动别的。
3. 备份路径：`%LOCALAPPDATA%\CapyZh\backup\<版本号>\app.asar.orig` 与 `...\<版本号>\assets\`，别放进会被清理工具扫描的临时目录。

## 10. CDP 连不上：`connect ECONNREFUSED 127.0.0.1:9222`

**性质**：这是探针没连上，**不是补丁失败**。`scan-ui.mjs` 与调试用的 `eval` 类脚本需要 Capy 以远程调试端口启动。

**诊断**

```powershell
Get-Process Capy | Select-Object Id,ProcessName
Test-NetConnection 127.0.0.1 -Port 9222 -InformationLevel Quiet
```

**处置**

1. 退出 Capy，用带端口的命令行启动：

```powershell
& "$env:LOCALAPPDATA\Programs\Capy\Capy.exe" --remote-debugging-port=9222
```

2. 端口被占用就换端口，并在调用时同步传 `--port`：`node tools\scan-ui.mjs --port 9333`。
3. 连不上不影响界面汉化，跳过扫描直接用 `08-common.json` 手工补词即可。

## 11. 附：脚本自身的已知坑（都已在当前版本修掉，改造脚本时别再踩）

| 现象 | 根因 | 正确做法 |
| --- | --- | --- |
| `uninstall.ps1` 跑一半中断，报 `NativeCommandError` | PowerShell 5.1 把 node 写到 stderr 的内容当致命错误 | 日志用 `console.log` 走 stdout，stderr 只留真错误；必要时 `$ErrorActionPreference = "Continue"` |
| 满屏 `MethodNotFound`、`.Trim()` 不存在 | 管道里把 `ErrorRecord` 当字符串调 `.Trim()` | 先转字符串或改用 `ForEach-Object { "$_" }` |
| 清理 `work\app` 被安全策略拒绝 | `Remove-Item -Recurse -Force` 的目标不在 cwd 下 | 改用 `node tools\reset-app.mjs work\app`，删除目标固定在工作区内 |
| 嵌套 `Start-Process powershell` 启动失败，报 `NO_PROXY` / `no_proxy` 关键字重复 | 环境变量大小写重复键 | 在当前会话直接执行，不再嵌套起子进程 |
| 打包成功但 Capy 起不来 | 打包时 asar 仍被占用，写出截断文件 | 先杀进程再打包，打完用 `asar.js list` 验一遍 |
| 重复安装后中文变乱 | 把已翻译的中文再当英文翻一遍 | 第 5 步固定「先 `--restore` 再 `--apply`」 |
