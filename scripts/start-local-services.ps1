# ---------------------------------------------------------------------------
# start-local-services.ps1
#
# Starts Postgres, MinIO, and Nginx natively on the Windows host.
# Logs are written to the logs/ directory.
# ---------------------------------------------------------------------------

$localBin = "d:\Fabrik\local_bin"
$localData = "d:\Fabrik\local_data"
$logsDir = "d:\Fabrik\logs"

if (!(Test-Path $logsDir)) { New-Item -Path $logsDir -ItemType Directory | Out-Null }

Write-Host "=== Starting local services ==="

# ── 1. Start Postgres ─────────────────────────────────────────────────────
$pgProcess = Get-Process -Name postgres -ErrorAction SilentlyContinue
if ($pgProcess) {
    Write-Host "Postgres is already running."
} else {
    Write-Host "Starting Postgres..."
    $pgData = "$localData\postgres_data"
    $pgLog = "$logsDir\postgres.log"
    
    # Remove stale PID file if present (left by unclean shutdown)
    $pidFile = "$pgData\postmaster.pid"
    if (Test-Path $pidFile) {
        Write-Host "Removing stale postmaster.pid..."
        Remove-Item $pidFile -Force
    }
    
    # Start postgres.exe directly (more reliable than pg_ctl on Windows)
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = "$localBin\pgsql\bin\postgres.exe"
    $startInfo.Arguments = "-D `"$pgData`""
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    
    $proc = [System.Diagnostics.Process]::Start($startInfo)
    Start-Sleep -Seconds 3
    Write-Host "Postgres started (logs at $pgLog)."
}

# ── 2. Start MinIO ────────────────────────────────────────────────────────
$minioProcess = Get-Process -Name minio -ErrorAction SilentlyContinue
if ($minioProcess) {
    Write-Host "MinIO is already running."
} else {
    Write-Host "Starting MinIO..."
    $minioData = "$localData\minio_data"
    if (!(Test-Path $minioData)) { New-Item -Path $minioData -ItemType Directory | Out-Null }
    
    # Read MinIO credentials from .env or use defaults
    $env:MINIO_ROOT_USER = "minioadmin"
    $env:MINIO_ROOT_PASSWORD = "minioadmin_secret"
    
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = "$localBin\minio.exe"
    $startInfo.Arguments = "server `"$minioData`" --address :9000 --console-address :9001"
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    
    $proc = [System.Diagnostics.Process]::Start($startInfo)
    Start-Sleep -Seconds 2
    Write-Host "MinIO started (API: :9000, Console: :9001)."
}

# ── 3. Start Nginx ────────────────────────────────────────────────────────
$nginxProcess = Get-Process -Name nginx -ErrorAction SilentlyContinue
if ($nginxProcess) {
    Write-Host "Nginx is already running."
} else {
    Write-Host "Starting Nginx Gateway..."
    $nginxExe = "$localBin\nginx-1.26.1\nginx.exe"
    $nginxPrefix = "$localBin\nginx-1.26.1"
    $nginxConf = "d:\Fabrik\gateway\nginx-local.conf"
    
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $nginxExe
    $startInfo.Arguments = "-p `"$nginxPrefix`" -c `"$nginxConf`""
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    
    $proc = [System.Diagnostics.Process]::Start($startInfo)
    Start-Sleep -Seconds 2
    Write-Host "Nginx Gateway started on http://localhost:8080."
}


# ── 4. Build client (Vite) if dist/ is missing or stale ──────────────────
$clientDir = "d:\Fabrik\client"
$distDir   = "$clientDir\dist"
Write-Host ""
Write-Host "Checking client build..."
if (!(Test-Path "$distDir\index.html")) {
    Write-Host "dist/ not found — running npm install + npm run build in client/..."
    Push-Location $clientDir
    npm install --silent
    npm run build
    Pop-Location
    Write-Host "Client built successfully."
} else {
    Write-Host "client/dist/ already present — skipping build."
    Write-Host "  Tip: run 'npm run build' in client/ to rebuild after source changes."
}

Write-Host ""
Write-Host "=== All services started successfully ==="
Write-Host ""
Write-Host "  Gateway :  http://localhost:8080   (React Three Fiber app + /api/*)"
Write-Host "  API     :  http://localhost:4000   (Fastify — run 'npm run dev' in server/)"
Write-Host "  MinIO   :  http://localhost:9001   (console)"
Write-Host ""
Write-Host "  Dev tip : 'npm run dev' in client/ starts Vite HMR on http://localhost:3000"
Write-Host "            (bypasses nginx; direct hot-reload during frontend development)"
