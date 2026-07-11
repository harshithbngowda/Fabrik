# Fabrik DevOps — Phase 4 & 5 Combined Spec

## PHASE 4 — Load Balancing (100 Concurrent Users)

### Goal
Design and implement load balancing independent of any cloud provider, for view and edit functions, supporting up to 100 concurrent users and up to 10 simultaneous RTC calls with 5-8 users each.

### Approach
Nginx upstream load balancer in front of multiple server replicas. No cloud provider dependency — runs entirely in Docker Compose.

### Changes to docker-compose.yml

Scale server to 3 replicas:
```yaml
server:
  deploy:
    replicas: 3
```

Add load balancer service:
```yaml
load-balancer:
  image: nginx:alpine
  volumes:
    - ./load-balancer/nginx.conf:/etc/nginx/nginx.conf:ro
  ports:
    - "8081:8081"
  networks:
    - fabrik-net
  depends_on:
    - server
  restart: unless-stopped
```

### load-balancer/nginx.conf
```nginx
upstream fabrik_servers {
    least_conn;
    server server:4000;
}

server {
    listen 8081;
    
    location /api/ {
        proxy_pass http://fabrik_servers;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    
    location /health {
        return 200 '{"status":"healthy","service":"load-balancer"}';
        add_header Content-Type application/json;
    }
}
```

### RTC scaling for 10 simultaneous calls
Scale RTC to 3 replicas:
```yaml
rtc:
  deploy:
    replicas: 3
```

Add RTC load balancer upstream to load-balancer/nginx.conf:
```nginx
upstream fabrik_rtc {
    least_conn;
    server rtc:4001;
}

location /rtc/ {
    proxy_pass http://fabrik_rtc;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

### docs/LOAD_BALANCER.md
Document:
- Architecture diagram (text-based)
- How to scale replicas up/down
- How least_conn works
- Why no cloud provider is needed
- How this supports 100 concurrent users
- How this supports 10 simultaneous RTC calls

---

## PHASE 5 — Central Configuration File

### Goal
IT administrators (internal or external) should be able to make configuration changes and deploy to different customers without touching internal files.

### Approach
A single `config/sandbox.config.yaml` that drives all environment-specific values. A Node.js script reads it and generates the appropriate `.env` file for each deployment target.

### config/sandbox.config.yaml structure
```yaml
# Fabrik Sandbox — Central Configuration
# Edit this file to configure deployments without touching internal code

deployment:
  target: private          # private | fabrik
  environment: staging     # staging | production

network:
  gateway_port: 8080
  load_balancer_port: 8081
  gitea_port: 3030
  woodpecker_port: 8000
  rtc_port: 4001

database:
  postgres:
    user: fabrik
    password: fabriksecret
    db: fabrikdb
  mongo:
    user: fabrik
    password: fabriksecret
    db: fabrikdb

storage:
  bucket: fabrik-sandbox
  endpoint: http://storage:9000
  access_key: minioadmin
  secret_key: minioadmin

auth:
  jwt_secret: change_me_in_production
  jwt_expires_in: 15m

scaling:
  server_replicas: 3
  rtc_replicas: 3

ci_cd:
  gitea_secret: changeme
  woodpecker_secret: changeme

log_hygiene:
  staging_keep_logs_in:
    - src/App.tsx
    - src/main.tsx
```

### scripts/generate-env.js
Node.js script that:
1. Reads `config/sandbox.config.yaml`
2. Validates required fields are present
3. Writes a `.env` file based on the config values
4. Prints a summary of what was written
5. Exits 1 if any required field is missing

Usage:
```bash
node scripts/generate-env.js
# or for a specific target:
node scripts/generate-env.js --target=fabrik --env=production
```

### docs/CONFIGURATION.md
Document:
- Every field in sandbox.config.yaml with description and allowed values
- How to deploy to a new customer (step by step)
- How to switch between private and Fabrik cloud
- How to change scaling without touching docker-compose.yml directly

## Out of Scope
- TLS/HTTPS termination
- External DNS
- Kubernetes
- Media relay for RTC
