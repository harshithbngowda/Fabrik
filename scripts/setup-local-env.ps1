# ---------------------------------------------------------------------------
# setup-local-env.ps1
#
# Since Docker cannot run on this environment due to lack of virtualization
# support, this script downloads and sets up Postgres, MinIO, and Nginx
# natively on the Windows host inside d:\Fabrik\local_bin.
# ---------------------------------------------------------------------------

$ProgressPreference = 'SilentlyContinue'

$localBin = "d:\Fabrik\local_bin"
$localData = "d:\Fabrik\local_data"

if (!(Test-Path $localBin)) { New-Item -Path $localBin -ItemType Directory | Out-Null }
if (!(Test-Path $localData)) { New-Item -Path $localData -ItemType Directory | Out-Null }

Write-Host "=== Setting up local environment ==="

# ── 1. MinIO ──────────────────────────────────────────────────────────────
$minioExe = "$localBin\minio.exe"
if (!(Test-Path $minioExe)) {
    Write-Host "Downloading MinIO..."
    $minioUrl = "https://dl.min.io/server/minio/release/windows-amd64/minio.exe"
    Invoke-WebRequest -Uri $minioUrl -OutFile $minioExe -TimeoutSec 120
    Write-Host "MinIO downloaded to $minioExe"
} else {
    Write-Host "MinIO already downloaded."
}

# ── 2. Postgres 16 ────────────────────────────────────────────────────────
$pgDir = "$localBin\pgsql"
if (!(Test-Path $pgDir)) {
    Write-Host "Downloading Postgres 16 ZIP..."
    $pgZip = "$localBin\postgresql.zip"
    $pgUrl = "https://sbp.enterprisedb.com/getfile.jsp?fileid=1260308"
    
    try {
        Write-Host "Downloading from EDB: $pgUrl"
        Invoke-WebRequest -Uri $pgUrl -OutFile $pgZip -TimeoutSec 300
        Write-Host "Extracting Postgres..."
        Expand-Archive -Path $pgZip -DestinationPath $localBin -Force
        Remove-Item $pgZip -Force
        Write-Host "Postgres extracted to $pgDir"
    } catch {
        Write-Error "Failed to download or extract Postgres: $_"
        exit 1
    }
} else {
    Write-Host "Postgres already extracted."
}

# ── 3. Nginx ──────────────────────────────────────────────────────────────
$nginxDir = "$localBin\nginx-1.26.1"
if (!(Test-Path $nginxDir)) {
    Write-Host "Downloading Nginx..."
    $nginxZip = "$localBin\nginx.zip"
    $nginxUrl = "https://nginx.org/download/nginx-1.26.1.zip"
    Invoke-WebRequest -Uri $nginxUrl -OutFile $nginxZip -TimeoutSec 120
    
    Write-Host "Extracting Nginx..."
    Expand-Archive -Path $nginxZip -DestinationPath $localBin -Force
    Remove-Item $nginxZip -Force
    Write-Host "Nginx extracted to $nginxDir"
} else {
    Write-Host "Nginx already extracted."
}

# ── 4. Initialize Postgres DB ─────────────────────────────────────────────
$pgDataDir = "$localData\postgres_data"
if (!(Test-Path "$pgDataDir\PG_VERSION")) {
    Write-Host "Initializing local Postgres database..."
    # Initialize database with trust auth for localhost
    & "$pgDir\bin\initdb.exe" -D $pgDataDir -U fabrik -A trust
    Write-Host "Postgres database initialized at $pgDataDir"
} else {
    Write-Host "Postgres database already initialized."
}

Write-Host "=== Local Setup Complete ==="
Write-Host "Start scripts can be generated to run services locally on host."
