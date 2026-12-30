<#
.SYNOPSIS
    Prepares Siftline on Windows: Python packages, Node packages and the production build.
.PARAMETER PullModels
    Also download the two default Ollama models (about 4 GB in total).
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#>
param([switch]$PullModels)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Venv = Join-Path $Root 'backend\.venv'
$Python = Join-Path $Venv 'Scripts\python.exe'

function Write-Step([string]$Text) { Write-Host "`n> $Text" -ForegroundColor Magenta }
function Assert-Success([string]$What) { if ($LASTEXITCODE -ne 0) { throw "$What failed. The messages above say why." } }

Write-Step 'Checking Python and Node.js'
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Python was not found. Install 3.11 or newer from https://www.python.org/downloads/ and tick "Add python.exe to PATH".' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js was not found. Install version 22 LTS or newer from https://nodejs.org/' }
$PythonVersion = [version](& python -c "import sys; print('%d.%d' % sys.version_info[:2])")
$NodeVersion = [version]((& node --version).TrimStart('v'))
if ($PythonVersion -lt [version]'3.11') { throw "Siftline needs Python 3.11 or newer. Found $PythonVersion." }
if ($NodeVersion -lt [version]'20.9') { throw "Siftline needs Node.js 20.9 or newer. Found $NodeVersion." }
Write-Host "Python $PythonVersion, Node.js $NodeVersion"

Write-Step 'Installing backend packages'
if (-not (Test-Path $Python)) { & python -m venv $Venv; Assert-Success 'Creating the Python environment' }
& $Python -m pip install --quiet --disable-pip-version-check -r (Join-Path $Root 'backend\requirements-dev.txt')
Assert-Success 'Installing Python packages'

Write-Step 'Installing frontend packages'
Push-Location (Join-Path $Root 'frontend')
try {
    & npm.cmd ci --no-audit --no-fund
    Assert-Success 'Installing Node packages'
    Write-Step 'Building the frontend'
    & npm.cmd run build
    Assert-Success 'Building the frontend'
} finally { Pop-Location }

Write-Step 'Checking Ollama (optional, used for AI features)'
$Ollama = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $Ollama) {
    $Default = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    if (Test-Path $Default) { $Ollama = $Default }
}
if (-not $Ollama) {
    Write-Host 'Ollama is not installed. Siftline works without it, but without summaries or written answers.' -ForegroundColor Yellow
    Write-Host 'Install it from https://ollama.com/download, then run this script again with -PullModels.'
} elseif ($PullModels) {
    foreach ($Model in 'qwen3:4b', 'qwen3:1.7b') { & $Ollama pull $Model; Assert-Success "Downloading $Model" }
} else {
    Write-Host 'Ollama is installed. If you have not downloaded the models yet, run:'
    Write-Host '  ollama pull qwen3:4b'
    Write-Host '  ollama pull qwen3:1.7b'
}

Write-Host "`nSetup finished. Start Siftline with:" -ForegroundColor Green
Write-Host '  powershell -ExecutionPolicy Bypass -File scripts\start.ps1'
