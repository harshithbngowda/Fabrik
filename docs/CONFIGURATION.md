# Central Configuration Runbook (Phase 5)

This document provides a complete guide for IT administrators to manage configurations and scale the Fabrik DevOps deployment sandbox without directly editing source code files or `docker-compose.yml`.

---

## 1. Schema Reference for `config/sandbox.config.yaml`

| Section | Field | Description | Type / Allowed Values |
|---|---|---|---|
| **deployment** | `target` | Sets the deployment distribution target. | `private` or `fabrik` |
| | `environment` | Identifies deployment scope. | `staging` or `production` |
| **network** | `gateway_port` | Host port exposed for standard client and server access. | Integer (default: `8080`) |
| | `load_balancer_port` | Host port exposed by the Phase 4 load balancer upstream proxy. | Integer (default: `8081`) |
| | `gitea_port` | Host port for Gitea web interface. | Integer (default: `3030`) |
| | `woodpecker_port` | Host port for Woodpecker dashboard. | Integer (default: `8000`) |
| | `rtc_port` | Internal container port for WebSockets signaling. | Integer (default: `4001`) |
| **database** | `postgres.user` | PostgreSQL connection user name. | String (default: `fabrik`) |
| | `postgres.password` | PostgreSQL connection credentials password. | String |
| | `postgres.db` | Target schema database name. | String (default: `fabrik`) |
| | `mongo.user` | MongoDB connection user name. | String (default: `fabrik`) |
| | `mongo.password` | MongoDB connection password. | String |
| | `mongo.db` | MongoDB target database name. | String (default: `fabrikdb`) |
| **storage** | `bucket` | MinIO object storage target bucket. | String (default: `fabrik-sandbox`) |
| | `endpoint` | Core S3 service API address endpoint. | HTTP URL |
| | `access_key` | MinIO access key root credential. | String |
| | `secret_key` | MinIO secret key root credential. | String |
| **auth** | `jwt_secret` | Secret key used to sign and verify Fastify JWT tokens. | String (should be randomized in production) |
| | `jwt_expires_in` | Standard expiry duration format for generated JWT access tokens. | e.g. `15m`, `1h` |
| **scaling** | `server_replicas` | Number of running backend Fastify API server replicas. | Integer (default: `3`) |
| | `rtc_replicas` | Number of running RTC signaling WebSocket replicas. | Integer (default: `3`) |
| **ci_cd** | `gitea_secret` | Internal Gitea API system integration secret. | String |
| | `woodpecker_secret` | Shared agent-to-server secret for Woodpecker CI orchestration.| String |
| **log_hygiene**| `staging_keep_logs_in`| List of file paths relative to `client/` that are whitelisted from log-stripping. | Array of paths |

---

## 2. Deploying to a New Customer (Step-by-Step)

To initialize and deploy a fresh copy of the sandbox environment for a new client:

1. **Copy baseline configuration**:
   Edit the values in [`config/sandbox.config.yaml`](file:///d:/Fabrik/config/sandbox.config.yaml) to configure database credentials, ports, and JWT keys unique to this customer.

2. **Generate configuration output**:
   Run the setup script:
   ```bash
   node scripts/generate-env.js
   ```
   This validates the schema of the YAML file, creates the target `.env` file at the root, and registers the log hygiene keep list in `scripts/log-hygiene/config.json`.

3. **Spin up stack**:
   Launch the system using Docker Compose:
   ```bash
   docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d
   ```

---

## 3. Switching Between Private and Fabrik Cloud

To toggle targets without changing the default values saved in `sandbox.config.yaml`, pass the desired arguments directly to the generator command:

### Switch to Fabrik Cloud (Production):
```bash
node scripts/generate-env.js --target=fabrik --env=production
```

### Switch back to Private Cloud (Staging):
```bash
node scripts/generate-env.js --target=private --env=staging
```

After switching targets, apply changes by restarting the stack:
```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d
```

---

## 4. Scaling Replicas Dynamically

Replicas can be scaled up or down on-demand without editing files:
```bash
# Example: Scale server to 5 and RTC to 5 instances
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d --scale server=5 --scale rtc=5
```
To query the status of running replicas:
```bash
docker compose -f infra/docker-compose.yml ps
```
All traffic to scaled replicas is automatically distributed across their instances using the least-connections policy configured in the load balancer.
