param([switch]$Stop, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
try {
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    if (!$docker) { throw 'Install Docker Desktop, enable Linux containers, then open this file again. No Node.js/PostgreSQL installation is needed.' }
    & $docker.Source info *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Open Docker Desktop and wait until its engine is running, then retry.' }
    & $docker.Source compose version
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose v2 is required. Update Docker Desktop.' }

    $envFile = '.local-preview/docker.env'
    if (!(Test-Path -LiteralPath $envFile)) {
        if ($Stop) { Write-Host 'No Docker demo configuration found.'; exit 0 }
        New-Item -ItemType Directory -Force -Path '.local-preview' | Out-Null
        function New-Secret {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
        }
        @("DEMO_DB_PASSWORD=$(New-Secret)", "DEMO_JWT_SECRET=$(New-Secret)", 'DEMO_PORT=8080') | Set-Content -LiteralPath $envFile -Encoding Ascii
    }
    $compose = @('compose', '--project-name', 'se104-local-demo', '--env-file', $envFile, '-f', 'compose.demo.yml')
    function Invoke-Compose([string[]]$Arguments) {
        & $docker.Source @compose @Arguments
        if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed: $($Arguments -join ' '). See output above." }
    }
    if ($Stop) {
        Invoke-Compose @('down')
        Write-Host 'Demo stopped. Database volume retained.'
        exit 0
    }
    Invoke-Compose @('config', '--quiet')
    Write-Host 'Building demo. First launch needs internet and may take several minutes...'
    Invoke-Compose @('build', 'app', 'init')
    Invoke-Compose @('up', '-d', '--wait', '--wait-timeout', '120', 'postgres')
    # Stop the old application before schema migrations. Do not delete volumes.
    Invoke-Compose @('stop', 'app')
    Invoke-Compose @('run', '--rm', '--no-deps', 'init')
    Invoke-Compose @('up', '-d', '--no-deps', '--wait', '--wait-timeout', '120', 'app')
    $portLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DEMO_PORT=' } | Select-Object -First 1
    $port = if ($portLine) { [int]($portLine -split '=', 2)[1] } else { 8080 }
    Write-Host "Admin:  http://localhost:$port/admin/"
    Write-Host "Dealer: http://localhost:$port/dealer/"
    if (!$NoBrowser) { Start-Process "http://localhost:$port/admin/" }
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
