<#
.SYNOPSIS
    打包发布件：把补丁目录里需要随 GitHub Release 分发的东西压成 zip，并生成 SHA256。

.DESCRIPTION
    只收「用户需要的东西」：脚本、工具、词典、文档、截图、许可证。
    不收：work/（扫描与本机数据）、dev/、output/、node_modules/、.git/、本机备份。
    默认输出到 output\capy-zh-v<版本>-r<修订>.zip，同时写 .sha256。

.PARAMETER CapyVersion
    Capy 版本号，例如 0.15.0.0。省略时从本机已安装的 Capy 读取，读不到就报错。

.PARAMETER Revision
    同一 Capy 版本下的补丁修订号，默认 1。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\package-release.ps1
    powershell -ExecutionPolicy Bypass -File .\package-release.ps1 -CapyVersion 0.15.0.0 -Revision 2
#>
[CmdletBinding()]
param(
    [string]$CapyVersion,
    [int]$Revision = 1,
    [string]$CapyPath
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
Set-Location $root

function Say($m) { Write-Host $m }
function Fail($m) { Write-Host "  x $m" -ForegroundColor Red; exit 1 }
function Ok($m) { Write-Host "  + $m" -ForegroundColor Green }

# 版本号：没传就读已安装的 Capy
if (-not $CapyVersion) {
    if (-not $CapyPath) {
        $CapyPath = Join-Path $env:LOCALAPPDATA "Programs\Capy"
    }
    foreach ($n in @("Capy.exe", "app.asar", "resources\app.asar")) {
        $p = Join-Path $CapyPath $n
        if (Test-Path $p) {
            $CapyVersion = (Get-Item $p).VersionInfo.FileVersion
            if ($CapyVersion) { break }
            $CapyVersion = (Get-Item $p).VersionInfo.ProductVersion
            if ($CapyVersion) { break }
        }
    }
}
if (-not $CapyVersion) { Fail "拿不到 Capy 版本号，请用 -CapyVersion 指定" }
Say "打包 capy-zh for Capy $CapyVersion (r$Revision)"

$zipName = "capy-zh-v$CapyVersion-r$Revision.zip"
$outDir = Join-Path $root "output"
$zipPath = Join-Path $outDir $zipName
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

# 白名单：目录递归收，文件逐个收
$dirs = @("dict", "tools", "docs", "assets")
$files = @("install.ps1", "uninstall.ps1", "verify.ps1", "package-release.ps1",
    "README.md", "README.en.md", "LICENSE", "CHANGELOG.md", "DISCLAIMER.md", "NOTICE.md", ".gitignore")

$stage = Join-Path $outDir "stage"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null

$count = 0
foreach ($d in $dirs) {
    $src = Join-Path $root $d
    if (-not (Test-Path $src)) { Fail "缺少目录 $d" }
    Copy-Item $src (Join-Path $stage $d) -Recurse -Force
    $n = (Get-ChildItem $src -Recurse -File).Count
    $count += $n
    Ok "$d/  $n 个文件"
}
foreach ($f in $files) {
    $src = Join-Path $root $f
    if (-not (Test-Path $src)) { Fail "缺少文件 $f" }
    Copy-Item $src (Join-Path $stage $f) -Force
    $count++
}

# 兜底：stage 里不许出现本机数据
$bad = Get-ChildItem $stage -Recurse -File | Where-Object { $_.FullName -match "\\work\\|\\dev\\|node_modules" }
if ($bad) { Fail ("stage 里混进了不该发布的路径：" + ($bad[0].FullName)) }

Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item $stage -Recurse -Force

$len = (Get-Item $zipPath).Length
$hash = (Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower()
"$hash  $zipName" | Set-Content -Path "$zipPath.sha256" -Encoding ASCII

Ok "$zipName  $len bytes  $count 个源文件"
Say "  SHA256 $hash"
Say "  下一步：gh release create v$CapyVersion-r$Revision `"$zipPath`" `"$zipPath.sha256`" --notes-file output\notes.md"
