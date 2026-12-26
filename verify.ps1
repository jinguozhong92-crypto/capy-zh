# Capy 中文补丁 — 状态自检
# 用法：powershell -ExecutionPolicy Bypass -File .\verify.ps1 [-CapyPath <目录>]
# 判据：app.asar 里的注入标记 + 前端资源备份数（= 已汉化文件数）+ zh-runtime.js 是否存在。
[CmdletBinding()]
param([string]$CapyPath = "")

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
$MARK = "/*capy-zh:begin*/"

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

function Test-Hooked([string]$asar) {
  if (-not (Test-Path $asar)) { return $false }
  try {
    $txt = [System.Text.Encoding]::UTF8.GetString([System.IO.File]::ReadAllBytes($asar))
    return $txt.Contains($MARK)
  } catch { return $false }
}

try { $capy = Find-Capy } catch { Write-Host ("x " + $_.Exception.Message) -ForegroundColor Red; exit 2 }

$res = Join-Path $capy "resources"
$renderer = Join-Path $res "renderer"
$exe = Join-Path $capy "Capy.exe"
$asar = Join-Path $res "app.asar"
$zh = Join-Path $renderer "zh-runtime.js"
$ver = (Get-Item $exe).VersionInfo.ProductVersion
$env:CAPY_VERSION = $ver
$bak = Join-Path $env:LOCALAPPDATA ("CapyZh\backup\" + $ver)

Write-Host ("Capy   " + $capy)
Write-Host ("版本   " + $ver)

if (-not (Test-Path $asar)) {
  Write-Host "app.asar 不存在 —— 安装可能损坏，请重装官方 Capy。" -ForegroundColor Red
  exit 2
}

$asarLen = (Get-Item $asar).Length
$hooked = Test-Hooked $asar
$hookText = "no"
if ($hooked) { $hookText = "yes" }
Write-Host ("asar   " + $asarLen + " bytes  hook=" + $hookText)

# 直接看当前文件里有没有中文字符，比数备份文件可靠（备份下载后卸载不会消失）
$assetsDir = Join-Path $renderer "assets"
$patched = 0
$totalJs = 0
if (Test-Path $assetsDir) {
  $files = Get-ChildItem -Path $assetsDir -Recurse -Filter *.js -File -ErrorAction SilentlyContinue
  $totalJs = $files.Count
  $cjk = [regex]'[\u4e00-\u9fa5]'
  foreach ($f in $files) {
    try {
      if ($f.Length -gt 0 -and $cjk.IsMatch([System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8))) { $patched++ }
    } catch {}
  }
}
Write-Host ("assets " + $patched + "/" + $totalJs + " 个 js 含中文")

if (Test-Path $zh) {
  $zhKb = [math]::Round((Get-Item $zh).Length / 1024, 1)
  Write-Host ("zh-runtime.js  " + $zhKb + " KB")
} else {
  Write-Host "zh-runtime.js  缺失"
}

# 词典条目（按文件名顺序合并，后者覆盖前者）
$entries = 0
if (Test-Path "dict") {
  $merged = [System.Collections.Generic.Dictionary[string,string]]::new([System.StringComparer]::Ordinal)
  foreach ($f in (Get-ChildItem "dict" -Filter *.json | Sort-Object Name)) {
    if ($f.Name -eq "rules.json") { continue }
    try {
      $obj = Get-Content $f.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
      foreach ($p in $obj.PSObject.Properties) {
        if ($p.Name.StartsWith("__")) { continue }
        if ($p.Value -isnot [string]) { continue }
        if ($p.Value -ceq $p.Name) { continue }   # -ceq：区分大小写，否则 GitHub actions 会被误判成占位
        $merged[$p.Name] = $p.Value
      }
    } catch {
      Write-Host ("x 词典解析失败：" + $f.Name) -ForegroundColor Red
    }
  }
  $entries = $merged.Count
  Write-Host ("词典   " + $entries + " 条（区分大小写去重，含待翻译占位则不算）")
}

Write-Host ""
$hasBackup = Test-Path (Join-Path $bak "app.asar.orig")
if ($hooked -and (Test-Path $zh) -and $patched -gt 0) {
  Write-Host ("状态：补丁已生效（" + $ver + "）") -ForegroundColor Green
  if (-not $hasBackup) { Write-Host "注意：没有原始备份，当前无法卸载还原。" -ForegroundColor Yellow }
  exit 0
} elseif ($hooked -and -not (Test-Path $zh)) {
  Write-Host "状态：半失效 —— 主进程已注入但缺少 zh-runtime.js。" -ForegroundColor Yellow
  Write-Host "处置：重跑 install.ps1，或 node tools\build-runtime.mjs 后重启 Capy。"
  exit 1
} elseif ((-not $hooked) -and $patched -gt 0) {
  Write-Host "状态：半失效 —— 前端资源已汉化但 asar 未注入（多为 Capy 自动更新后）。" -ForegroundColor Yellow
  Write-Host "处置：重跑 install.ps1。"
  exit 1
} else {
  Write-Host ("状态：未打补丁（英文原版）") -ForegroundColor Gray
  if ($hasBackup) { Write-Host ("备份仍在：" + (Join-Path $bak "app.asar.orig")) }
  exit 0
}
