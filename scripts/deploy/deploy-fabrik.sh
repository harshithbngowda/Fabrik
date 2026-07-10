#!/bin/bash
set -e

# Accept staging or production (D-05)
ENV=$1
if [ "$ENV" != "staging" ] && [ "$ENV" != "production" ]; then
  echo "Usage: $0 [staging|production]"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Source .env at the top
if [ -f "$SCRIPT_DIR/../../.env" ]; then
  source "$SCRIPT_DIR/../../.env"
fi

# Ensure local logs directory exists
mkdir -p "$SCRIPT_DIR/../../logs"

# Define local log file
LOG_FILE="$SCRIPT_DIR/../../logs/deploy-${ENV}.log"
echo "=== Starting Fabrik Cloud Deployment (${ENV}) ===" > "$LOG_FILE"
echo "Timestamp: $(date -u +"%Y-%m-%dT%H:%M:%SZ")" >> "$LOG_FILE"
export DEPLOY_TARGET=fabrik
export FABRIK_CLOUD=true
echo "DEPLOY_TARGET=fabrik" >> "$LOG_FILE"
echo "FABRIK_CLOUD=true" >> "$LOG_FILE"

# Function to log and upload on failure (D-04)
fail_deploy() {
  local error_msg=$1
  echo "DEPLOYMENT FAILED: $error_msg" >> "$LOG_FILE"
  echo "Timestamp: $(date -u +"%Y-%m-%dT%H:%M:%SZ")" >> "$LOG_FILE"
  
  # Upload log to S3
  TIMESTAMP=$(date -u +"%Y-%m-%dT%H-%M-%SZ")
  S3_KEY="logs/deploy/fabrik-${ENV}-${TIMESTAMP}.log"
  node "$SCRIPT_DIR/../utils/upload.js" "$LOG_FILE" "$S3_KEY" || true
  
  exit 1
}

# Apply Fabrik-specific config overrides (placeholder)
echo "Applying Fabrik Cloud configuration overrides..." >> "$LOG_FILE"

# 1. Build/Pull latest images (D-02)
echo "[1/4] Building stack..." >> "$LOG_FILE"
if ! docker compose -f "$SCRIPT_DIR/../../infra/docker-compose.yml" -f "$SCRIPT_DIR/../../infra/docker-compose.override.yml" build >> "$LOG_FILE" 2>&1; then
  fail_deploy "Docker Compose build failed."
fi

# 2. Run docker compose down (D-02)
echo "[2/4] Stopping stack..." >> "$LOG_FILE"
if ! docker compose -f "$SCRIPT_DIR/../../infra/docker-compose.yml" -f "$SCRIPT_DIR/../../infra/docker-compose.override.yml" down >> "$LOG_FILE" 2>&1; then
  fail_deploy "Docker Compose down failed."
fi

# 3. Run docker compose up -d (D-02)
echo "[3/4] Starting stack..." >> "$LOG_FILE"
if ! docker compose -f "$SCRIPT_DIR/../../infra/docker-compose.yml" -f "$SCRIPT_DIR/../../infra/docker-compose.override.yml" up -d >> "$LOG_FILE" 2>&1; then
  fail_deploy "Docker Compose up failed."
fi

# 4. Health check loop (D-02)
echo "[4/4] Running health check..." >> "$LOG_FILE"
HEALTHY=false
for i in {1..12}; do
  echo "Attempt $i: Probing /api/health..." >> "$LOG_FILE"
  RESPONSE=$(curl -s http://localhost:8080/api/health || echo "failed")
  echo "Response: $RESPONSE" >> "$LOG_FILE"
  
  if echo "$RESPONSE" | grep -q '"status":"healthy"'; then
    GATEWAY_RESPONSE=$(curl -s http://localhost:8080/health || echo "failed")
    if echo "$GATEWAY_RESPONSE" | grep -q '"status":"healthy"'; then
      HEALTHY=true
      break
    fi
  fi
  sleep 5
done

if [ "$HEALTHY" = false ]; then
  fail_deploy "Health checks failed after 60 seconds."
fi

echo "=== Deployment Succeeded ===" >> "$LOG_FILE"
echo "Timestamp: $(date -u +"%Y-%m-%dT%H:%M:%SZ")" >> "$LOG_FILE"

# Upload successful deploy log to S3 (D-03)
TIMESTAMP=$(date -u +"%Y-%m-%dT%H-%M-%SZ")
S3_KEY="logs/deploy/fabrik-${ENV}-${TIMESTAMP}.log"
node "$SCRIPT_DIR/../utils/upload.js" "$LOG_FILE" "$S3_KEY"
echo "Deployment completed successfully. Log uploaded to: $S3_KEY"
exit 0
