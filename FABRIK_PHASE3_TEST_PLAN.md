# Fabrik DevOps — Phase 3 Test Plan

## A. CI/CD Pipeline Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| C-01 | Gitea web UI accessible | positive | Open http://localhost:3030 | Login page loads |
| C-02 | Woodpecker web UI accessible | positive | Open http://localhost:8000 | Dashboard loads |
| C-03 | Staging pipeline definition valid | positive | woodpecker lint .woodpecker/pipeline-staging.yml | No errors |
| C-04 | Production pipeline definition valid | positive | woodpecker lint .woodpecker/pipeline-production.yml | No errors |
| C-05 | Pipeline fails on test failure | negative | Introduce a failing test, trigger pipeline | Pipeline exits with failure status, does not deploy |

## B. Postgres Optimization Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| P3-01 | Paginated endpoint returns correct page size | positive | GET /api/users?limit=10 with 100 users seeded | Returns exactly 10 users, next_cursor present |
| P3-02 | Cursor pagination returns next page | positive | Use next_cursor from P3-01 to fetch next page | Returns next 10 users, no duplicates |
| P3-03 | Last page returns null cursor | positive | Paginate to end of list | next_cursor is null |
| P3-04 | Limit exceeding max is clamped | negative | GET /api/users?limit=999 | Returns max 200 results, no error |
| P3-05 | Invalid cursor returns 400 | negative | GET /api/users?cursor=notauuid | 400 response |
| P3-06 | Performance — 1k rows, one page | positive | Fetch limit=50 from 1k-row table | Under 100ms |
| P3-07 | Performance — 10k rows, one page | positive | Fetch limit=50 from 10k-row table | Under 100ms |
| P3-08 | Performance — 100k rows, one page | positive | Fetch limit=50 from 100k-row table | Under 100ms |

## C. RTC Service Tests

| ID | Case | Type | Steps | Pass Criteria |
|---|---|---|---|---|
| R-01 | RTC health endpoint | positive | GET http://localhost:4001/health | 200, status healthy |
| R-02 | RTC visible in /api/health | positive | GET /api/health | rtc: healthy in dependencies |
| R-03 | Client can join a room | positive | Connect via WebSocket, send join message | Receive joined response with members list |
| R-04 | Second client sees member_joined event | positive | Two clients connect, second joins room | First client receives member_joined |
| R-05 | Signal routed to correct recipient | positive | Client A sends signal to Client B | Only Client B receives it, not others |
| R-06 | Broadcast reaches all room members | positive | Client sends broadcast | All other room members receive it |
| R-07 | Member_left on disconnect | positive | Client disconnects abruptly | Other members receive member_left |
| R-08 | RTC unhealthy when stopped | negative | Stop rtc container, GET /api/health | rtc: unhealthy, status degraded — server does not crash |
| R-09 | Join nonexistent room creates it | positive | Join a room ID that doesn't exist | Room created, joined response with empty members |
| R-10 | Signal to nonexistent user | negative | Send signal to unknown user_id | Server returns error message to sender, does not crash |

## Reporting
Append Phase 3 results to tests/RESULTS.md under a new ## Phase 3 section.
Performance numbers for P3-06 through P3-08 must be actual measured values.
