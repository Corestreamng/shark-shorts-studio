param(
  [Parameter(Mandatory=$true)][string]$BundleDir,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [string]$Version = "0.1.1",
  [string]$Arch = "x64"
)
$ErrorActionPreference = "Stop"

$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$SourceDir = (Resolve-Path $BundleDir).Path
if (-not (Test-Path (Join-Path $SourceDir "engine\runtime\node\node.exe"))) {
  throw "Bundled engine runtime is missing in $SourceDir"
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutAbs = (Resolve-Path $OutDir).Path
$MsiOut = Join-Path $OutAbs "shark-shorts-studio-windows-$Arch.msi"
$IconFile = Join-Path $Root "app\windows\runner\resources\app_icon.ico"
$WxsFile = Join-Path $PSScriptRoot "package-windows.wxs"

# WiX Version must be numeric major.minor.build
$CleanVer = ($Version -replace '[^0-9.].*$', '')
if (-not $CleanVer) { $CleanVer = "0.1.1" }

wix build $WxsFile `
  -arch $Arch `
  -d "SourceDir=$SourceDir" `
  -d "IconFile=$IconFile" `
  -d "Version=$CleanVer" `
  -o $MsiOut

if ($LASTEXITCODE -ne 0) { throw "wix build failed with exit $LASTEXITCODE" }
Write-Host "✓ $MsiOut"
