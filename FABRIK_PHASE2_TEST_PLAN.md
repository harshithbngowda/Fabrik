# Fabrik DevOps — Phase 2 Test Plan

## A. Log Hygiene Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| L-01 | Staging mode keeps whitelisted files | positive | Run strip-logs.js --mode=staging, check a file listed in config.json | console.log calls still present in whitelisted file |
| L-02 | Staging mode strips non-whitelisted files | positive | Run strip-logs.js --mode=staging, check a file NOT in config.json | All console.log calls removed |
| L-03 | Production mode strips everything | positive | Run strip-logs.js --mode=production | Zero console.log/warn/debug/error calls in any file |
| L-04 | Hygiene log uploaded to MinIO | positive | Run either mode, check MinIO bucket | Log file exists under logs/hygiene/ with correct timestamp key |
| L-05 | Idempotency — running twice gives same result | positive | Run strip-logs.js twice in same mode | File contents identical after second run, no duplicate removals |
| L-06 | Missing target directory | negative | Run with --target pointing to nonexistent path | Exit code 1, clear error message, no S3 upload attempted |
| L-07 | Invalid mode argument | negative | Run with --mode=invalid | Exit code 1, usage message printed |

## B. Deployment Script Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| D-01 | Private staging deploy succeeds | positive | ./deploy-private.sh staging with stack running | Exit 0, health check passes, log uploaded to S3 |
| D-02 | Fabrik staging deploy succeeds | positive | ./deploy-fabrik.sh staging with stack running | Exit 0, health check passes, log uploaded to S3 |
| D-03 | Deploy log written to correct S3 path | positive | Check MinIO after D-01 and D-02 | Logs exist under logs/deploy/private-staging-* and logs/deploy/fabrik-staging-* |
| D-04 | Deploy fails if health check fails | negative | Stop server container, run deploy script | Exit 1, error log written to S3 under same prefix |
| D-05 | Invalid environment argument | negative | ./deploy-private.sh invalid | Exit 1, usage message, no deploy attempted |
| D-06 | Production deploy uses production S3 path | positive | ./deploy-private.sh production | Log appears under private-production-* not private-staging-* |

## C. Snapshot Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| S-01 | Postgres snapshot created | positive | Run snapshot-postgres.sh with stack up | Exit 0, file exists in MinIO under snapshots/postgres/, size > 0 |
| S-02 | Postgres snapshot is valid SQL | positive | Download snapshot, gunzip, check content | File begins with valid pg_dump header |
| S-03 | Mongo snapshot created | positive | Run snapshot-mongo.sh with stack up | Exit 0, file exists in MinIO under snapshots/mongo/, size > 0 |
| S-04 | Snapshot fails gracefully if DB is down | negative | Stop postgres, run snapshot-postgres.sh | Exit 1, error printed, no corrupt file uploaded to S3 |
| S-05 | Snapshot filenames are unique per run | positive | Run snapshot script twice within same minute | Two distinct timestamped files in MinIO, no overwrite |

## D. MongoDB Health Check Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| M-01 | MongoDB healthy in /api/health | positive | GET /api/health with all services up | Response includes "mongo": "healthy" |
| M-02 | MongoDB unhealthy when stopped | negative | Stop mongo container, GET /api/health | Response includes "mongo": "unhealthy", overall status "degraded" — server does not crash |

## Reporting

Append Phase 2 results to `tests/RESULTS.md` under a new `## Phase 2` section. All script runs must show actual output — not placeholder text.
