# ==============================================================================
# BootFrame Studio — Windows 10/11 Setup Script (scripts/install_windows.ps1)
# ==============================================================================
# Ensures Python 3.10+ is installed (via winget if missing), then launches
# scripts/install.py to configure Flask, Pillow, and FFmpeg.
# ==============================================================================

$ErrorActionPreference = "Stop"
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
} catch {}

$RepoOwner    = "MGXARNAB"
$RepoName     = "Boot-Animation-Builder"
$Branch       = "main"
$InstallerUrl = "https://raw.githubusercontent.com/$RepoOwner/$RepoName/$Branch/scripts/install.py"

Write-Host ""
Write-Host "  BootFrame Studio - Windows 10/11 Setup" -ForegroundColor Cyan
Write-Host "  ----------------------------------------------------------" -ForegroundColor DarkGray

function Get-PythonCmd {
    foreach ($cand in @("python", "python3", "py")) {
        $cmd = Get-Command $cand -ErrorAction SilentlyContinue
        if (-not $cmd) { continue }
        try {
            if ($cand -eq "py") {
                & py -3 -c "import sys; assert sys.version_info >= (3, 10)" 2>$null
                if ($LASTEXITCODE -eq 0) {
                    return @{ Exe = "py"; Args = @("-3") }
                }
            } else {
                & $cand -c "import sys; assert sys.version_info >= (3, 10)" 2>$null
                if ($LASTEXITCODE -eq 0) {
                    return @{ Exe = $cand; Args = @() }
                }
            }
        } catch {}
    }
    return $null
}

$Py = Get-PythonCmd
if (-not $Py) {
    Write-Host "  [MISS] Python 3.10+ not found. Attempting install via winget..." -ForegroundColor Yellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements
        $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                    [System.Environment]::GetEnvironmentVariable("Path", "User")
        $Py = Get-PythonCmd
    }
}

if (-not $Py) {
    Write-Host "  [ERROR] Python 3.10+ is required. Install from https://www.python.org/downloads/ (check 'Add Python to PATH')." -ForegroundColor Red
    return
}

$DisplayCmd = (@($Py.Exe) + @($Py.Args)) -join " "
Write-Host "  [ OK ] Using Python: $DisplayCmd" -ForegroundColor Green

$LocalScript = if ($PSScriptRoot) { Join-Path $PSScriptRoot "install.py" } else { "" }
if ($LocalScript -and (Test-Path $LocalScript)) {
    Write-Host "  > Launching local scripts/install.py..." -ForegroundColor Cyan
    $RunArgs = @($Py.Args) + @($LocalScript) + @($args)
    & $Py.Exe @RunArgs
    return
}

$TmpFile = Join-Path $env:TEMP ("bootframe-install-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8) + ".py")
try {
    Write-Host "  > Fetching scripts/install.py from $RepoOwner/$RepoName..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $InstallerUrl -OutFile $TmpFile -UseBasicParsing
    Write-Host "  > Launching install.py..." -ForegroundColor Cyan
    $RunArgs = @($Py.Args) + @($TmpFile) + @($args)
    & $Py.Exe @RunArgs
} finally {
    if (Test-Path $TmpFile) { Remove-Item $TmpFile -Force -ErrorAction SilentlyContinue }
}
