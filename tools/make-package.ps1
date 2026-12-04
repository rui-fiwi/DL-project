$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root 'release'
$staging = Join-Path $release 'aeris-rescue-ar'
$zipPath = Join-Path $release 'AERIS-Rescue-AR.zip'

if (Test-Path -LiteralPath $release) {
    Remove-Item -LiteralPath $release -Recurse -Force
}

New-Item -ItemType Directory -Path $staging -Force | Out-Null

$files = @(
    'index.html',
    'package.json',
    'package-lock.json',
    'README.md',
    'SECURITY_AND_LATENCY.md',
    'PHONE_AND_DRONE_SETUP.md',
    'CREATE_PDFS.bat',
    'INSTALL_AERIS.bat',
    'INSTALL_LIVE_STACK.bat',
    'RUN_AERIS.bat',
    'RUN_LIVE_STACK.bat',
    'STOP_AERIS.bat',
    'CREATE_AERIS_PACKAGE.bat'
)

foreach ($file in $files) {
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $staging -Force
}

foreach ($directory in @('src', 'server', 'python', 'drone', 'public', 'dist', 'tools', 'docs')) {
    Copy-Item -LiteralPath (Join-Path $root $directory) -Destination $staging -Recurse -Force
}

Get-ChildItem -LiteralPath $staging -Directory -Filter '__pycache__' -Recurse -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force

@'
AERIS Rescue AR package

1. Double-click INSTALL_AERIS.bat once for the Node client and telemetry server.
2. Double-click INSTALL_LIVE_STACK.bat once for server-side YOLO inference.
3. Double-click RUN_LIVE_STACK.bat to launch the live app and YOLO service.
4. Use RUN_AERIS.bat when only the Node telemetry server is needed.
5. The browser opens at http://localhost:8080.
6. Close the server windows to stop the app.
7. On the phone, use the HTTPS URL and install AERIS from the browser menu or install prompt.

Node.js LTS is required. The Python YOLO inference service is required for live person detection and is documented in README.md.
'@ | Set-Content -LiteralPath (Join-Path $staging 'START_HERE.txt') -Encoding UTF8

Compress-Archive -Path $staging -DestinationPath $zipPath -Force
$sizeMb = [Math]::Round((Get-Item -LiteralPath $zipPath).Length / 1MB, 2)
Write-Host "Created $zipPath ($sizeMb MB)"
