# Builds full installer ZIP + lightweight auto-update ZIP and publishes a GitHub Release.
# Usage:
#   1. Bump "version" in version.json (and CSXS/manifest.xml)
#   2. Run: .\release.ps1
#   3. Installed plugins will detect the new release and auto-update in 1 click!

param(
    [string]$Notes = ""
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$meta = Get-Content (Join-Path $root "version.json") -Raw | ConvertFrom-Json
$ver = $meta.version
$repo = $meta.repo
$tag = "v$ver"

$distDir = Join-Path $root "dist"
if (Test-Path $distDir) { Remove-Item -Recurse -Force $distDir }
New-Item -ItemType Directory -Force -Path $distDir | Out-Null

# 1. Stage Full Installer ZIP
$fullStage = Join-Path $distDir "Keybind-Mouse-Studio-$tag"
$fullPlugin = Join-Path $fullStage "plugin"
New-Item -ItemType Directory -Force -Path $fullPlugin | Out-Null

foreach ($d in @("CSXS", "client", "host", "assets")) {
    Copy-Item -Recurse -Force (Join-Path $root $d) (Join-Path $fullPlugin $d)
}
Copy-Item -Force (Join-Path $root "version.json") (Join-Path $fullPlugin "version.json")
if (Test-Path (Join-Path $root ".debug")) {
    Copy-Item -Force (Join-Path $root ".debug") (Join-Path $fullPlugin ".debug")
}
Copy-Item -Force (Join-Path $root "install.bat") (Join-Path $fullStage "install.bat")
Copy-Item -Force (Join-Path $root "uninstall.bat") (Join-Path $fullStage "uninstall.bat")
Copy-Item -Force (Join-Path $root "README.md") (Join-Path $fullStage "README.md")

$fullZip = Join-Path $distDir "Keybind-Mouse-Studio-$tag.zip"
Write-Host "Creating full installer archive: $fullZip ..."
Compress-Archive -Path $fullStage -DestinationPath $fullZip -CompressionLevel Optimal -Force

# 2. Stage Lightweight Auto-Update ZIP (excludes unchanged 100MB+ PSDs for instant in-app updates)
$updStage = Join-Path $distDir "update-$tag"
New-Item -ItemType Directory -Force -Path $updStage | Out-Null
foreach ($d in @("CSXS", "client", "host")) {
    Copy-Item -Recurse -Force (Join-Path $root $d) (Join-Path $updStage $d)
}
$updAssets = Join-Path $updStage "assets"
New-Item -ItemType Directory -Force -Path $updAssets | Out-Null
Get-ChildItem (Join-Path $root "assets") | Where-Object { $_.Extension -ne ".psd" } | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $updAssets $_.Name)
}
Copy-Item -Force (Join-Path $root "version.json") (Join-Path $updStage "version.json")

$updZip = Join-Path $distDir "Keybind-Mouse-Studio-update-$tag.zip"
Write-Host "Creating auto-update archive: $updZip ..."
Compress-Archive -Path "$updStage\*" -DestinationPath $updZip -CompressionLevel Optimal -Force

# Clean staging dirs
Remove-Item -Recurse -Force $fullStage, $updStage

Write-Host "Built:"
Get-ChildItem $distDir -Filter "*.zip" | Select-Object Name, @{N="MB";E={[math]::Round($_.Length/1MB, 2)}}

# 3. Publish GitHub Release using Git Credential Manager token
$creds = "protocol=https`nhost=github.com`n" | git credential fill
$tok = ($creds | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $tok) { throw "No GitHub token found in Git Credential Manager." }

$headers = @{
    Authorization = "Bearer $tok"
    "User-Agent"  = "KeybindMouseStudio-Release"
    Accept        = "application/vnd.github+json"
}

if (-not $Notes) {
    $Notes = "Release $tag of Keybind & Mouse Studio for Adobe After Effects.`n`n### Installation`n1. Download **Keybind-Mouse-Studio-$tag.zip** below.`n2. Extract the ZIP folder.`n3. Double-click **install.bat** and restart After Effects.`n4. Open **Window > Extensions > Keybind & Mouse Studio**.`n`n*(Already installed? Open the panel in After Effects and click **Update** to auto-update in 1 click!)*"
}

$body = @{
    tag_name = $tag
    name     = "Keybind & Mouse Studio $tag"
    body     = $Notes
    draft    = $false
    prerelease = $false
} | ConvertTo-Json

Write-Host "Creating GitHub Release $tag on $repo ..."
try {
    $rel = Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$repo/releases" -Headers $headers -Body $body -ContentType "application/json"
} catch {
    # If release already exists for this tag, fetch it
    $rel = Invoke-RestMethod -Method Get -Uri "https://api.github.com/repos/$repo/releases/tags/$tag" -Headers $headers
}

$uploadBase = ($rel.upload_url -replace '\{\?name,label\}$', '')
foreach ($zipPath in @($fullZip, $updZip)) {
    $name = [System.IO.Path]::GetFileName($zipPath)
    # Delete existing asset with same name if re-uploading
    foreach ($a in $rel.assets) {
        if ($a.name -eq $name) {
            Invoke-RestMethod -Method Delete -Uri $a.url -Headers $headers | Out-Null
        }
    }
    Write-Host "Uploading $name ..."
    $uploadHeaders = @{
        Authorization = "Bearer $tok"
        "User-Agent"  = "KeybindMouseStudio-Release"
        "Content-Type" = "application/zip"
    }
    Invoke-RestMethod -Method Post -Uri "${uploadBase}?name=$([uri]::EscapeDataString($name))" -Headers $uploadHeaders -InFile $zipPath | Out-Null
}

Write-Host "[OK] Published release: $($rel.html_url)"
