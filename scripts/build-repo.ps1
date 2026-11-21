param(
    [string]$OutDir = "Extensions",
    [string]$RepoName = "Susuy0725 WMCX Extensions",
    [string]$RepoIdentifier = "com.susuy0725.wmcx-exd-sus",
    [string]$RepoDescription = "Web mai Chart X 擴充程式儲存庫（WERP Schema v1）"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
}

$extensionDirs = @()
if (Test-Path "manifest.json") {
    $extensionDirs += (Get-Item ".")
}
if (Test-Path "packages") {
    $subDirs = Get-ChildItem -Path "packages" -Directory | Where-Object { Test-Path (Join-Path $_.FullName "manifest.json") }
    $extensionDirs += $subDirs
}

if ($extensionDirs.Count -eq 0) {
    throw "No extensions with manifest.json found."
}

$extEntries = @()
foreach ($dir in $extensionDirs) {
    $manifestPath = Join-Path $dir.FullName "manifest.json"
    $manifest = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
    $entryRel = if ($manifest.entry) { [string]$manifest.entry } else { "index.js" }
    $entryPath = Join-Path $dir.FullName $entryRel
    if (-not (Test-Path $entryPath)) {
        throw "Missing entry '$entryRel' in $($dir.FullName)"
    }

    $pkgName = "$($manifest.id)-$($manifest.version).zip"
    $destPath = Join-Path $OutDir $pkgName
    Compress-Archive -Path $manifestPath, $entryPath -DestinationPath $destPath -Force

    $hash = (Get-FileHash -Path $destPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $relFile = ($OutDir.TrimEnd('\', '/') + "/" + $pkgName) -replace '\\', '/'

    $extEntries += [ordered]@{
        id          = $manifest.id
        name        = $manifest.name
        version     = $manifest.version
        description = $manifest.description
        file        = $relFile
        sha256      = $hash
    }

    Write-Host "Packed: $relFile (SHA-256: $hash)"
}

$indexObj = [ordered]@{
    schemaVersion = 1
    name          = $RepoName
    identifier    = $RepoIdentifier
    description   = $RepoDescription
    extensions    = $extEntries
}

$json = $indexObj | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path (Get-Location) "index.json"), $json + "`n", [System.Text.UTF8Encoding]::new($false))

Write-Host "Built WERP repository index.json with $($extEntries.Count) extension(s)."
