# Fabrik DevOps — Phase 2 Spec
## Log Hygiene, Deployment Scripts & DB Snapshots

## 1. What Phase 2 Adds

Phase 2 builds directly on the Phase 1 Docker stack. Nothing from Phase 1 is removed or replaced. Phase 2 adds:

- Client-side log hygiene scripts (staging and production)
- Server-side deployment scripts (private cloud and Fabrik cloud)
- Automated Postgres snapshot script
- MongoDB added to the stack with automated snapshot script
- All logs and snapshots dumped to S3 (MinIO in sandbox, real S3 in production — same interface)

## 2. Stack Changes from Phase 1

One new service added to `infra/docker-compose.yml`:

| Service | Image | Purpose |
|---|---|---|
| mongo | mongo:7-jammy | Document store, required for Phase 2 snapshots |

Everything else from Phase 1 stays exactly as-is.

## 3. Repository Structure Changes

```
fabrik-devops-sandbox/
├── scripts/
│   ├── health-aggregator/     # unchanged from Phase 1
│   ├── log-hygiene/
│   │   ├── strip-logs.js      # client-side log stripper (Node script)
│   │   └── config.json        # which files to keep logs in for staging
│   ├── deploy/
│   │   ├── deploy-private.sh  # deployment script for private cloud
│   │   └── deploy-fabrik.sh   # deployment script for Fabrik cloud
│   └── snapshots/
│       ├── snapshot-postgres.sh  # Postgres snapshot → S3
│       └── snapshot-mongo.sh     # MongoDB snapshot → S3
├── logs/
│   ├── health.log             # unchanged
│   ├── deploy-staging.log     # written by deploy scripts
│   └── deploy-production.log  # written by deploy scripts
```

## 4. Client-Side Log Hygiene (§ Phase 2, Client-side)

### What it does
A Node.js script that processes the compiled client `dist/` or source `src/` files:

**Staging mode:**
- Reads `scripts/log-hygiene/config.json` which lists files whose `console.log` calls should be KEPT
- Removes all `console.log` calls from all other files
- Dumps a log of what was removed to MinIO bucket `fabrik-sandbox` under key `logs/hygiene/staging-{timestamp}.log`

**Production mode:**
- Removes ALL `console.log`, `console.warn`, `console.debug`, `console.error` calls from all source files
- Dumps a log of everything removed to MinIO under `logs/hygiene/production-{timestamp}.log`

### config.json shape
```json
{
  "staging": {
    "keep_logs_in": [
      "src/App.tsx",
      "src/main.tsx"
    ]
  }
}
```

### Script interface
```bash
node scripts/log-hygiene/strip-logs.js --mode=staging  --target=client/src
node scripts/log-hygiene/strip-logs.js --mode=production --target=client/src
```

### Implementation notes
- Use regex to strip console calls — do not use a full AST parser (low footprint requirement)
- Script must be idempotent — running it twice produces the same result
- Never modify files in `dist/` directly — always operate on `src/`, then the normal build produces the clean `dist/`
- Write a summary line per file processed to stdout AND to the S3 dump

## 5. Server-Side Deployment Scripts (§ Phase 2, Server-side)

Two bash scripts. Both do the same logical steps but with different environment targets.

### deploy-private.sh — Private cloud deployment
```
Environment: DEPLOY_TARGET=private
Steps:
1. Pull latest images (or build from source)
2. Run docker compose down (graceful)
3. Run docker compose up -d
4. Health check loop — poll /health every 5s up to 60s, fail if never healthy
5. Write deployment log to MinIO under logs/deploy/private-{env}-{timestamp}.log
   env = staging or production (passed as argument: ./deploy-private.sh staging)
```

### deploy-fabrik.sh — Fabrik cloud deployment
```
Environment: DEPLOY_TARGET=fabrik
Same steps as above but:
- Different environment variable set (FABRIK_CLOUD=true)
- Different MinIO/S3 path: logs/deploy/fabrik-{env}-{timestamp}.log
- Can include Fabrik-specific config overrides (placeholder comments for now)
```

### Both scripts must
- Accept one argument: `staging` or `production`
- Exit with code 1 and write an error log to S3 if the health check fails
- Be executable (`chmod +x`)
- Source `.env` at the top for credentials

## 6. Database Snapshots (§ Phase 2, Database)

### snapshot-postgres.sh
```
1. Run pg_dump inside the postgres container:
   docker exec infra-postgres-1 pg_dump -U $POSTGRES_USER $POSTGRES_DB
2. Compress output with gzip
3. Upload to MinIO under snapshots/postgres/postgres-{timestamp}.sql.gz
   using mc (MinIO client) or curl against the MinIO S3 API
4. Print confirmation with snapshot key and size
5. Exit 1 if dump or upload fails
```

### snapshot-mongo.sh
```
1. Run mongodump inside the mongo container:
   docker exec infra-mongo-1 mongodump --archive --gzip
2. Stream output directly to MinIO under snapshots/mongo/mongo-{timestamp}.archive.gz
3. Print confirmation
4. Exit 1 on failure
```

### Both snapshot scripts must
- Be runnable manually: `bash scripts/snapshots/snapshot-postgres.sh`
- Be runnable on a schedule (cron-compatible — no interactive prompts)
- Source `.env` for credentials
- Verify the upload succeeded before exiting 0

## 7. MongoDB Service (docker-compose addition)

Add to `infra/docker-compose.yml`:

```yaml
mongo:
  image: mongo:7-jammy
  networks:
    - fabrik-net
  volumes:
    - mongo_data:/data/db
  environment:
    MONGO_INITDB_ROOT_USERNAME: ${MONGO_USER}
    MONGO_INITDB_ROOT_PASSWORD: ${MONGO_PASSWORD}
    MONGO_INITDB_DATABASE: ${MONGO_DB}
```

Add to named volumes:
```yaml
volumes:
  pg_data:
  minio_data:
  mongo_data:    # NEW
```

Add to `.env.example`:
```
MONGO_USER=fabrik
MONGO_PASSWORD=fabriksecret
MONGO_DB=fabrikdb
```

Mongo port (27017) stays internal — not exposed to host in main compose, only in override example.

## 8. S3/MinIO Bucket Structure

All Phase 2 outputs go to the existing `fabrik-sandbox` bucket under organized prefixes:

```
fabrik-sandbox/
├── logs/
│   ├── hygiene/
│   │   ├── staging-{timestamp}.log
│   │   └── production-{timestamp}.log
│   └── deploy/
│       ├── private-staging-{timestamp}.log
│       ├── private-production-{timestamp}.log
│       ├── fabrik-staging-{timestamp}.log
│       └── fabrik-production-{timestamp}.log
└── snapshots/
    ├── postgres/
    │   └── postgres-{timestamp}.sql.gz
    └── mongo/
        └── mongo-{timestamp}.archive.gz
```

## 9. Health Check Update

The server's `GET /api/health` should now include MongoDB in its dependency check:

```json
{
  "status": "healthy",
  "dependencies": {
    "postgres": "healthy",
    "storage": "healthy",
    "mongo": "healthy"
  }
}
```

Update `server/src/modules/health/` to add a MongoDB ping check (connect, run `db.admin().ping()`, disconnect).

## 10. Explicitly Out of Scope for Phase 2

- Log rotation or retention policies (Phase 2 only writes, never deletes)
- Real AWS S3 (MinIO is the stand-in throughout)
- Kubernetes or any orchestration beyond Docker Compose
- CI/CD pipeline replacement (Phase 3)
- Load balancing (Phase 4)
- Central config UI (Phase 5)
