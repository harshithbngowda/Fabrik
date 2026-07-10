# Architecture & Data Flow

This document details the system design, network routing, and data flow topologies for Fabrik's Phase 1 sandbox deployment.

---

## 1. System Topology

Below is the conceptual layout of the 6 core components and their network communication boundaries:

```mermaid
graph TD
    User([User Browser]) -->|HTTP Port 8080| Gateway[Nginx Gateway Ingress]
    
    subgraph Gateway Routing
        Gateway -->|/| ClientSvc[Nginx Static Client]
        Gateway -->|/health| GatewayHealth[Local health JSON stub]
        Gateway -->|/api/*| ServerSvc[Fastify API Backend]
    end

    subgraph Backend Core
        ServerSvc -->|TCP 5432| Postgres[(Postgres Database)]
        ServerSvc -->|API 9000| Storage[(MinIO S3 Storage)]
    end

    subgraph Monitoring Daemon
        Aggregator[Health Aggregator] -.->|HTTP Poll /health| Gateway
        Aggregator -.->|HTTP Poll /health| ClientSvc
        Aggregator -.->|HTTP Poll /api/health| ServerSvc
        Aggregator -.->|TCP Connect 5432| Postgres
        Aggregator -.->|S3 Ping 9000| Storage
        Aggregator -->|Append JSON Lines| HealthLog[(logs/health.log)]
    end

    style Gateway fill:#2b303c,stroke:#4a90e2,stroke-width:2px,color:#fff
    style ServerSvc fill:#2c3e50,stroke:#2ecc71,stroke-width:2px,color:#fff
    style Postgres fill:#34495e,stroke:#9b59b6,stroke-width:2px,color:#fff
    style Storage fill:#34495e,stroke:#e67e22,stroke-width:2px,color:#fff
    style Aggregator fill:#7f8c8d,stroke:#f1c40f,stroke-width:2px,color:#fff
```

---

## 2. Ingress & Routing Specifications

1. **Ingress Port (`8080`)**:
   - The Gateway binds to `8080` (or `GATEWAY_PORT` in env). All traffic from clients must enter here.
2. **Client Assets**:
   - Routed at the root `/`. Serves HTML/JS static files from the `client/public` folder.
3. **API Namespace `/api/auth`**:
   - Routed to the Fastify server backend (internal port `4000`). Registers, logs in, deletes, and alters user records.
4. **Isolated Ports (Postgres `5432` & MinIO Web Console `9001`)**:
   - Blocked from external exposure by default in production. Only mapped to the host loopback in `docker-compose.override.yml` for development debugging.

---

## 3. Data Flow Diagrams

### User Registration & Login Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Client Browser
    participant Gateway as Nginx Gateway
    participant Server as Fastify API Server
    participant DB as Postgres Database

    User->>Gateway: POST /api/auth/register (Credentials)
    Gateway->>Server: Forward request
    Server->>Server: Validate format (Email, Password length >= 8)
    Server->>Server: Hash password (Bcrypt)
    Server->>DB: INSERT INTO users (email, password_hash)
    DB-->>Server: Return id, created_at
    Server-->>Gateway: Response: 201 Created (Excluding hash)
    Gateway-->>User: Response: 201 Created

    User->>Gateway: POST /api/auth/login (Credentials)
    Gateway->>Server: Forward request
    Server->>DB: SELECT * FROM users WHERE email = ?
    DB-->>Server: Return record (hash)
    Server->>Server: Compare hashes (Bcrypt compare)
    Server->>Server: Sign JWT token (Expires in 15m)
    Server-->>Gateway: Response: 200 OK { token }
    Gateway-->>User: Response: 200 OK
```
