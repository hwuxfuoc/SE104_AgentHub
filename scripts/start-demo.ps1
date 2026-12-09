param([switch]$NoBrowser, [switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $repo

function Run-Checked([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}

try {
    $node = (Get-Command node -ErrorAction Stop).Source
    $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
    $sandbox = Join-Path $repo '.local-preview'
    New-Item -ItemType Directory -Force -Path $sandbox | Out-Null

    # Reuse the portable PostgreSQL installation, including from a sibling checkout.
    $pgRoot = Join-Path $repo 'tmp\pg18'
    if (!(Test-Path -LiteralPath (Join-Path $pgRoot 'package\native\bin\pg_ctl.exe'))) {
        $pgRoot = Join-Path (Split-Path $repo -Parent) 'SE104_AgentHub\tmp\pg18'
    }
    $pgBin = if ($env:AGENTHUB_PG_BIN) { $env:AGENTHUB_PG_BIN } else { Join-Path $pgRoot 'package\native\bin' }
    $pgData = if ($env:AGENTHUB_PG_DATA) { $env:AGENTHUB_PG_DATA } else { Join-Path $pgRoot 'data' }
    $pgCtl = Join-Path $pgBin 'pg_ctl.exe'
    if (!(Test-Path -LiteralPath $pgCtl) -or !(Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
        throw 'PostgreSQL sandbox not found. Set AGENTHUB_PG_BIN and AGENTHUB_PG_DATA to the PostgreSQL 18 bin/data directories (see README).'
    }
    if ((Get-Content -LiteralPath (Join-Path $pgData 'PG_VERSION')).Trim() -ne '18') {
        throw 'The sandbox must use PostgreSQL 18.'
    }

    $configPath = Join-Path $sandbox 'config.json'
    $port = 4000
    $dbPort = 55432
    if (Test-Path -LiteralPath $configPath) {
        $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
        $dbUrl = [Uri]$config.DATABASE_URL
        if ($dbUrl.Host -notin @('127.0.0.1', 'localhost') -or $config.HOST -ne '127.0.0.1') {
            throw 'This launcher only supports a loopback local sandbox.'
        }
        $dbPort = $dbUrl.Port
        $port = [int]$config.PORT
    }
    $baseUrl = "http://127.0.0.1:$port"

    Write-Host 'Starting PostgreSQL 18...'
    & $pgCtl -D $pgData status *> $null
    if ($LASTEXITCODE -ne 0) {
        $pgLog = Join-Path $sandbox 'postgres.log'
        $pgProcess = Start-Process -FilePath $pgCtl -ArgumentList @('-D', "`"$pgData`"", '-l', "`"$pgLog`"", '-o', "`"-p $dbPort -h 127.0.0.1`"", '-w', 'start') -WindowStyle Hidden -PassThru
        # Wait only for pg_ctl, not the PostgreSQL child processes it leaves running.
        if (!$pgProcess.WaitForExit(60000)) { throw "PostgreSQL startup timed out. See $pgLog" }
        if ($pgProcess.ExitCode -ne 0) { throw "PostgreSQL failed to start. See $pgLog" }
    }
    $dbSocket = New-Object System.Net.Sockets.TcpClient
    try {
        $connection = $dbSocket.ConnectAsync('127.0.0.1', $dbPort)
        if (!$connection.Wait(3000) -or !$dbSocket.Connected) { throw "PostgreSQL is not listening on port $dbPort." }
    } finally { $dbSocket.Dispose() }

    $running = $false
    try {
        $health = Invoke-RestMethod "$baseUrl/health" -TimeoutSec 3
        $running = $health.status -eq 'UP' -and $health.service -like 'SE104 Dealer Management System*'
    } catch { }
    if ($running) {
        if ($Rebuild) { throw 'Stop the running application before using -Rebuild.' }
        Write-Host 'Demo is already running; reusing it.'
    } else {
        if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
            throw "Port $port is occupied by another application."
        }
        if (!(Test-Path 'node_modules\prisma\build\index.js')) { Run-Checked $npm @('ci') }
        Run-Checked $npm @('run', 'db:generate')
        $stamp = Join-Path $sandbox 'build.stamp'
        $needsBuild = $Rebuild -or !(Test-Path -LiteralPath $stamp) -or !(Test-Path 'dist\public\admin\index.html') -or !(Test-Path 'dist\public\dealer\index.html') -or !(Test-Path 'dist\server.js')
        if (!$needsBuild) {
            $inputs = @('src', 'prisma', 'scripts', 'package.json', 'package-lock.json', 'tsconfig.build.json', 'tsconfig.json', 'apps\admin-web\src', 'apps\dealer-portal\src')
            $inputs += Get-ChildItem apps\admin-web, apps\dealer-portal -File | Select-Object -ExpandProperty FullName
            $inputs += @('apps\admin-web\public', 'apps\dealer-portal\public') | Where-Object { Test-Path $_ }
            $changed = Get-ChildItem -LiteralPath $inputs -File -Recurse | Where-Object { $_.LastWriteTimeUtc -gt (Get-Item -LiteralPath $stamp).LastWriteTimeUtc } | Select-Object -First 1
            $needsBuild = $null -ne $changed
        }
        if ($needsBuild) {
            Write-Host 'Building API and both web apps (first launch may take a few minutes)...'
            Run-Checked $npm @('run', 'build:all')
            Set-Content -LiteralPath $stamp -Value (Get-Date -Format o)
        }
        if (!(Test-Path -LiteralPath $configPath)) {
            $env:DATABASE_URL = "postgresql://postgres@127.0.0.1:$dbPort/postgres"
            $env:PORT = "$port"
            Run-Checked $npm @('run', 'preview:local', '--', '--init')
        }
        $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
        $env:DATABASE_URL = $config.DATABASE_URL
        Run-Checked $npm @('run', 'db:migrate')
        $appProcess = Start-Process -FilePath $node -ArgumentList 'scripts/local-preview.mjs' -WorkingDirectory $repo -WindowStyle Hidden -RedirectStandardOutput (Join-Path $sandbox 'app.log') -RedirectStandardError (Join-Path $sandbox 'app-error.log') -PassThru
        Set-Content -LiteralPath (Join-Path $sandbox 'launcher.pid') -Value $appProcess.Id
        $ready = $false
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if ($appProcess.HasExited) { throw "Application exited. See $sandbox\app-error.log" }
            try {
                $health = Invoke-RestMethod "$baseUrl/health" -TimeoutSec 2
                if ($health.status -eq 'UP') { $ready = $true; break }
            } catch { }
            Start-Sleep -Seconds 1
        }
        if (!$ready) { throw "Application startup timed out. See $sandbox\app-error.log" }
    }
    Write-Host "Admin:  $baseUrl/admin/"
    Write-Host "Dealer: $baseUrl/dealer/"
    if (!$NoBrowser) { Start-Process "$baseUrl/admin/" }
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
