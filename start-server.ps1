# Starts the local GW2 Insight server with no console window.
# One click: double-click "Start GW2 Insight.vbs" in this folder.
# Stop: powershell -NoProfile -ExecutionPolicy Bypass -File .\start-server.ps1 -Stop

param(
  [switch]$Daemon,
  [switch]$Stop
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSCommandPath
$Port = 3042
$Data = Join-Path $Root "data"
$PidFile = Join-Path $Data "dev-server.pid"
$OutLog = Join-Path $Data "dev-server.out.log"
$ErrLog = Join-Path $Data "dev-server.err.log"
$Status = Join-Path $Data "dev-server.status"

function Test-Listening {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(400)) { return $false }
    $client.EndConnect($wait)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Write-Status([string]$Message) {
  New-Item -ItemType Directory -Force -Path $Data | Out-Null
  Set-Content -Path $Status -Value $Message -Encoding ascii
}

function Stop-Server {
  if (Test-Path $PidFile) {
    $id = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($id -match "^\d+$") {
      & taskkill.exe /PID $id /T /F *> $null
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
  }
  Write-Status "stopped $(Get-Date -Format o)"
}

if ($Stop) {
  Stop-Server
  exit 0
}

if (-not $Daemon) {
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
    "-File", $PSCommandPath, "-Daemon"
  ) -WindowStyle Hidden
  exit 0
}

if (Test-Listening) {
  Write-Status "already running on port $Port $(Get-Date -Format o)"
  exit 0
}

$node = $null
$command = Get-Command node.exe -ErrorAction SilentlyContinue
if ($command) { $node = $command.Source }
if (-not $node) {
  foreach ($candidate in @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe",
    "$env:LOCALAPPDATA\Programs\nodejs\node.exe"
  )) {
    if (Test-Path $candidate) { $node = $candidate; break }
  }
}
$next = Join-Path $Root "node_modules\next\dist\bin\next"
if (-not $node -or -not (Test-Path $next)) {
  Write-Status "could not start: node or next is missing"
  exit 1
}

New-Item -ItemType Directory -Force -Path $Data | Out-Null
# Always use the app data DB. Ignore a leftover GW2_SQLITE_PATH from smoke tests /
# agent shells so Hit List / snapshots never point at an empty temp file.
$env:GW2_SQLITE_PATH = $null
Remove-Item Env:GW2_SQLITE_PATH -ErrorAction SilentlyContinue
$proc = Start-Process -FilePath $node -ArgumentList @($next, "dev", "-H", "0.0.0.0", "-p", "$Port") -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog -PassThru
Set-Content -Path $PidFile -Value $proc.Id -Encoding ascii
Write-Status "started pid $($proc.Id) on port $Port $(Get-Date -Format o) db=$Root\data\gw2.sqlite"
exit 0
