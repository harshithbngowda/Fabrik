# Fabrik DevOps Sandbox — Phase 1

A Docker Compose sandbox that proves out the unified infrastructure pattern —
API gateway, backend server, auth, Postgres, object storage, health monitoring —
that later phases will build on.

## Quick Start

```sh
# 1. Copy and fill in secrets
cp .env.example .env

# 2. Start all 6 services
docker compose -f infra/docker-compose.yml up --build

# 3. Verify everything is up
curl http://localhost:8080/health          # gateway
curl http://localhost:8080/api/health      # server (proxied through gateway)
```

## Architecture

| Service | Role | Host port |
|---|---|---|
| `gateway` | Nginx reverse proxy — sole entry point | **8080** |
| `client` | React/Vite placeholder (nginx:alpine) | internal only |
| `server` | Fastify API (auth, health, future modules) | internal only |
| `postgres` | PostgreSQL 16 | internal only |
| `storage` | MinIO S3-compatible object store | internal only |
| `health-aggregator` | Polls /health endpoints, writes to `logs/health.log` | internal only |

## Dev Tooling (psql, MinIO console)

```sh
cp infra/docker-compose.override.example.yml infra/docker-compose.override.yml
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up
# Postgres now on localhost:5432, MinIO API on :9000, MinIO console on :9001
```

## Documentation

- [`SOLUTION.md`](SOLUTION.md) — what was built and why
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — component diagram
- [`docs/RUNBOOK.md`](docs/RUNBOOK.md) — full run / test / teardown guide
- [`docs/SSH_ACCESS.md`](docs/SSH_ACCESS.md) — SSH hardening runbook
- [`tests/RESULTS.md`](tests/RESULTS.md) — test results with real numbers
