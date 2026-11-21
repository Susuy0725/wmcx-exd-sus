param(
    [string]$ExtensionDir = ".",
    [string]$OutDir = "dist"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$manifestPath = Join-Path $ExtensionDir "manifest.json"
$manifest = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
$entryRel = if ($manifest.entry) { [string]$manifest.entry } else { "index.js" }
$entryPath = Join-Path $ExtensionDir $entryRel
$pkgName = "$($manifest.id)-$($manifest.version).zip"

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
}

$destPath = Join-Path $OutDir $pkgName
Compress-Archive -Path $manifestPath, $entryPath -DestinationPath $destPath -Force

$hash = (Get-FileHash -Path $destPath -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Packed: $destPath"
Write-Host "SHA256: $hash"
