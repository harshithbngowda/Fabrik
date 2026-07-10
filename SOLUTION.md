# Fabrik DevOps Assignment — Phase 1 Solution

This document details the architectural choices, local host fallback mechanics, and design limitations for Phase 1 of the Fabrik DevOps Sandbox assignment.

---

## 1. Executive Summary

Phase 1 provides a fully operational, locally reproducible, and automated environment containing all 6 specified microservices. Due to virtualization constraints on the local host (preventing running Docker containers locally), a robust, native Windows host script engine was built. This engine mirrors the docker-compose topology exactly: Nginx routes traffic, Postgres runs migrations, MinIO serves object storage, and a Fastify server aggregates it all, monitored by a Node-based health-aggregator.

---

## 2. Infrastructure & Local Host Fallback

### Gateway Routing
- **Production/Compose**: Serves as the single ingress routing point (Nginx).
- **Local Fallback**: Runs Nginx 1.26.1 natively on port `8080` (configured in `gateway/nginx-local.conf`). It proxies `/api/*` to the Fastify backend, serves client assets under `/`, and responds to `/health` directly with a JSON stub.

### Automated Setup & Operations
Located in the `scripts/` directory, PowerShell scripts automate service lifecycle management natively:
1. [setup-local-env.ps1](file:///d:/Fabrik/scripts/setup-local-env.ps1): Downloads, extracts, and configures PostgreSQL 16.14, MinIO, and Nginx. Sets up trust authentication to prevent local BOM/encoding bugs.
2. [start-local-services.ps1](file:///d:/Fabrik/scripts/start-local-services.ps1): Starts Nginx, MinIO, and Postgres in background tasks.
3. [stop-local-services.ps1](file:///d:/Fabrik/scripts/stop-local-services.ps1): Terminates host processes cleanly.

---

## 3. Microservice Architecture

### Database Schema & Migration Engine
- Schema definition: [001_create_users_table.sql](file:///d:/Fabrik/server/src/db/migrations/001_create_users_table.sql) creates the `users` table with unique indexes on email and checks.
- Migration runner: [migrate.ts](file:///d:/Fabrik/server/src/db/migrate.ts) automatically executes migrations on Fastify server startup.
- Safe reconnection: The server db client includes a `pool.on('error')` catch block so simulated database outages (P-05) do not crash the Node process.

### Object Storage Abstraction
- Defined an S3-compatible interface: [storage.interface.ts](file:///d:/Fabrik/server/src/modules/storage/storage.interface.ts).
- Wrapper implementation: [minio-storage.service.ts](file:///d:/Fabrik/server/src/modules/storage/minio-storage.service.ts) connects to MinIO and isolates direct MinIO/S3 library usage behind the abstraction.

### Health Aggregator
- Runs a standalone TS-Node loop fanning out HTTP queries and TCP probes.
- Directly checks Postgres (using `pg` driver) and MinIO (using `minio` client) connectivity in addition to HTTP targets.
- Appends NDJSON health metrics directly to [logs/health.log](file:///d:/Fabrik/logs/health.log) on the interval.

---

## 4. Key Decisions & Known Limitations

### Token Expiry & Session Refresh (Q6)
- **Design Constraint**: As confirmed, access tokens are short-lived (15 minutes). No silent refresh or refresh-token flow was defined in the architecture specification.
- **Limitation**: When a JWT token expires, the client will receive an HTTP 401 error on authenticated endpoints, and the user must re-authenticate (re-login). This is a known architectural boundary rather than a bug.

### Performance Latency Profile (Q2)
- **Observation**: Bcrypt hashing is CPU-heavy. Under concurrent load (P-01 & P-02), request queuing in the single-threaded Node event loop raises p50/p95 latency.
- **Action**: Per directives, latency measurements were recorded in `tests/RESULTS.md` as diagnostic baselines for future scaling phases (Phase 3 database optimization and horizontal pod scaling), rather than failing builds.

### Dev Port Mapping (Q5)
- External access to DB and MinIO console ports is omitted from the main `docker-compose.yml` and placed only in `docker-compose.override.example.yml` to isolate services internally in production.

### Health Aggregator Memory (Overhead)
- **Limitation**: The health-aggregator runs at ~185MB heap due to the Node.js runtime overhead; a future optimization could replace it with a lightweight Go or shell-based poller to lower computing requirements.

