# ---------------------------------------------------------------------------
# Fabrik Phase 1 — Health Aggregator  ·  Multi-stage Dockerfile
#
# The compiled bundle uses only Node.js built-ins (fetch, fs/promises) so
# the final image has ZERO npm dependencies — just Node + compiled JS.
# ---------------------------------------------------------------------------

# ── Stage 1: install devDeps and compile TypeScript ────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN node_modules/.bin/tsc

# ── Stage 2: lean runtime image ───────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist

# /logs is mounted from the host via docker-compose volumes.
VOLUME ["/logs"]

CMD ["node", "dist/index.js"]
