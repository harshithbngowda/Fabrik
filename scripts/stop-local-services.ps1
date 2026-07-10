# ---------------------------------------------------------------------------
# stop-local-services.ps1
#
# Stops Postgres, MinIO, and Nginx natively on the Windows host.
# ---------------------------------------------------------------------------

$localBin = "d:\Fabrik\local_bin"
$localData = "d:\Fabrik\local_data"

Write-Host "=== Stopping local services ==="

# ── 1. Stop Nginx ─────────────────────────────────────────────────────────
$nginxProcess = Get-Process -Name nginx -ErrorAction SilentlyContinue
if ($nginxProcess) {
    Write-Host "Stopping Nginx..."
    $nginxExe = "$localBin\nginx-1.26.1\nginx.exe"
    $nginxPrefix = "$localBin\nginx-1.26.1"
    
    # Run nginx -s stop
    & $nginxExe -p $nginxPrefix -s stop
    Start-Sleep -Seconds 1
} else {
    Write-Host "Nginx is not running."
}

# ── 2. Stop MinIO ─────────────────────────────────────────────────────────
$minioProcess = Get-Process -Name minio -ErrorAction SilentlyContinue
if ($minioProcess) {
    Write-Host "Stopping MinIO..."
    Stop-Process -Name minio -Force
    Start-Sleep -Seconds 1
} else {
    Write-Host "MinIO is not running."
}

# ── 3. Stop Postgres ──────────────────────────────────────────────────────
$pgProcess = Get-Process -Name postgres -ErrorAction SilentlyContinue
if ($pgProcess) {
    Write-Host "Stopping Postgres..."
    $pgData = "$localData\postgres_data"
    
    # Run pg_ctl stop
    & "$localBin\pgsql\bin\pg_ctl.exe" -D $pgData stop
    Start-Sleep -Seconds 2
} else {
    Write-Host "Postgres is not running."
}

Write-Host "=== All services stopped ==="
