<#
.SYNOPSIS
    Starts the Siftline backend and frontend. Press Ctrl+C to stop both.
.PARAMETER Demo
    Use a separate database filled with invented sample items. Your own library is not touched.
.PARAMETER Dev
    Run both servers in development mode, with automatic reload.
.PARAMETER NoBrowser
    Do not open the browser.
#>
param([switch]$Demo, [switch]$Dev, [switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
$Python = Join-Path $Backend '.venv\Scripts\python.exe'
$Standalone = Join-Path $Frontend '.next\standalone'

if (-not (Test-Path $Python) -or -not (Test-Path (Join-Path $Frontend 'node_modules'))) {
    throw 'Siftline is not set up yet. Run scripts\setup.ps1 first.'
}
foreach ($Port in 8000, 3000) {
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $Port is already in use. Close the program using it (perhaps another copy of Siftline) and try again."
    }
}

if (-not $Dev) {
    # Rebuild only when a source file is newer than the last build.
    $BuildId = Join-Path $Frontend '.next\BUILD_ID'
    # (Files and folders are listed separately: "-Recurse" on a file path would search every folder for that name.)
    $Files = @('package.json', 'next.config.ts' | ForEach-Object { Get-Item (Join-Path $Frontend $_) })
    $Files += 'app', 'components', 'hooks', 'lib', 'types' | ForEach-Object { Get-ChildItem (Join-Path $Frontend $_) -Recurse -File }
    $Newest = ($Files | Measure-Object LastWriteTime -Maximum).Maximum
    if (-not (Test-Path $BuildId) -or -not (Test-Path "$Standalone\server.js") -or $Newest -gt (Get-Item $BuildId).LastWriteTime) {
        Write-Host 'Building the frontend...'
        Push-Location $Frontend
        try { & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'The frontend build failed.' } } finally { Pop-Location }
    }
    # The standalone server expects its static files beside it.
    Copy-Item (Join-Path $Frontend '.next\static') (Join-Path $Standalone '.next') -Recurse -Force
}

$env:SIFTLINE_DEMO = if ($Demo) { 'true' } else { 'false' }
$env:HOSTNAME = '127.0.0.1'
$env:PORT = '3000'
$env:NEXT_TELEMETRY_DISABLED = '1'

$BackendArgs = @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log')
if ($Dev) { $BackendArgs += @('--reload', '--reload-dir', 'app') }

$Processes = @()
try {
    $Processes += Start-Process $Python $BackendArgs -WorkingDirectory $Backend -NoNewWindow -PassThru
    if ($Dev) { $Processes += Start-Process 'npm.cmd' 'run dev' -WorkingDirectory $Frontend -NoNewWindow -PassThru }
    else { $Processes += Start-Process 'node' 'server.js' -WorkingDirectory $Standalone -NoNewWindow -PassThru }

    $Ready = $false
    foreach ($Attempt in 1..90) {
        if ($Processes | Where-Object HasExited) { throw 'A server stopped while starting. The messages above say why.' }
        try {
            Invoke-WebRequest 'http://127.0.0.1:8000/api/system/health' -UseBasicParsing -TimeoutSec 2 | Out-Null
            Invoke-WebRequest 'http://127.0.0.1:3000/' -UseBasicParsing -TimeoutSec 20 | Out-Null
            $Ready = $true
            break
        } catch { Start-Sleep -Milliseconds 700 }
    }
    if (-not $Ready) { throw 'Siftline did not start in time.' }

    Write-Host "`nSiftline is running at http://localhost:3000$(if ($Demo) { ' with demo data' })" -ForegroundColor Green
    Write-Host 'Press Ctrl+C to stop.'
    if (-not $NoBrowser) { Start-Process 'http://localhost:3000' }
    while (-not ($Processes | Where-Object HasExited)) { Start-Sleep -Seconds 1 }
    Write-Host 'One of the servers stopped, so the other is being closed too.' -ForegroundColor Yellow
} finally {
    foreach ($Process in $Processes) {
        # /T also closes child processes, such as the workers a dev server starts.
        if (-not $Process.HasExited) { & taskkill.exe /PID $Process.Id /T /F 2>&1 | Out-Null }
    }
}
