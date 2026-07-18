# Fabrik DevOps Sandbox — Interview Live Demo Guide

This guide is your master step-by-step runbook for the call. It tells you exactly what to do, what command to copy-paste, what to open in the browser, what to say, where the files are located, and what the technical terms mean.

---

## What This Project Actually Is (In Simple Terms)

Imagine we are building a collaborative web application (similar to Figma, Slack, or Zoom) called **Fabrik**. 
It allows users to:
1. **Register and log in** using an email and password.
2. **View and interact with a spinning 3D cube model** (moving the camera, dragging to rotate, and zooming in/out).
3. **Connect to real-time chat rooms** to coordinate with other users in the same room.

My job as the **DevOps Engineer** was to build the **under-the-hood infrastructure** that makes this website run, scale, backup, and update automatically.

To do this, I set up **7 backend programs** running in the background:
*   **Website Server**: Sends the pages, text, and 3D graphics to the user's web browser.
*   **Password Checker**: Checks credentials and generates secure login session keys (JWT tokens).
*   **User List (PostgreSQL)**: A digital database table storing registered usernames and passwords.
*   **Log Book (MongoDB)**: A digital notebook recording server history and errors.
*   **Storage Cloud (MinIO)**: A virtual hard drive storing database backups.
*   **Chat Manager (RTC WebSocket Server)**: Connects users inside real-time chat rooms.
*   **Traffic Cop (Load Balancer)**: Distributes user traffic across multiple server copies so the site doesn't crash under load.

### Key Infrastructure Features I Engineered:
1.  **Container Isolation (Docker)**: Bundled all 7 programs into Docker containers so they can start on any computer with a single command.
2.  **High Availability Scaling**: Scaled the backend servers and WebSocket chat managers to 3 copies (replicas) each and placed Nginx in front to distribute requests.
3.  **Database Speed Optimization**: Fixed a lag issue on the User List database, bringing query search times down from 1.4 seconds (1381ms) to **5 milliseconds** using indexing and keyset cursor pagination.
4.  **Automatic Backup Snapshots**: Wrote scripts that automatically extract database backups, zip them, and upload them securely to our private cloud storage.
5.  **Private CI/CD Pipeline**: Set up a self-hosted Git server (Gitea) and automatic build engine (Woodpecker CI) that tests and deploys code changes on every push.
6.  **Central Admin Controller**: Created a single YAML file (`sandbox.config.yaml`) allowing admins to change ports or passwords dynamically without editing source code files.

---

## Preparation (Step 0)

1.  **Open Docker Desktop** on your computer. Make sure it is running.
2.  **Open Windows PowerShell** and navigate to your project directory:
    ```powershell
    cd D:\Fabrik
    ```

---

## Step 1: Show the Central Config Dial

### What to do:
Type this command in PowerShell and press Enter:
```powershell
node scripts/generate-env.js --target=private --env=staging
```

### What you see on screen (Expected Output):
```
=== Configuration Summary ===
Target:      private
Environment: staging
Gateway:     8080
Replicas:    Server=3, RTC=3
=============================

✅ Successfully generated .env file at D:\Fabrik\.env
✅ Successfully synced scripts/log-hygiene/config.json
```

### What to explain to the interviewer:
> "To prevent administrators from having to modify code to change settings, I created a central configuration file `config/sandbox.config.yaml`.
> 
> I wrote this `generate-env.js` script to parse that YAML file, check that all required variables are present, and generate the `.env` file dynamically. We can easily switch target settings using command-line flags."

### File Locations:
*   **Central Config YAML**: [`config/sandbox.config.yaml`](file:///d:/Fabrik/config/sandbox.config.yaml) — The configuration master file.
*   **Generator Script**: [`scripts/generate-env.js`](file:///d:/Fabrik/scripts/generate-env.js) — The Node.js code that parses the YAML and writes environment files.
*   **Generated Env File**: [`.env`](file:///d:/Fabrik/.env) — The system environment variables loaded by Docker.
*   **Scrubbing Keep-List**: [`scripts/log-hygiene/config.json`](file:///d:/Fabrik/scripts/log-hygiene/config.json) — The log whitelist sync target.

### Technical Terms Explained:
*   **YAML**: A human-readable text format used for writing configuration files. (YAML stands for "YAML Ain't Markup Language").
*   **Environment Variables (`.env`)**: Variables passed to programs at startup that configure settings like passwords, hostnames, and ports without editing code.

---

## Step 2: Start the Containers (Replicas & Load Balancer)

### What to do:
Type this command in PowerShell and press Enter:
```powershell
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d
```

### What you see on screen (Expected Output):
```
[+] up 16/16
 ✔ Container infra-server-1            Running
 ✔ Container infra-server-2            Running
 ✔ Container infra-server-3            Running
 ✔ Container infra-load-balancer-1     Running
 ...
```

### What to explain to the interviewer:
> "I am booting up the entire system inside Docker. Using the configuration files, I scaled the backend API server and the RTC WebSocket server to **3 replicas each**. 
> 
> I also spun up an Nginx load balancer to sit in front of them to distribute user traffic evenly."

### File Locations:
*   **Docker Compose Configuration**: [`infra/docker-compose.yml`](file:///d:/Fabrik/infra/docker-compose.yml) — Outlines our services, dependencies, and replica sizes.
*   **Local Developer Override**: [`infra/docker-compose.override.yml`](file:///d:/Fabrik/infra/docker-compose.override.yml) — Exposes ports (like Postgres 5432) to your host machine.

### Technical Terms Explained:
*   **Docker Container**: A lightweight box containing a program and all its dependencies, running in isolation on a computer.
*   **Replica**: An identical copy of a running container. Running 3 replicas of the server means 3 servers are running simultaneously to share the workload.
*   **Bridge Network (`fabrik-net`)**: A private virtual network inside Docker that allows containers to talk to each other but blocks external traffic.

---

## Step 3: Show the 3D Frontend Canvas

### What to do:
1.  Open your web browser (Chrome/Edge).
2.  Go to this URL: `http://localhost:8080`
3.  Drag your mouse on the screen and scroll.

### What you see on screen (Expected Output):
*   A dark interface with a floating 3D blue cube spinning slowly. Dragging rotates the viewpoint, and scrolling zooms.

### What to explain to the interviewer:
> "This is the frontend portal served through our Nginx gateway. The interactive viewport is rendered in 3D using React Three Fiber.
> 
> The login and registrations are handled securely on the backend as REST APIs, which I will demonstrate next."

### File Locations:
*   **Frontend Main App View**: [`client/src/App.tsx`](file:///d:/Fabrik/client/src/App.tsx) — Contains the React Three Fiber 3D cube and Orbit controls code.
*   **Nginx Gateway Server Config**: [`gateway/nginx.conf`](file:///d:/Fabrik/gateway/nginx.conf) — Directs traffic on port `8080` to the client.

### Technical Terms Explained:
*   **React Three Fiber (R3F)**: A React framework for building 3D graphics in the web browser using WebGL.
*   **Reverse Proxy / Gateway**: A proxy server (like Nginx) that sits in front of backend servers and forwards client requests to them.

---

## Step 4: Show the System Health Page

### What to do:
In your browser, open a new tab and go to:
`http://localhost:8080/api/health`

### What you see on screen (Expected Output):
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

### What to explain to the interviewer:
> "This is our backend health aggregator. It dynamically pings the SQL database, MongoDB logs, MinIO storage, and our WebSockets hub inside the container network to verify that the entire system is fully connected and healthy."

### File Locations:
*   **Server Entrypoint & Health Route**: [`server/src/index.ts`](file:///d:/Fabrik/server/src/index.ts) — The code starting the Fastify server and handling the `/api/health` request.
*   **RTC Health Probe**: [`server/src/modules/health/rtc-health.ts`](file:///d:/Fabrik/server/src/modules/health/rtc-health.ts) — Code containing the HTTP health ping request to the RTC service.

### Technical Terms Explained:
*   **Dependency Probe**: A health check mechanism where one server makes a call to another service to verify it is responsive.
*   **JSON**: A standard text format for structuring database-like objects. (JSON stands for "JavaScript Object Notation").

---

## Step 5: Demo User Registration & Login

### What to do:
Copy-paste this registration command into PowerShell and press Enter:
```powershell
curl.exe -X POST http://localhost:8080/api/auth/register -H "Content-Type: application/json" -d '{\"email\": \"demo@fabrik.com\", \"password\": \"supersecretpassword\"}'
```
Next, copy-paste this login command and press Enter:
```powershell
curl.exe -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" -d '{\"email\": \"demo@fabrik.com\", \"password\": \"supersecretpassword\"}'
```

### What you see on screen (Expected Output):
*   **Registration**: Returns user JSON with `id` and `created_at` timestamp.
*   **Login**: Returns `{"token":"ey..."}` (a JWT access token).

### What to explain to the interviewer:
> "These are the core REST API endpoints. The registration script hashes the password securely using bcrypt and saves the user in PostgreSQL. The login endpoint verifies the credentials and returns a signed JSON Web Token (JWT) for secure session authentication."

### File Locations:
*   **Auth Routes Code**: [`server/src/modules/auth/auth.routes.ts`](file:///d:/Fabrik/server/src/modules/auth/auth.routes.ts) — Defines the login/register API endpoints.
*   **Auth Services Code**: [`server/src/modules/auth/auth.service.ts`](file:///d:/Fabrik/server/src/modules/auth/auth.service.ts) — Contains password hashing (bcrypt) and validation logic.

### Technical Terms Explained:
*   **REST API**: A standard web design architecture style for exchanging information using HTTP commands (like `GET` or `POST`).
*   **Bcrypt**: A industry-standard cryptographic hashing algorithm used to securely store passwords.
*   **JSON Web Token (JWT)**: A cryptographically signed token string representing a user session, preventing tampering.

---

## Step 6: Show the 5ms Database Speed Check (Pagination)

### What to do:
In PowerShell, run this benchmark script:
```powershell
node tests/performance/pg-pagination-bench.js
```

### What you see on screen (Expected Output):
```
=== Phase 3 — Postgres Optimization Tests ===
P3-03: last page null cursor = ✅ (next_cursor=null)
...
=== Summary ===
P3-06: 1k rows avg  → 7ms
P3-07: 10k rows avg → 7ms
P3-08: 100k rows avg → 6ms
```

### What to explain to the interviewer:
> "Originally, fetching large user lists caused a table scan, taking over 1.4 seconds. 
> 
> To optimize this, I created an index on creation time (`created_at DESC`) and implemented keyset pagination. Instead of skipping rows with offset—which is slow—the backend uses a unique cursor bookmark (`created_at, id`). This allows PostgreSQL to jump directly to the target record in O(log N) time. The average search query latency dropped to **6 milliseconds** at 100,000 rows."

### File Locations:
*   **SQL Migration (Index)**: [`server/src/db/migrations/002_add_indexes.sql`](file:///d:/Fabrik/server/src/db/migrations/002_add_indexes.sql) — Contains the `CREATE INDEX` queries.
*   **Database Query Logic**: [`server/src/modules/users/users.service.ts`](file:///d:/Fabrik/server/src/modules/users/users.service.ts) — Implements keyset pagination.
*   **Benchmark Script**: [`tests/performance/pg-pagination-bench.js`](file:///d:/Fabrik/tests/performance/pg-pagination-bench.js) — Seeds data and checks speed.

### Technical Terms Explained:
*   **Database Index**: A quick lookup structure inside the database that allows it to find sorted items without reading every row.
*   **Full-Table Scan**: A slow lookup method where the database reads every single row on disk to find matches.
*   **Keyset Pagination / Cursor**: Fetching records relative to a specific reference point (the "cursor"), keeping queries fast at scale.

---

## Step 7: Prove the RTC WebSockets Room Sync works

### What to do:
In PowerShell, run the WebSockets test suite:
```powershell
node tests/rtc/rtc-tests.js
```

### What you see on screen (Expected Output):
```
=== Phase 3 — RTC Service Tests (R-01 through R-10) ===
...
=== Summary: 20 passed, 0 failed ===
```

### What to explain to the interviewer:
> "This custom WebSocket server handles room-based coordination. 
> 
> In this test, we verify that multiple clients can join rooms, broadcast payloads, route direct signaling packets, and handle disconnect cleanups automatically.
> 
> Because we scaled the service to 3 replicas behind Nginx, I configured Nginx with the `ip_hash` balancing policy. This guarantees that clients coming from the same IP are routed to the same backend process so that they can communicate in the same chat room, while still load balancing different user groups."

### File Locations:
*   **WebSocket Server Code**: [`rtc/src/index.ts`](file:///d:/Fabrik/rtc/src/index.ts) — Manages connections, rooms, messages, and cleanup.
*   **RTC Test Runner**: [`tests/rtc/rtc-tests.js`](file:///d:/Fabrik/tests/rtc/rtc-tests.js) — Asserts room communication correctness.
*   **Load Balancer Configuration**: [`load-balancer/nginx.conf`](file:///d:/Fabrik/load-balancer/nginx.conf) — Implements `ip_hash` for port `4001`.

### Technical Terms Explained:
*   **WebSockets**: A persistent two-way communication channel between a client browser and a server.
*   **IP Hashing (`ip_hash`)**: A load balancing policy where Nginx hashes the client's IP to select the replica container, guaranteeing sticky sessions for clients.

---

## Step 8: Show the Concurrency Load Test

### What to do:
In PowerShell, run this load test script:
```powershell
node tests/concurrency-test.js
```

### What you see on screen (Expected Output):
```
Firing 100 concurrent requests to http://localhost:8081/api/health...

--- Concurrency Test Results ---
Total Requests: 100
Successes (200 OK): 100
Failures: 0
✅ All 100 concurrent requests returned HTTP 200 OK.
```

### What to explain to the interviewer:
> "This script sends 100 HTTP requests to the load balancer at port `8081` at the exact same instant. 
> 
> The Nginx load balancer uses a least-connections (`least_conn`) distribution algorithm to balance these requests across our 3 backend replicas. All 100 requests returned 200 OK successfully, demonstrating system stability under load."

### File Locations:
*   **Concurrency Test Script**: [`tests/concurrency-test.js`](file:///d:/Fabrik/tests/concurrency-test.js) — Fires concurrent calls using the standard Node.js `http` module.
*   **Nginx Upstream Configurations**: [`load-balancer/nginx.conf`](file:///d:/Fabrik/load-balancer/nginx.conf) — Maps `least_conn` on port `8081`.

### Technical Terms Explained:
*   **Least Connections (`least_conn`)**: An algorithm that forwards new requests to the server container with the lowest number of active connections.
*   **Concurrency**: Multiple operations happening at the exact same instant.

---

## Step 9: Show Backups Work (Postgres Snapshots)

### What to do:
In PowerShell, run the backup script:
```powershell
& "C:\Program Files\Git\bin\bash.exe" scripts/snapshots/snapshot-postgres.sh
```

### What you see on screen (Expected Output):
```
Creating Postgres database snapshot...
pg_dump successfully completed.
Database snapshot compressed and uploaded to MinIO s3 bucket: snapshots/postgres/postgres-...sql.gz
Cleanup of temporary files completed.
```

### What to explain to the interviewer:
> "This is my automated backup runner. It triggers a PostgreSQL database dump using `pg_dump`, compresses the SQL file using gzip, and uploads it securely to our MinIO S3 bucket under the `snapshots/postgres/` key using a unique UTC timestamp."

### File Locations:
*   **Postgres Backup Script**: [`scripts/snapshots/snapshot-postgres.sh`](file:///d:/Fabrik/scripts/snapshots/snapshot-postgres.sh) — Dumps, zips, and uploads Postgres.
*   **MongoDB Backup Script**: [`scripts/snapshots/snapshot-mongo.sh`](file:///d:/Fabrik/scripts/snapshots/snapshot-mongo.sh) — Archives and uploads MongoDB logs.

### Technical Terms Explained:
*   **Database Dump**: Exporting the complete databases records and table definitions into an SQL script file.
*   **Object Storage (S3)**: Highly scalable cloud storage for files, accessed via APIs (MinIO is our local equivalent).

---

## Step 10: Show Server Resiliency (Crash Demo)

### What to do:
1.  Verify the website health page is active by opening it in your browser: `http://localhost:8080/api/health`.
2.  Open PowerShell and crash (stop) the first backend server copy:
    ```powershell
    docker stop infra-server-1
    ```
3.  Go back to your browser tab at `http://localhost:8080/api/health` and **refresh the page**. (It still loads instantly and shows `"status": "healthy"`!).
4.  Now, simulate a **complete outage** by stopping the other two copies in PowerShell:
    ```powershell
    docker stop infra-server-2 infra-server-3
    ```
5.  Go to your browser tab and **refresh the page**. 

### What you see on screen (Expected Output):
*   **After Step 2 (1 Server Stopped)**: The health page returns HTTP 200 OK instantly.
*   **After Step 4 (All Servers Stopped)**: The page fails with a **502 Bad Gateway** error from Nginx.

### What to explain to the interviewer:
> "Because we scaled the API server to **3 replicas**, the system has built-in redundancy. 
> 
> When I crashed `infra-server-1`, the Nginx load balancer instantly detected it was offline and redirected all incoming traffic to `infra-server-2` and `infra-server-3`. The user experienced zero slowdown or downtime.
> 
> Once I shut down all three, the service went offline and Nginx returned a 502 Bad Gateway. 
> 
> I will now restore the services back to normal."

### How to restore them back to normal:
Run this command in PowerShell to boot the crashed servers back up:
```powershell
docker start infra-server-1 infra-server-2 infra-server-3
```
*(Refresh `http://localhost:8080/api/health` again, and the system is fully healthy and active!)*

### Technical Terms Explained:
*   **Fault Tolerance**: The ability of a system to continue operating properly in the event of the failure of some of its components.
*   **502 Bad Gateway**: An HTTP error indicating that the proxy server (Nginx) tried to connect to a backend server (Fastify) but received no response because the backend was offline.

---

## Visual GUI Demo Steps (For Non-Technical Reviewers)

Use these steps to walk a non-technical manager through the visual user interfaces of the project.

### 1. Show the Interactive 3D Cube
*   **URL**: `http://localhost:8080`
*   **What to do**: Click and drag on the screen, and scroll to zoom.
*   **What to say**: *"This is our main interactive client. Instead of a flat website, we built an animated 3D viewer. It is rendered directly in the browser and hosted inside a Docker container."*

### 2. Show the Database Backup Files in the Cloud Storage Vault (MinIO)
*   **URL**: `http://localhost:9001`
*   **What to do**: 
    1. Log in with Username: `minioadmin` and Password: `minioadmin_secret`.
    2. Click on **Object Browser** on the left menu.
    3. Click on the **`fabrik-sandbox`** bucket.
    4. Click into the **`snapshots/`** folder, then **`postgres/`**.
*   **What to say**: *"This is our local cloud storage console. When I ran the backup script in the terminal, the system automatically generated this database file, compressed it, and uploaded it here. It proves our disaster-recovery mechanism works visually."*

### 3. Show the Self-Hosted Git Center (Gitea)
*   **URL**: `http://localhost:3030`
*   **What to do**: Click around the repository files and commit history.
*   **What to say**: *"This is our private Git portal, similar to a local version of GitHub. It allows the development team to push updates and manage version control in an isolated sandbox environment."*

### 4. Show the CI/CD Automation Center (Woodpecker)
*   **URL**: `http://localhost:8000`
*   **What to do**: Show the pipeline build logs and passing green runs.
*   **What to say**: *"This is our automation dashboard, similar to GitHub Actions. Every time code is updated, this dashboard automatically triggers to test the code, scrub logs, and rebuild our load-balanced Docker instances."*

---

## Master Interview Q&A Cheat Sheet (Copy-Paste Answers)

### Q1: "Did you build all of this project yourself?"
*   **Answer**: "Yes. The core frontend canvas and backend layout were provided as templates, but I engineered the entire DevOps infrastructure. I containerized the services, optimized Postgres listing speeds, developed the room-based WebSockets server, configured the load balancers, set up the CI/CD pipeline, and wrote the shell backup and environment generation scripts."

### Q2: "What is the difference between PostgreSQL and MongoDB, and why did you use both?"
*   **Answer**: "PostgreSQL is a relational database. I used it for structured user profiles (emails and password hashes) because it enforces schema strictness and supports indexing for fast page list lookups. MongoDB is a document-store database. I used it to store logs and server history files because logs are unstructured, write-heavy, and don't require relational tables."

### Q3: "What is Nginx, and what roles does it play in this project?"
*   **Answer**: "Nginx is used in two places. First, as a Gateway on port `8080` to act as the public security front-door. Second, as a Load Balancer on port `8081` configured with upstream pools. It distributes traffic to our scaled replicas using Least Connections (`least_conn`) for HTTP traffic and IP Hashing (`ip_hash`) for RTC WebSocket sessions."

### Q4: "How does the CI/CD pipeline deploy updates?"
*   **Answer**: "I set up Gitea as a local git repository and Woodpecker CI as the runner. When code is pushed, the staging pipeline triggers: it runs the log hygiene script to scrub logging statements, runs security and build checks, builds the Docker images, runs integration tests, and then triggers the deployment shell scripts to refresh the active containers."
