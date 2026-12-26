# Capy 中文补丁 — 卸载（还原官方原版）
# 用法：powershell -ExecutionPolicy Bypass -File .\uninstall.ps1 [-CapyPath <目录>] [-NoLaunch] [-Force]
[CmdletBinding()]
param(
  [string]$CapyPath = "",
  [switch]$NoLaunch,
  [switch]$Force
)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Say([string]$m) { Write-Host $m }
function Warn([string]$m) { Write-Host ("! " + $m) -ForegroundColor Yellow }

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
  throw "没找到 Capy 安装目录，请用 -CapyPath 指定。"
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Warn "没有找到 Node.js。修复前端资源需要它；app.asar 的还原仍会继续。"
  Warn "下载：https://nodejs.org/ （安装后重开 PowerShell 再跑一次可完全还原）"
}

$capy = Find-Capy
$res = Join-Path $capy "resources"
$renderer = Join-Path $res "renderer"
$exe = Join-Path $capy "Capy.exe"
$asar = Join-Path $res "app.asar"
$ver = (Get-Item $exe).VersionInfo.ProductVersion
$env:CAPY_VERSION = $ver
$bak = Join-Path $env:LOCALAPPDATA ("CapyZh\backup\" + $ver)
$asarOrig = Join-Path $bak "app.asar.orig"

Say ("Capy 位置: " + $capy)
Say ("Capy 版本: " + $ver)

Get-Process Capy -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 3
if (Get-Process Capy -ErrorAction SilentlyContinue) {
  Warn "Capy 仍在运行，app.asar 可能被占用。请手动完全退出（含托盘图标）后重试。"
}

$restoredAsar = $false
if (Test-Path $asarOrig) {
  Copy-Item $asarOrig $asar -Force
  $restoredAsar = $true
  Say ("已还原 app.asar，来源备份：" + $asarOrig)
} else {
  Warn "没有找到本版本的原始备份：" + $asarOrig
  Warn "app.asar 无法自动还原。请卸载 Capy 后重新安装官方安装包（用户数据不受影响）。"
  Warn "下面仍会还原前端资源并删除 zh-runtime.js。"
}

if ($nodeCmd) {
  & node "tools\apply.mjs" --renderer $renderer --dict "dict" --restore | Out-Null
  if ($LASTEXITCODE -ne 0) { Warn ("还原前端资源失败，退出码 " + $LASTEXITCODE) }
  else { Say "已还原前端资源（assets）" }
}

$zh = Join-Path $renderer "zh-runtime.js"
if (Test-Path $zh) { Remove-Item $zh -Force; Say "已删除 zh-runtime.js" }

Say ""
if ($restoredAsar) {
  Say "已还原为英文原版。"
} else {
  Say "部分还原完成：前端资源已回英文，app.asar 需要重装官方 Capy 才能彻底恢复。"
}
if (-not $NoLaunch) { Start-Process $exe }
