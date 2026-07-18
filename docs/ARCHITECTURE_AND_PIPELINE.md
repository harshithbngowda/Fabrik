# Fabrik DevOps Sandbox — Architecture & Pipeline Blueprint

This document explains the complete software architecture, automated CI/CD pipeline, and technical tools used in the Fabrik project in simple, easy-to-understand terms.

---

## 1. System Architecture (How Traffic Flows)

Here is a visual map of how a client (user's browser) talks to the backend services.

```
                   [ USER'S BROWSER ]
                           │
       ┌───────────────────┴───────────────────┐
       │ (Port 8080)                           │ (Port 8081)
       ▼                                       ▼
┌──────────────┐                       ┌──────────────┐
│ Nginx Gateway│                       │ Nginx Load   │
│  (Frontend)  │                       │   Balancer   │
└──────┬───────┘                       └──────┬───────┘
       │                                      │
       ▼                               ┌──────┴──────┐
┌──────────────┐            (HTTP API) ▼             ▼ (WebSocket RTC)
│ Client App   │                  ┌──────────┐   ┌──────────┐
│ (Vite/React) │                  │ Server-1 │   │  RTC-1   │
└──────────────┘                  │ Server-2 │   │  RTC-2   │
                                  │ Server-3 │   │  RTC-3   │
                                  └────┬─────┘   └────┬─────┘
                                       │              │
                   ┌───────────────────┼──────────────┘
             (SQL) ▼             (Log) ▼        (S3) ▼
             ┌──────────┐        ┌──────────┐   ┌──────────┐
             │PostgreSQL│        │ MongoDB  │   │  MinIO   │
             │ Database │        │ Database │   │ Storage  │
             └──────────┘        └──────────┘   └──────────┘
```

### The Workflow:
1.  **Static Files (Port 8080)**: When a user visits the app, the **Nginx Gateway** serves the static HTML/3D JavaScript files from the **Client App**.
2.  **API Requests (Port 8081)**: Standard website actions (like logging in, registering, or viewing user pages) are routed to the **Nginx Load Balancer** which distributes the requests across **3 copies of the Fastify API Server**.
3.  **Real-Time Chats (Port 8081)**: When a user joins a chat room, their browser opens a persistent **WebSocket tunnel**. The Load Balancer routes this tunnel to one of the **3 copies of the RTC WebSockets Server**.
4.  **Database Storage**:
    *   API servers save user data directly into **PostgreSQL**.
    *   API and RTC servers save log files directly into **MongoDB**.
    *   Database backup archives are uploaded directly to the local **MinIO S3 Storage**.

---

## 2. CI/CD Pipeline (How Updates are Deployed)

CI/CD stands for **Continuous Integration / Continuous Deployment**. It is the automated assembly line that builds, tests, cleans, and deploys our code whenever we make changes.

Here is the exact step-by-step pipeline workflow:

```
[ Code Change Made ] ──► [ git push gitea ] ──► [ Webhook Alert ] ──► [ Woodpecker CI ]
                                                                             │
                                                                             ▼
                                                                  [ 1. Log Hygiene Check ]
                                                                             │
                                                                             ▼
                                                                  [ 2. Build Verification ]
                                                                             │
                                                                             ▼
                                                                  [ 3. Runs Unit Tests ]
                                                                             │
                                                                             ▼
                                                                  [ 4. Auto-Deploy Containers ]
```

### Chronological Step-by-Step Flow:
1.  **Code Commit**: A programmer edits files in their local directory (`d:\Fabrik`) and runs `git push gitea main`.
2.  **Webhook Trigger**: Our self-hosted Git repository (**Gitea**) receives the code and immediately alerts our builder (**Woodpecker CI**) via a digital signal called a webhook.
3.  **Clean Code Check (Log Hygiene)**: Woodpecker boots up a temporary testing container and runs our script `strip-logs.js`. This script automatically scans all Javascript files and deletes print statements like `console.log` to make sure we don't leak sensitive passwords or system details in production.
4.  **Testing**: Woodpecker compiles the TypeScript code and runs the test suites (`tests/performance` and `tests/rtc`). If a test fails, the build stops, alerts the developer, and prevents the broken code from going live.
5.  **Docker Build**: If all tests pass, Woodpecker builds new Docker images from the source files using our two-stage `Dockerfile` configurations.
6.  **Auto-Deploy**: Woodpecker runs the script `deploy-fabrik.sh`, which triggers Docker Compose to recreate the server and RTC containers, rolling out the changes live to users with zero downtime.

---

## 3. Tool-by-Tool Directory & File Registry

This registry connects the concepts to the exact files on your hard drive.

### 1. The Gateway & Load Balancer (Nginx)
*   **What it does**: Directs incoming requests to the correct services and handles WebSockets.
*   **File Locations**:
    *   [`gateway/nginx-local.conf`](file:///d:/Fabrik/gateway/nginx-local.conf) — The gateway server configurations.
    *   [`load-balancer/nginx.conf`](file:///d:/Fabrik/load-balancer/nginx.conf) — The load balancer settings implementing the `least_conn` and `ip_hash` balancing rules.

### 2. The Client Frontend (Vite & React)
*   **What it does**: The browser user interface displaying the 3D rotating graphics.
*   **File Locations**:
    *   [`client/src/App.tsx`](file:///d:/Fabrik/client/src/App.tsx) — Main entry point containing the 3D floating canvas and view controls.
    *   [`client/Dockerfile`](file:///d:/Fabrik/client/Dockerfile) — The Docker configuration telling Docker how to compile the React code into static HTML files.

### 3. The API Server (Fastify & Node.js)
*   **What it does**: The main engine of the app, handling password encryption, health probes, and database requests.
*   **File Locations**:
    *   [`server/src/index.ts`](file:///d:/Fabrik/server/src/index.ts) — The startup code that boots the backend Fastify API.
    *   [`server/src/modules/health/`](file:///d:/Fabrik/server/src/modules/health/) — The health ping directories checking Postgres, Mongo, and RTC statuses.

### 4. The Relational Database (PostgreSQL)
*   **What it does**: Stores user accounts in structured tables.
*   **File Locations**:
    *   [`server/src/db/migrations/001_create_users_table.sql`](file:///d:/Fabrik/server/src/db/migrations/001_create_users_table.sql) — Sets up the columns for user registrations.
    *   [`server/src/db/migrations/002_add_indexes.sql`](file:///d:/Fabrik/server/src/db/migrations/002_add_indexes.sql) — Adds the optimization index (`idx_users_created_at`) which dropped latency to **5ms**.

### 5. The Real-Time Chat Server (RTC WebSockets)
*   **What it does**: Coordinates real-time users joining, leaving, and signaling inside collaborative chat rooms.
*   **File Locations**:
    *   [`rtc/src/index.ts`](file:///d:/Fabrik/rtc/src/index.ts) — The WebSocket logic managing room maps and connection cleanup events.
    *   [`rtc/Dockerfile`](file:///d:/Fabrik/rtc/Dockerfile) — Standard two-stage lightweight compile recipe for the TypeScript code.

### 6. The Automation Runner (Woodpecker CI)
*   **What it does**: Runs the build, tests, log scrubbing, and container deployments automatically.
*   **File Locations**:
    *   [`.woodpecker/pipeline-staging.yml`](file:///d:/Fabrik/.woodpecker/pipeline-staging.yml) — Automation rules for staging deployment.
    *   [`.woodpecker/pipeline-production.yml`](file:///d:/Fabrik/.woodpecker/pipeline-production.yml) — Production pipeline specifications.

### 7. Scripts (Backup & Maintenance)
*   **What they do**: Automate file cleanups, configure environment keys, and execute S3 backups.
*   **File Locations**:
    *   [`scripts/generate-env.js`](file:///d:/Fabrik/scripts/generate-env.js) — Converts YAML parameters to system `.env` configs.
    *   [`scripts/log-hygiene/strip-logs.js`](file:///d:/Fabrik/scripts/log-hygiene/strip-logs.js) — Automatically scrubs sensitive log entries from the code.
    *   [`scripts/snapshots/snapshot-postgres.sh`](file:///d:/Fabrik/scripts/snapshots/snapshot-postgres.sh) — Executes PostgreSQL data exports and uploads to S3.
