# Runs the app and makes it reachable from a phone connected over USB.
# Usage: npm run dev:usb            (default port 5173)
#        npm run dev:usb -- -Port 3000

param(
    [int]$Port = 5173
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
    Write-Error 'adb was not found on PATH. Install Android platform-tools first.'
}

# Make sure exactly one device is connected and authorized
adb start-server | Out-Null
$devices = adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\tdevice$' }
if (-not $devices) {
    Write-Error 'No authorized device found. Connect the phone over USB and allow USB debugging.'
}

# Forward the phone's localhost:<Port> to this computer's localhost:<Port>
adb reverse "tcp:$Port" "tcp:$Port"
Write-Host "Phone port $Port -> computer port $Port. Open http://localhost:$Port on the phone." -ForegroundColor Green

# Run the dev server on the same port (fail instead of silently picking another port)
Set-Location (Join-Path $PSScriptRoot '..')
npm run dev:mobile -- --port $Port --strictPort
