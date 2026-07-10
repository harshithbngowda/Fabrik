# ---------------------------------------------------------------------------
# Fabrik Phase 1 — Server  ·  Multi-stage Dockerfile
#
# Stage 1 (deps):    install all npm packages (including devDeps for tsc)
# Stage 2 (builder): compile TypeScript → dist/
# Stage 3 (runtime): lean final image — only production deps + compiled JS
#
# Result: ~180 MB image instead of ~450 MB if we shipped source + devDeps.
# ---------------------------------------------------------------------------

# ── Stage 1: install all dependencies ──────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# ── Stage 2: TypeScript compilation ────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json tsconfig.json ./
COPY src/ ./src/
RUN node_modules/.bin/tsc && cp -r src/db/migrations dist/db/migrations

# ── Stage 3: lean runtime image ────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
# Only production dependencies in the final image
COPY package*.json ./
RUN npm ci --omit=dev
# Compiled application
COPY --from=builder /app/dist ./dist

EXPOSE 4000
CMD ["node", "dist/index.js"]
