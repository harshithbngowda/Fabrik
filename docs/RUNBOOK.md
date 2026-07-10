# Sandbox Operations Runbook

This document details the startup, teardown, and verification commands for both the primary Docker Compose environment and the local Windows host native fallback environment.

---

## 1. Production Docker Compose (Primary Stack)

> [!IMPORTANT]
> Verify Docker daemon is running and has virtualization access before starting.

### Setup and Startup
1. Copy the environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start the stack in background daemon mode:
   ```bash
   docker compose -f infra/docker-compose.yml up --build -d
   ```
3. Check the logs of all services:
   ```bash
   docker compose -f infra/docker-compose.yml logs -f
   ```

### Teardown
1. Stop all services and clean up volumes:
   ```bash
   docker compose -f infra/docker-compose.yml down -v
   ```

---

## 2. Local Windows Host Fallback (Docker-disabled)

If local virtualization is unavailable, use this PowerShell workflow to run the stack natively on the Windows host.

### Setup Phase
1. Open a PowerShell console as Administrator (required to download and extract ZIPs).
2. Run the environment setup script to fetch Postgres 16.14, Nginx 1.26.1, and MinIO:
   ```powershell
   powershell -File scripts/setup-local-env.ps1
   ```
3. Copy environment variables:
   ```powershell
   Copy-Item .env.example .env
   ```

### Running Services
1. Start the supporting infrastructure services (Postgres, MinIO, Nginx):
   ```powershell
   powershell -File scripts/start-local-services.ps1
   ```
2. Start the Fastify backend server (opens in its own background terminal):
   ```powershell
   cd server
   npm install
   npm run dev
   ```
3. Start the health aggregator process:
   ```powershell
   cd scripts/health-aggregator
   npm install
   # Set LOG_PATH to route metrics to local logs folder
   cmd /c "set LOG_PATH=d:\Fabrik\logs\health.log&& npm run dev"
   ```

### Verification Probes
- Access Nginx Gateway: `http://localhost:8080/`
- Query Gateway Health API: `http://localhost:8080/api/health`
- Read Aggregated Log Output: `Get-Content d:\Fabrik\logs\health.log -Tail 10`

### Teardown Phase
1. Terminate native background services:
   ```powershell
   powershell -File scripts/stop-local-services.ps1
   ```
2. Delete runtime cache and databases:
   ```powershell
   Remove-Item -Recurse -Force d:\Fabrik\local_data
   ```

---

## 3. Reference SSH Sandbox Verification

To test VM hardening guidelines from `docs/SSH_ACCESS.md` locally:
1. Boot the SSH reference container pair:
   ```bash
   docker compose -f infra/docker-compose.ssh.yml up --build -d
   ```
2. Verify S-01 (SSH key-based success) and S-02 (Password auth fail):
   - Key-based login (expected: success):
     ```bash
     ssh -p 2222 -i infra/ssh/id_rsa_demo user@localhost
     ```
   - Password prompt (expected: fails/refuses connection):
     ```bash
     ssh -p 2222 -o PreferredAuthentications=password user@localhost
     ```
3. Teardown:
   ```bash
   docker compose -f infra/docker-compose.ssh.yml down -v
   ```
