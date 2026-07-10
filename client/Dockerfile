# ---------------------------------------------------------------------------
# Fabrik Phase 1 — Client Dockerfile (two-stage)
#
# Stage 1  node:20-alpine  — installs deps and runs `vite build`
# Stage 2  nginx:alpine    — serves the compiled dist/ output
#
# The client nginx.conf handles:
#   GET /health  → JSON stub (probed by health-aggregator)
#   /*           → dist/ with SPA try_files fallback
# ---------------------------------------------------------------------------

# ── Stage 1: Build ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies first (layer cache-friendly)
COPY package*.json ./
RUN npm ci

# Copy source and compile
COPY . .
RUN npm run build

# ── Stage 2: Serve ──────────────────────────────────────────────────────────
FROM nginx:alpine

# Copy the compiled Vite output
COPY --from=builder /app/dist /usr/share/nginx/html

# Client-level nginx config (health stub + SPA fallback)
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
