# Load Balancer Architecture & Scaling (Phase 4)

This document describes the load balancing and scalability architecture implemented for the Fabrik API server and RTC signaling service.

---

## 1. Architecture Diagram

```
                    [ IT / Evaluator Client ]
                               │
                               ▼
              [ Nginx Load Balancer ] (Port 8081)
               ├── /api/* ──► [ least_conn ]
               └── /rtc/* ──► [ least_conn ] (WebSocket Capable)
                               │
            ┌──────────────────┼──────────────────┐
            │                  │                  │
            ▼                  ▼                  ▼
      [ server_1 ]       [ server_2 ]       [ server_3 ]
       (Port 4000)        (Port 4000)        (Port 4000)
            │                  │                  │
            ▼                  ▼                  ▼
     ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
     │    rtc_1     │   │    rtc_2     │   │    rtc_3     │
     │ (Port 4001)  │   │ (Port 4001)  │   │ (Port 4001)  │
     └──────────────┘   └──────────────┘   └──────────────┘
```

---

## 2. Load Balancing Algorithm: `least_conn`

The load balancer uses Nginx's `least_conn` (Least Connections) algorithm:
- New incoming requests are sent to the replica with the fewest active connections.
- This is highly effective for long-lived connections (such as WebSocket connections used by the RTC service), preventing any single replica from becoming overloaded with persistent sessions while other replicas sit idle.

---

## 3. Why No Cloud Provider is Needed

The load-balancing system runs entirely within **Docker Compose** using:
- **Nginx upstream services**: Resolved dynamically using Docker's internal DNS resolver (which returns the IP addresses of all running replicas for a service).
- **Bridge network (`fabrik-net`)**: Inter-container communication happens securely inside the overlay or bridge network.
- **Port mapping**: The load balancer exposes a single entry point (port `8081` on the host), abstracting away individual replica IPs and ports.
- **Portability**: This architecture runs identically on a local developer machine, bare-metal server, or private VM without relying on AWS ALB, GCP HTTP(S) Load Balancer, or other cloud-specific hardware.

---

## 4. Supporting Scale

### 100 Concurrent Users
- With 3 replicas of the API server running, requests are distributed across multiple worker processes.
- This configuration ensures that CPU/memory consumption is load-balanced, minimizing latency and preventing bottlenecks.

### 10 Simultaneous RTC Calls (5-8 users each)
- WebSocket connections are established through the load balancer, which keeps persistent tunnels open via HTTP/1.1 protocol upgrades.
- The `least_conn` policy ensures that the 50-80 simultaneous WebSocket channels are evenly distributed across the 3 RTC replicas, ensuring optimal latency and memory utilization.

---

## 5. How to Scale Replicas Up/Down

The replicas are defined in `infra/docker-compose.yml` under the `deploy.replicas` property. 

To dynamically adjust the replica scale at runtime without editing the file:
```bash
# Scale API server to 5 replicas and RTC to 5 replicas
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d --scale server=5 --scale rtc=5
```

To scale back down:
```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.override.yml up -d --scale server=3 --scale rtc=3
```
