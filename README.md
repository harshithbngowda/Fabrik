# Fabrik DevOps Sandbox

A unified, self-contained DevOps infrastructure for Fabrik's 3D collaboration platform. Built across 5 phases — from a base sandbox environment to a fully load-balanced, CI/CD-enabled, real-time communication stack — all running from a single `docker compose up` command with zero cloud provider dependency.

---

## Live Demo (Local)

| Service | URL | Description |
|---|---|---|
| 3D Client | http://localhost:8080 | React Three Fiber canvas with rotating 3D cube |
| API Health | http://localhost:8080/api/health | Full dependency health status |
| Load Balancer | http://localhost:8081/health | Nginx LB across 3 server replicas |
| Gitea | http://localhost:3030 | Self-hosted Git server |
| Woodpecker CI | http://localhost:8000 | Self-hosted CI/CD pipeline |

---

## Architecture

```
                          ┌─────────────────────────────────────┐
                          │           Browser / Client           │
                          └──────────────┬──────────────────────┘
                                         │
                          ┌──────────────▼──────────────────────┐
                          │      Nginx Gateway  :8080            │
                          │   (single entry point, reverse proxy)│
                          └──────┬───────────────────┬──────────┘
                                 │                   │
               ┌─────────────────▼──┐      ┌─────────▼──────────┐
               │  Client (React/R3F) │      │  Server (Fastify)   │
               │  Vite + TypeScript  │      │  TypeScript  :4000  │
               └────────────────────┘      └──┬──────┬──────┬───┘
                                              │      │      │
                          ┌───────────────────┘      │      └──────────────┐
                          │                          │                     │
               ┌──────────▼──────┐      ┌───────────▼──────┐   ┌─────────▼──────┐
               │   PostgreSQL     │      │   MinIO (S3)      │   │    MongoDB      │
               │   :5432          │      │   :9000           │   │    :27017       │
               └─────────────────┘      └──────────────────┘   └────────────────┘

               ┌─────────────────────────────────────────────────────────────────┐
               │                    Supporting Services                           │
               │  Health Aggregator │ RTC Service :4001 │ Load Balancer :8081    │
               │  Gitea :3030       │ Woodpecker :8000  │                        │
               └─────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Three Fiber, Three.js |
| Backend | Node.js 20, Fastify, TypeScript |
| Auth | JWT (fastify-jwt), bcryptjs |
| Primary DB | PostgreSQL 16 (Alpine) |
| Document DB | MongoDB 7 |
| Object Storage | MinIO (S3-compatible) |
| Gateway | Nginx (Alpine) |
| Load Balancer | Nginx (least-connection, 3 replicas) |
| RTC | Custom WebSocket signaling server (ws package) |
| CI/CD | Gitea + Woodpecker CI (self-hosted) |
| Containerization | Docker, Docker Compose |
| Language | TypeScript throughout (server, aggregator, RTC) |

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running
- That's it. No other dependencies.

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/harshithbngowda/Fabrik.git
cd Fabrik

# 2. Copy environment file
cp .env.example .env

# 3. Start all services
docker compose -f infra/docker-compose.yml up --build -d

# 4. Verify everything is healthy
curl http://localhost:8080/api/health
```

Expected response:
```json
{
  "status": "healthy",
  "service": "server",
  "dependencies": {
    "postgres": "healthy",
    "storage": "healthy",
    "mongo": "healthy",
    "rtc": "healthy"
  }
}
```

---

## Project Structure

```
Fabrik/
├── client/                     # React + R3F frontend
│   ├── src/
│   │   ├── App.tsx             # 3D canvas with rotating cube
│   │   └── main.tsx            # React entry point
│   └── Dockerfile              # Two-stage: node build → nginx serve
├── server/                     # Fastify API server
│   └── src/
│       ├── modules/
│       │   ├── auth/           # Register, login, change password, delete
│       │   ├── users/          # Paginated user listing (cursor-based)
│       │   ├── health/         # Health checks for all dependencies
│       │   └── storage/        # Generic blob storage interface (MinIO)
│       └── db/
│           └── migrations/     # SQL migration files (idempotent)
├── gateway/                    # Nginx reverse proxy config
├── load-balancer/              # Nginx load balancer (3 server replicas)
├── rtc/                        # Custom WebSocket RTC signaling server
│   └── src/index.ts            # Room-based signaling, broadcast, signal routing
├── scripts/
│   ├── health-aggregator/      # Polls all services every 15s → logs/health.log
│   ├── log-hygiene/            # Console log stripping (staging/production modes)
│   ├── deploy/                 # Deployment scripts (private + Fabrik cloud)
│   ├── snapshots/              # Postgres + MongoDB snapshot → MinIO
│   └── generate-env.js         # Reads config/sandbox.config.yaml → writes .env
├── config/
│   └── sandbox.config.yaml     # Central config — edit this, not internal files
├── infra/
│   └── docker-compose.yml      # All 11 services defined here
├── tests/
│   ├── sanity/                 # Jest integration tests (14 cases)
│   ├── performance/            # Concurrency + pagination benchmarks
│   ├── rtc/                    # WebSocket RTC tests (10 cases)
│   └── RESULTS.md              # All test results with real numbers
├── .woodpecker/
│   ├── pipeline-staging.yml    # CI pipeline for main branch pushes
│   └── pipeline-production.yml # CI pipeline for git tags
└── docs/
    ├── ARCHITECTURE.md
    ├── LOAD_BALANCER.md
    ├── CONFIGURATION.md
    ├── SSH_ACCESS.md
    └── RUNBOOK.md
```

---

## Phases

### Phase 1 — Sandbox Environment
Six-service Docker Compose stack: Nginx gateway, React client, Fastify server, PostgreSQL, MinIO, health aggregator. Full auth system (register, login, change password, delete). SSH hardening runbook. 14/14 sanity tests passing.

### Phase 2 — Log Hygiene & Deployment Scripts
Client-side log stripping for staging (selective) and production (all logs removed). Deployment scripts for private cloud and Fabrik cloud — health check loop, S3 log upload, exit 1 on failure. Automated Postgres and MongoDB snapshots to MinIO. MongoDB added to stack.

### Phase 3 — CI/CD, Performance & RTC
Self-hosted Gitea (replaces GitHub) and Woodpecker CI (replaces GitHub Actions + Vercel). Postgres list-fetch optimized with cursor-based pagination and indexes — 100k rows now returns in 5ms (was 25 seconds). Custom WebSocket RTC signaling service replacing WebRTC — room-based, server-mediated, 10/10 edge cases tested.

### Phase 4 — Load Balancing (100 Concurrent Users)
Nginx load balancer on port 8081 routing to 3 server replicas and 3 RTC replicas using least-connection strategy. 100 concurrent requests — 100% success rate. No cloud provider dependency.

### Phase 5 — Central Configuration
Single `config/sandbox.config.yaml` controls all environment-specific values. `node scripts/generate-env.js` generates `.env` from config. IT admins can deploy to any customer without touching internal files.

---

## Key Design Decisions

**Why MinIO instead of local disk?**
S3-compatible from day one. Phase 2's log dumps and snapshots use the same client — swap endpoint to real AWS S3 in production, zero code changes.

**Why cursor-based pagination?**
Offset pagination (`LIMIT 50 OFFSET 1000`) gets slower as offset grows. Cursor pagination (`WHERE created_at < $cursor`) is O(log n) regardless of dataset size, using the index directly.

**Why a custom RTC service instead of WebRTC?**
WebRTC is peer-to-peer — works for 2 users, breaks down at 5-8. Server-mediated signaling gives you control, monitoring, and scalability. Up to 10 simultaneous rooms with 5-8 users each is manageable with 3 RTC replicas behind the load balancer.

**Why Gitea + Woodpecker instead of GitHub Actions + Vercel?**
Some enterprise customers won't allow code on external servers. Self-hosted CI/CD gives Fabrik full control and works on private networks.

**Why least-connection load balancing?**
Round-robin distributes requests evenly in count but not in load — a slow request blocks one server while others are idle. Least-connection routes new requests to whichever server has the fewest active connections, which is fairer under variable load.

---

## Running Tests

```bash
cd tests

# Sanity tests (auth + health)
npm test

# Performance benchmarks
npm run test:perf

# RTC tests
node rtc/rtc.test.js

# Concurrency test (100 concurrent requests)
node concurrency-test.js
```

---

## Configuration

All environment-specific values live in `config/sandbox.config.yaml`. To regenerate `.env`:

```bash
node scripts/generate-env.js

# For a specific target/environment:
node scripts/generate-env.js --target=fabrik --env=production
```

---

## Stopping the Stack

```bash
docker compose -f infra/docker-compose.yml down

# To also remove volumes (wipes database data):
docker compose -f infra/docker-compose.yml down -v
```

---

## Test Results Summary

| Suite | Cases | Result |
|---|---|---|
| Sanity (Auth + Health) | 14 | 14/14 PASS |
| Performance (P-01 to P-05) | 5 | All baselines recorded |
| Postgres Pagination (P3-01 to P3-08) | 8 | 8/8 PASS — 100k rows in 5ms |
| RTC Service (R-01 to R-10) | 10 | 10/10 PASS |
| Load Balancer (100 concurrent) | 1 | 100/100 requests 200 OK |

Full results with raw numbers: [`tests/RESULTS.md`](tests/RESULTS.md)
