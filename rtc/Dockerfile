# ---------------------------------------------------------------------------
# Fabrik RTC — WebSocket signaling server
# Multi-stage build identical in structure to the main server.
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
RUN node_modules/.bin/tsc

# ── Stage 3: lean runtime image ────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist

EXPOSE 4001
CMD ["node", "dist/index.js"]
