# Fabrik DevOps — Phase 3 Spec
## CI/CD Pipeline, PG Optimization & Custom RTC

## 1. What Phase 3 Adds

- Self-hosted CI/CD pipeline replacing GitHub Actions and Vercel
- Postgres list-fetch optimization (fixing the P-03 bottleneck measured in Phase 1)
- Custom real-time communication (RTC) service replacing WebRTC

## 2. Part A — Self-Hosted CI/CD Pipeline

### What to replace
- GitHub Actions → Gitea + Woodpecker CI (lightweight, self-hosted, Docker-native)
- Vercel → The existing Nginx gateway already serves the client build — no Vercel needed

### New services added to docker-compose.yml

| Service | Image | Purpose |
|---|---|---|
| gitea | gitea/gitea:latest | Self-hosted Git server |
| woodpecker-server | woodpeckerci/woodpecker-server | CI orchestrator |
| woodpecker-agent | woodpeckerci/woodpecker-agent | CI runner |

### Pipeline behavior
Two pipeline files in repo root:

**.woodpecker/pipeline-staging.yml**
- Trigger: push to `main` branch
- Steps:
  1. Run log hygiene script in staging mode
  2. Build Docker images
  3. Run sanity test suite
  4. Deploy via deploy-private.sh staging
  5. Health check — fail pipeline if unhealthy

**.woodpecker/pipeline-production.yml**
- Trigger: git tag pushed (e.g. `v1.0.0`)
- Steps:
  1. Run log hygiene script in production mode
  2. Build Docker images
  3. Run full test suite (sanity + performance)
  4. Deploy via deploy-private.sh production
  5. Health check

### Ports
- Gitea: 3030 (web UI)
- Woodpecker: 8000 (web UI)
- Both exposed to host for dev inspection

### Key config
- Woodpecker connects to Gitea via OAuth
- Agent connects to server via shared secret (in .env)
- Pipeline definitions live in repo — not in Woodpecker UI

### .env.example additions
```
GITEA_SECRET=changeme
WOODPECKER_SECRET=changeme
WOODPECKER_GITEA_CLIENT=changeme
WOODPECKER_GITEA_SECRET=changeme
```

## 3. Part B — Postgres List-Fetch Optimization

### The problem (from Phase 1 P-03)
Fetching unbounded lists from Postgres was slow at scale:
- 1k rows: ~25s (cold start)
- 10k rows: ~307ms
- 100k rows: ~1381ms

The root cause: unbounded SELECT * with no pagination, no index optimization.

### The fix — three-part solution

**1. Cursor-based pagination**
Replace unbounded list endpoints with cursor-based pagination:
```
GET /api/users?limit=50&cursor=<last_seen_id>
```
Never fetch more than `limit` rows in a single query. Default limit: 50, max: 200.

**2. Index on commonly queried columns**
Add a migration `002_add_indexes.sql`:
```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_created_at ON users(created_at DESC);
```

**3. Query optimization**
- Use `SELECT id, email, created_at` not `SELECT *`
- Add `ORDER BY created_at DESC` to use the index
- Never return unbounded results — enforce limit in query layer

### New endpoint
```
GET /api/users?limit=50&cursor=<uuid>
Response: { data: [...], next_cursor: <uuid> | null, total_hint: number }
```

### Performance re-benchmark
After optimization, re-run P-03 at 1k/10k/100k rows with pagination and record new numbers in RESULTS.md under "Phase 3 — Optimized".

Target: all three sizes should return in under 100ms when fetching one page of 50 results.

## 4. Part C — Custom RTC Service

### What to replace
WebRTC (peer-to-peer) → Fabrik RTC (server-mediated, room-based)

### Why server-mediated
- WebRTC requires STUN/TURN infrastructure for NAT traversal
- Hard to scale, monitor, or record
- Fabrik needs up to 10 simultaneous calls with 5-8 users each (Phase 4 requirement) — this is impossible to manage reliably with pure P2P

### New service added to docker-compose.yml

| Service | Image | Purpose |
|---|---|---|
| rtc | node:20-alpine (custom) | Fabrik RTC server |

### RTC server behavior
- WebSocket-based, runs on port 4001 internally, 4001 exposed to host for dev
- Room-based: clients join a named room, server mediates all signaling
- Supports: join room, leave room, broadcast message to room, list room members
- Does NOT implement media encoding/decoding — that stays in the client (browser MediaStream API)
- The server is a signaling layer, not a media relay

### RTC API (WebSocket messages, JSON)

**Client → Server:**
```json
{ "type": "join", "room": "room-id", "user_id": "uuid" }
{ "type": "leave", "room": "room-id", "user_id": "uuid" }
{ "type": "signal", "room": "room-id", "to": "uuid", "payload": {} }
{ "type": "broadcast", "room": "room-id", "payload": {} }
```

**Server → Client:**
```json
{ "type": "joined", "room": "room-id", "members": ["uuid1", "uuid2"] }
{ "type": "member_joined", "user_id": "uuid" }
{ "type": "member_left", "user_id": "uuid" }
{ "type": "signal", "from": "uuid", "payload": {} }
{ "type": "broadcast", "from": "uuid", "payload": {} }
```

### Health check
`GET /health` on port 4001 (HTTP, separate from WebSocket) returns:
```json
{ "status": "healthy", "rooms": 0, "connections": 0 }
```

### Update /api/health
Add RTC to the server's dependency health check:
```json
{ "dependencies": { "postgres": "healthy", "storage": "healthy", "mongo": "healthy", "rtc": "healthy" } }
```

## 5. Repository Structure Changes

```
fabrik-devops-sandbox/
├── .woodpecker/
│   ├── pipeline-staging.yml
│   └── pipeline-production.yml
├── rtc/
│   ├── src/
│   │   └── index.ts        # WebSocket RTC server
│   ├── Dockerfile
│   └── package.json
├── server/
│   └── src/
│       └── db/
│           └── migrations/
│               └── 002_add_indexes.sql   # NEW
```

## 6. Explicitly Out of Scope for Phase 3

- Media relay (TURN server) — RTC is signaling only
- Recording or transcription of RTC sessions
- Gitea/Woodpecker production hardening (TLS, external DB)
- Load balancing (Phase 4)
- 100-concurrent-user scaling (Phase 4)
- Central config UI (Phase 5)
