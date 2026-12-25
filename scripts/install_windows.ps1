# ==============================================================================
# BootFrame Studio — Windows 10/11 Setup Script (scripts/install_windows.ps1)
# ==============================================================================
# Ensures Python 3.10+ is installed (via winget if missing), then launches
# scripts/install.py to configure Flask, Pillow, and FFmpeg.
# ==============================================================================

$ErrorActionPreference = "Stop"

$RepoOwner = "MGXARNAB"
$RepoName  = "Boot-Animation-Builder"
$Branch    = "main"
$InstallerUrl = "https://raw.githubusercontent.com/$RepoOwner/$RepoName/$Branch/scripts/install.py"

Write-Host ""
Write-Host "  BootFrame Studio - Windows 10/11 Setup" -ForegroundColor Cyan
Write-Host "  ----------------------------------------------------------" -ForegroundColor DarkGray

function Get-PythonCmd {
    foreach ($cand in @("python", "python3", "py")) {
        $cmd = Get-Command $cand -ErrorAction SilentlyContinue
        if ($cmd) {
            try {
                if ($cand -eq "py") {
                    & py -3 -c "import sys; assert sys.version_info >= (3, 10)" 2>$null
                    if ($LASTEXITCODE -eq 0) { return @("py", "-3") }
                } else {
                    & $cand -c "import sys; assert sys.version_info >= (3, 10)" 2>$null
                    if ($LASTEXITCODE -eq 0) { return @($cand) }
                }
            } catch {}
        }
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
    exit 1
}

Write-Host "  [ OK ] Using Python: $($Py -join ' ')" -ForegroundColor Green

$LocalScript = if ($PSScriptRoot) { Join-Path $PSScriptRoot "install.py" } else { "" }
if ($LocalScript -and (Test-Path $LocalScript)) {
    Write-Host "  > Launching local scripts/install.py..." -ForegroundColor Cyan
    if ($Py.Length -gt 1) {
        & $Py[0] $Py[1] $LocalScript @args
    } else {
        & $Py[0] $LocalScript @args
    }
    exit $LASTEXITCODE
}

$TmpFile = Join-Path $env:TEMP ("bootframe-install-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8) + ".py")
try {
    Write-Host "  > Fetching scripts/install.py from $RepoOwner/$RepoName..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $InstallerUrl -OutFile $TmpFile -UseBasicParsing
    Write-Host "  > Launching install.py..." -ForegroundColor Cyan
    if ($Py.Length -gt 1) {
        & $Py[0] $Py[1] $TmpFile @args
    } else {
        & $Py[0] $TmpFile @args
    }
    exit $LASTEXITCODE
} finally {
    if (Test-Path $TmpFile) { Remove-Item $TmpFile -Force -ErrorAction SilentlyContinue }
}
