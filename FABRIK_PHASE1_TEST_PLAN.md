# Fabrik DevOps — Phase 1 Test Plan

## Philosophy

Every test case has a positive and a negative counterpart, per the assignment's objective. Sanity tests prove correctness; performance tests establish baselines and confirm graceful behavior under load or failure. Pass criteria are explicit so results can be checked objectively by an evaluator (or by Antigravity itself while building).

This plan is companion to `FABRIK_PHASE1_ARCHITECTURE_SPEC.md` — implement against that spec's API surface (§7).

## A. Sanity Tests

### A.1 Auth & User Management

| ID | Case | Type | Steps | Expected | Pass Criteria |
|---|---|---|---|---|---|
| S-01 | Register valid user | positive | POST /api/auth/register, unique email + valid password | 201, user created | Response excludes password_hash; DB row exists |
| S-02 | Register duplicate email | negative | Repeat S-01's email | 409 | No second row created |
| S-03 | Register invalid input | negative | Malformed email or weak/short password | 400 | No row created |
| S-04 | Login, valid credentials | positive | Correct email + password | 200 + JWT | Token verifiable, expires per config |
| S-05 | Login, wrong password | negative | Correct email, wrong password | 401 | No token issued; generic error message |
| S-06 | Login, unknown email | negative | Nonexistent email | 401 | Same generic message as S-05 (no user enumeration) |
| S-07 | Change password, correct current password | positive | PUT /api/auth/password, authenticated | 200 | New password works next login; old one fails |
| S-08 | Change password, wrong current password | negative | Same, wrong current password | 403 | Password unchanged |
| S-09 | Change password, unauthenticated | negative | No/invalid JWT | 401 | — |
| S-10 | Delete own user, authenticated | positive | DELETE /api/auth/user | 200/204 | Row removed; subsequent login fails |
| S-11 | Delete user, unauthenticated | negative | No/invalid JWT | 401 | Row still exists |

### A.2 Health & Infra

| ID | Case | Type | Steps | Expected | Pass Criteria |
|---|---|---|---|---|---|
| H-01 | All services healthy | positive | GET /health (gateway), GET /api/health (server) | 200 | `status: healthy` on every component |
| H-02 | DB unreachable | negative (induced) | Stop `postgres`, hit /api/health | 200 | `status: unhealthy`/`degraded` with named failing dependency — not a crash, hang, or false-positive `healthy` |
| H-03 | Storage unreachable | negative (induced) | Stop `storage`, hit /api/health | 200 | Same principle as H-02, for storage |
| H-04 | Gateway routes API correctly | positive | GET /api/health via gateway | 200 | Matches a direct call to `server` |
| H-05 | Gateway rejects unknown route | negative | GET /api/does-not-exist | 404 | — |
| H-06 | Health-aggregator logs on interval | positive | Let aggregator run 3 cycles, including one during H-02 | 3 timestamped JSON entries in logs/health.log | Correctly reflects the state change to unhealthy and back |

### A.3 SSH

Run against **both** the client-side and server-side hosts, per the brief.

| ID | Case | Type | Steps | Expected |
|---|---|---|---|---|
| SSH-01 | Key-based login succeeds | positive | Connect with an authorized key | Session opens |
| SSH-02 | Password auth rejected | negative | Attempt password login | Connection refused |
| SSH-03 | Unknown key rejected | negative | Connect with a key not in authorized_keys | Connection refused |
| SSH-04 | Root login disabled | negative | Attempt root login (even with a valid key) | Refused unless explicitly allowed |

## B. Performance Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| P-01 | Auth endpoints under moderate concurrency | positive baseline | 50 concurrent register+login cycles (autocannon/k6) | p95 latency under an agreed threshold (document actual number; suggested starting target 300ms), 0% error rate |
| P-02 | Auth endpoints under stress | informational/negative | Ramp to 500 concurrent | Document the breaking point and failure mode — should degrade with proper error codes, not crash the process or corrupt data |
| P-03 | User-list fetch benchmark at scale | baseline for Phase 3 | Seed Postgres with 1k / 10k / 100k rows; measure fetch latency at each size | Document results honestly. **Phase 1 does not need to fix slow scaling, only measure and report it** — this directly feeds the Phase 3 objective in the brief |
| P-04 | Health-aggregator overhead | positive | Measure aggregator's own CPU/memory while polling | Stays within a documented low bound (supports the "low compute footprint" eval criterion) |
| P-05 | Recovery after DB outage | negative/recovery | Kill and restart `postgres` mid-test | Server returns 503s during the outage (never hangs); resumes normal responses within a documented recovery window once DB is back |

## Tooling

- `autocannon` or `k6` for HTTP load generation
- `Jest` + `Supertest` (or equivalent) for sanity/integration tests
- A small seeding script for the P-03 row counts

## Reporting

Each test run should produce `tests/RESULTS.md` containing: date, environment, pass/fail per case ID, and raw numbers for the performance cases. This is what satisfies the brief's "provide sanity and performance test cases with positive and negative results as a pass criteria" — results must be real numbers from an actual run, not placeholders.
