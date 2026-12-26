# Capy 中文补丁 — 安装 / 更新
# 用法：powershell -ExecutionPolicy Bypass -File .\install.ps1 [-CapyPath <目录>] [-NoLaunch] [-Force] [-DryRun]
[CmdletBinding()]
param(
  [string]$CapyPath = "",
  [switch]$NoLaunch,
  [switch]$Force,
  [switch]$DryRun
)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$KNOWN = @("0.14.0.0")
$MARK = "/*capy-zh:begin*/"

function Say([string]$m) { Write-Host $m }
function Warn([string]$m) { Write-Host ("! " + $m) -ForegroundColor Yellow }
function Fail([string]$m) { Write-Host ("x " + $m) -ForegroundColor Red; exit 1 }

# ---------- 0. 依赖检查（脚本不替你装环境） ----------
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Fail @"
没有找到 Node.js。
本补丁需要 Node.js 18 LTS 或更高版本（只使用内置模块，不需要 npm install）。
下载：https://nodejs.org/  安装后请关闭并重新打开 PowerShell，再运行本脚本。
"@
}
$nodeVer = (& node -v) 2>$null
if ($nodeVer -match "^v(\d+)\.") {
  $nodeMajor = [int]$Matches[1]
  if ($nodeMajor -lt 18) { Fail ("Node.js 版本过低：$nodeVer ，需要 18 LTS 或更高。") }
  Say ("Node.js $nodeVer")
} else {
  Warn "无法识别 Node.js 版本（$nodeVer），继续尝试。"
}
foreach ($t in @("tools\asar.js", "tools\apply.mjs", "tools\build-runtime.mjs", "tools\inject-main.mjs", "dict")) {
  if (-not (Test-Path $t)) { Fail ("补丁文件不完整，缺少：" + $t + "（请重新下载完整压缩包）") }
}

# ---------- 1. 定位 Capy ----------
function Find-Capy {
  if ($CapyPath) {
    if (Test-Path (Join-Path $CapyPath "Capy.exe")) { return (Resolve-Path $CapyPath).Path }
    throw ("-CapyPath 指向的目录里没有 Capy.exe：" + $CapyPath)
  }
  $list = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Capy"),
    (Join-Path $env:ProgramFiles "Capy"),
    (Join-Path ${env:ProgramFiles(x86)} "Capy")
  )
  foreach ($p in $list) {
    if ($p -and (Test-Path (Join-Path $p "Capy.exe"))) { return $p }
  }
  throw @"
没找到 Capy 安装目录。
已尝试：%LOCALAPPDATA%\Programs\Capy、%ProgramFiles%\Capy、%ProgramFiles(x86)%\Capy
如果 Capy 装在别处，请用：.\install.ps1 -CapyPath "D:\你的\Capy目录"
如果还没装 Capy，请先安装官方客户端（本补丁不含 Capy 本体），再回来运行。
"@
}

function Test-Hooked([string]$asar) {
  if (-not (Test-Path $asar)) { return $false }
  try {
    $txt = [System.Text.Encoding]::UTF8.GetString([System.IO.File]::ReadAllBytes($asar))
    return $txt.Contains($MARK)
  } catch { return $false }
}

function Step([string]$label, [string]$exe, [string[]]$argv) {
  Say ("  " + $label)
  & $exe @argv | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw ("失败：退出码 " + $LASTEXITCODE + "，命令 " + $exe + " " + ($argv -join " "))
  }
}

$capy = Find-Capy
$res = Join-Path $capy "resources"
$exe = Join-Path $capy "Capy.exe"
$renderer = Join-Path $res "renderer"
$asar = Join-Path $res "app.asar"
$ver = (Get-Item $exe).VersionInfo.ProductVersion
$env:CAPY_VERSION = $ver
$bak = Join-Path $env:LOCALAPPDATA ("CapyZh\backup\" + $ver)
$asarOrig = Join-Path $bak "app.asar.orig"

Say ("Capy 位置: " + $capy)
Say ("Capy 版本: " + $ver)

if ($KNOWN -notcontains $ver) {
  Warn ("这个版本（" + $ver + "）没有验证过。已知可用的版本：" + ($KNOWN -join ", "))
  Warn "未验证版本可能只生效一部分，或部分界面仍是英文。"
  if (-not $Force) {
    $ans = Read-Host "继续安装？(y/N)"
    if ($ans -notmatch "^(y|Y)") { Say "已取消，未做任何修改。"; exit 0 }
  }
}

$hooked = Test-Hooked $asar
$hasOrig = Test-Path $asarOrig

# ---------- 2. 预演模式 ----------
if ($DryRun) {
  $hookedText = "否"
  if ($hooked) { $hookedText = "是" }
  $origText = "否"
  if ($hasOrig) { $origText = "是（" + $bak + "）" }
  Say ""
  Say "[预演] 只读检查，不写盘、不关闭 Capy"
  Say ("  当前 app.asar 已打补丁: " + $hookedText)
  Say ("  原始备份存在: " + $origText)
  Say "  预计改动："
  & node "tools\apply.mjs" --renderer $renderer --dict "dict" --dry-run
  if ($LASTEXITCODE -ne 0) { Warn "预演扫描失败，见上面输出。" }
  Say ""
  Say "去掉 -DryRun 即可正式安装。"
  exit 0
}

# ---------- 3. 安全闸：已打补丁且无原始备份 → 拒绝覆盖 ----------
if ($hooked -and -not $hasOrig) {
  if (-not $Force) {
    Fail @"
当前 app.asar 已经被打过补丁，但没有原始备份（$asarOrig）。
此时重新安装会把「已汉化的包」当成原版备份下来，之后将无法还原英文。
处置：先运行 .\uninstall.ps1，或重装官方 Capy 安装包，然后再回来安装补丁。
（确实清楚风险时可加 -Force 跳过本检查。）
"@
  }
  Warn "已打补丁且无原始备份，按 -Force 继续（备份将是已汉化的包）。"
}

# ---------- 4. 安装 ----------
$restartNeeded = $false
try {
  Say "[1/6] 关闭 Capy…"
  Get-Process Capy -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 3
  if (Get-Process Capy -ErrorAction SilentlyContinue) { throw "Capy 仍在运行，无法改写 app.asar。请手动退出（含托盘图标）后重试。" }

  Say "[2/6] 备份原始文件…"
  New-Item -ItemType Directory -Force -Path $bak | Out-Null
  if (-not $hasOrig) {
    Copy-Item $asar $asarOrig -Force
    Say ("      已备份 app.asar → " + $asarOrig)
  } else {
    Say "      备份已存在，跳过（不会用已打补丁的包覆盖备份）"
  }

  Say "[3/6] 注入主进程、重新打包…"
  Step "清理旧解包目录" "node" @("tools\reset-app.mjs", "work\app")
  Step "解包原始 asar" "node" @("tools\asar.js", "extract", $asarOrig, "work\app")
  if (Test-Path "work\app\out\main\main.js.orig") { Remove-Item "work\app\out\main\main.js.orig" -Force }
  Step "注入中文运行时" "node" @("tools\inject-main.mjs", "--app", "work\app")
  Step "打包 asar" "node" @("tools\asar.js", "pack", "work\app", $asar)
  if (-not (Test-Hooked $asar)) { throw "打包后的 app.asar 里没有找到注入标记，打包结果不可信。" }

  Say "[4/6] 生成运行时词典…"
  Step "生成 zh-runtime.js" "node" @("tools\build-runtime.mjs", "--renderer", $renderer, "--dict", "dict")

  Say "[5/6] 修补前端资源…"
  Step "还原为英文" "node" @("tools\apply.mjs", "--renderer", $renderer, "--dict", "dict", "--restore")
  Step "应用中文" "node" @("tools\apply.mjs", "--renderer", $renderer, "--dict", "dict", "--apply")

  Say "[6/6] 启动 Capy…"
  if (-not $NoLaunch) { Start-Process $exe }
}
catch {
  Say ""
  Warn ("安装中断：" + $_.Exception.Message)
  if ((Test-Path $asarOrig) -and (-not (Test-Hooked $asar))) {
    Copy-Item $asarOrig $asar -Force
    Say "已用备份回滚 app.asar（界面恢复英文）。"
  }
  Say "详情见 work\install.out 与上面输出；可运行 .\verify.ps1 查看当前状态。"
  exit 1
}

Say ""
Say "完成。"
Say ("  备份目录: " + $bak)
Say "  改词办法: 编辑 dict 下的 json → node tools\build-runtime.mjs → 重启 Capy"
Say "  查状态:   powershell -ExecutionPolicy Bypass -File .\verify.ps1"
Say "  卸载还原: powershell -ExecutionPolicy Bypass -File .\uninstall.ps1"
