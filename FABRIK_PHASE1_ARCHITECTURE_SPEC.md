# Fabrik DevOps — Phase 1 Sandbox
## Architecture & Implementation Spec

## 1. Purpose & Scope

This is the source-of-truth spec for Phase 1 of the Fabrik DevOps consolidation assignment. Phase 1 is a sandbox environment that proves out a unified infrastructure pattern — client server, backend server, API gateway, auth, Postgres, object storage — that later phases (log hygiene scripting, CI/CD migration, custom RTC, load balancing, central config) will build on.

**Build Phase 1 only.** Where a decision here exists purely to make a later phase easier, it's flagged under "Roadmap Alignment" (§11) — implement just the seed mentioned there, not the full future feature.

## 2. Assignment Requirements → Design Decisions

| # | Requirement (from brief) | Design Decision |
|---|---|---|
| 1 | Client-side server, server-side setup, API gateway, auth system, Postgres, object storage — as a sandbox | Docker Compose stack with 6 services: `client`, `gateway`, `server`, `postgres`, `storage` (MinIO), `health-aggregator` |
| 2 | Log the system's current health status for all components | Every service exposes `GET /health`; a lightweight aggregator polls all of them on an interval and writes structured status snapshots to disk |
| 3 | Register user, change password, delete user | Auth module inside `server`, JWT-based, bcrypt password hashing |
| 4 | Secure SSH access to both servers | SSH hardening runbook + optional sshd-enabled reference containers, documented for real VM deployment |
| 5 | Comprehensive documentation | `docs/` folder + root `SOLUTION.md` explaining what was built and why |
| 6 (assignment objective) | Sanity + performance test cases, positive/negative, pass criteria | See `FABRIK_PHASE1_TEST_PLAN.md` (companion doc) |

## 3. Tech Stack & Rationale

- **Client-side server**: Vite + React (TypeScript), served by Nginx in production build mode. Intentionally thin for Phase 1 — a placeholder for Fabrik's real 3D client, not a rebuild of it.
- **Server-side**: Node.js, TypeScript. Fastify preferred over Express if compute footprint matters at eval time (lower overhead).
- **API Gateway**: Nginx reverse proxy. Near-zero overhead, and the natural place to bolt on rate limiting / TLS / load balancing in Phase 3–4 without a rewrite.
- **Auth**: JWT (short-lived access token) + bcrypt password hashing. Implemented as a `modules/auth` folder inside `server`, not a separate microservice — keeps footprint low, but the module boundary means it can be extracted later without a redesign.
- **Database**: PostgreSQL 16 (Alpine image). Plain SQL migrations, not a heavy ORM — a query builder (e.g. Knex) is fine if it speeds things up, but avoid a full ORM like Prisma unless there's a strong reason.
- **Object storage**: MinIO. S3-compatible, self-hosted, and directly reusable in Phase 2 where staging/production logs and deployment logs get dumped to S3 — same client library later, just point it at real S3.
- **Containerization**: Docker Compose, every service as its own container from day one — this is what makes Phase 4's load balancing and Phase 3's self-hosted CI/CD realistic later instead of a rebuild.

## 4. Repository Structure

```
fabrik-devops-sandbox/
├── client/
├── gateway/
│   └── nginx.conf
├── server/
│   └── src/
│       ├── modules/
│       │   ├── auth/
│       │   ├── users/
│       │   └── health/
│       ├── db/
│       │   └── migrations/
│       └── config/
├── infra/
│   ├── docker-compose.yml
│   └── docker-compose.override.example.yml
├── scripts/
│   └── health-aggregator/
├── config/
│   └── sandbox.config.yaml
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SSH_ACCESS.md
│   └── RUNBOOK.md
├── tests/
│   ├── sanity/
│   └── performance/
├── SOLUTION.md
└── README.md
```

## 5. Service Specifications

### 5.1 client
- Serves the frontend build via Nginx.
- Exposes `GET /health` (confirms the web server process is up).
- Talks to `server` only through `gateway`, never directly — this is what makes the gateway a real gateway rather than a formality.

### 5.2 gateway
- Routes `/api/*` → `server`, everything else → `client`.
- Owns `GET /health`, which fans out and reports gateway-level reachability of `client` and `server` (not their internal health — just "can I reach them").
- Rejects unmatched routes with 404, malformed requests with 400.

### 5.3 server
- Owns the auth/user module, the health module, and DB access.
- All application routes live under `/api`.
- `GET /api/health` checks its own process plus live connectivity to `postgres` and `storage`, returning `healthy` / `degraded` / `unhealthy` — never just "I'm up."

### 5.4 postgres
- Single `users` table for Phase 1 (see §6).
- Migrations run on container start, idempotent.

### 5.5 storage (MinIO)
- One bucket for Phase 1: `fabrik-sandbox`.
- Phase 1 doesn't need to store anything meaningful yet — a single test object is enough to validate connectivity for health checks.
- Access should go through a **generic blob-storage interface** (put/get/delete by key, arbitrary content-type), not anything shaped around a specific file type. Fabrik's real storage will hold many different asset/model formats later, and the eval criteria explicitly reward designs that generalize across "different shapes, models, etc."

### 5.6 health-aggregator
- Small standalone script/service on an interval (default 15s).
- Polls `/health` on client, gateway, server; checks postgres/storage reachability directly.
- Writes a timestamped structured (JSON) log line to `./logs/health.log` per cycle.
- This is the direct seed for Phase 2, where the sink becomes S3 instead of a local file — keep the writer behind a small interface so swapping the destination later is a one-file change.

## 6. Data Model (Phase 1)

**users**

| column | type | notes |
|---|---|---|
| id | uuid, PK | |
| email | text, unique | |
| password_hash | text | bcrypt |
| created_at | timestamptz | |
| updated_at | timestamptz | |

No other tables needed for Phase 1. (MongoDB snapshots are a Phase 2 item and Mongo isn't part of the Phase 1 stack at all.)

## 7. API Surface (spec, not code)

| Method | Path | Auth | Purpose | Notable failure cases |
|---|---|---|---|---|
| POST | /api/auth/register | none | Create a user | duplicate email → 409; invalid email/weak password → 400 |
| POST | /api/auth/login | none | Issue JWT | wrong password → 401; unknown email → 401 (same generic message as wrong password — no user enumeration) |
| PUT | /api/auth/password | JWT | Change password | wrong current password → 403; unauthenticated → 401 |
| DELETE | /api/auth/user | JWT | Delete own account | unauthenticated → 401 |
| GET | /api/health | none | Server + DB + storage status | dependency down → 200 with `status: "degraded"` or `"unhealthy"`, never a silent false positive |
| GET | /health | none | Gateway-level reachability (client, server) | same principle as above |

## 8. Health & Logging Strategy

- Every `/health` response includes: `status` (`healthy`/`degraded`/`unhealthy`), `uptime_seconds`, `timestamp`; `server`'s response additionally includes a `dependencies` object with individual status for `postgres` and `storage`.
- `status` is `degraded` if the service itself is up but a dependency check is slow/flaky; `unhealthy` if a required dependency is unreachable.
- The health-aggregator polls on a fixed interval (configurable via `config/sandbox.config.yaml`) and appends one JSON line per cycle to `logs/health.log` — intentionally the same shape Phase 2 will dump to S3, so Phase 2 only changes the write target, not the log format.
- No log rotation/retention logic is needed for Phase 1; note in docs that Phase 2 owns that policy.

## 9. SSH Access & Security

Document as a runbook covering both the client-side and server-side hosts (the brief explicitly asks for both):
- Key-based auth only; disable password auth and root login.
- Optional non-default port; `fail2ban` or equivalent; `ufw`/firewall allowlist.
- Since Phase 1 is evaluated as a sandbox, this section should be a documented, demonstrable runbook rather than a live production requirement — but include an optional pair of sshd-enabled reference containers so it can be shown working end-to-end if the evaluator wants to see it in action.

## 10. Configuration Strategy

A single `config/sandbox.config.yaml` (or `.env` + documented schema) drives ports, DB credentials, JWT secret, bucket name, and feature toggles. This is the seed for Phase 5's "IT admins configure without touching internal files" requirement — don't build the full admin-facing config system now, just make sure Phase 1 already reads all environment-specific values from one place instead of scattering them through code.

## 11. Roadmap Alignment Notes

| Phase 1 decision | De-risks |
|---|---|
| Docker Compose, one container per service | Phase 4 load balancing; Phase 3 self-hosted CI/CD |
| MinIO instead of local disk | Phase 2 S3 log dumps (endpoint swap only) |
| health-aggregator writer behind an interface | Phase 2 sink swap to S3 |
| Auth as a module, not entangled with routes | Easier service splitting if ever needed |
| Single config file | Phase 5 config management |
| Generic blob-storage interface | "Apply to different shapes/models" eval criterion |
| Gateway as a real routing layer, not passthrough | Phase 4 load balancing lives here later |

## 12. Non-Functional Requirements

- Low compute footprint: prefer Fastify/Alpine images/lightweight libraries.
- Clean code: TypeScript, one responsibility per module, no dead code.
- `docker compose up` should be the only step needed to run the sandbox locally.

## 13. Documentation Deliverables

- `SOLUTION.md` — plain-English explanation of what was built, why these choices, how it maps to the roadmap. This is the "explain the solution through a comprehensive document" requirement.
- `docs/ARCHITECTURE.md` — diagram + component responsibilities.
- `docs/SSH_ACCESS.md` — hardening runbook.
- `docs/RUNBOOK.md` — how to run, test, and tear down the sandbox.

## 14. Explicitly Out of Scope for Phase 1

- Log stripping/hygiene scripts, staging vs production log rules (Phase 2)
- Private-cloud vs Fabrik-cloud deployment scripts (Phase 2)
- MongoDB snapshots (Phase 2)
- CI/CD pipeline replacement for GitHub Actions/Vercel (Phase 3)
- Fixing PG list-fetch performance — Phase 1 should *measure and report* it, not solve it (Phase 3)
- Custom RTC service to replace WebRTC (Phase 3)
- Load balancer, 100-concurrent-user scaling, multi-call RTC capacity (Phase 4)
- Central IT-admin configuration UI (Phase 5)
