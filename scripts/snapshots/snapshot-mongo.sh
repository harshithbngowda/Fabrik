#!/bin/bash
set -e
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Source .env at the top
if [ -f "$SCRIPT_DIR/../../.env" ]; then
  source "$SCRIPT_DIR/../../.env"
fi

# Ensure temp directory exists
mkdir -p "$SCRIPT_DIR/../../temp"

TIMESTAMP=$(date -u +"%Y-%m-%dT%H-%M-%SZ")
TEMP_FILE="$SCRIPT_DIR/../../temp/mongo-${TIMESTAMP}.archive.gz"
S3_KEY="snapshots/mongo/mongo-${TIMESTAMP}.archive.gz"

echo "=== Creating MongoDB Database Snapshot ==="

# Run mongodump inside the container and compress it (S-03)
# If MongoDB is down, this fails and set -o pipefail ensures the script exits on error (S-04)
if ! docker exec -i infra-mongo-1 mongodump --username "${MONGO_USER:-fabrik}" --password "${MONGO_PASSWORD:-fabriksecret}" --authenticationDatabase admin --archive --gzip > "$TEMP_FILE"; then
  echo "Error: mongodump failed. Database might be down or authentication failed." >&2
  rm -f "$TEMP_FILE"
  exit 1
fi

# Get size of the file
FILE_SIZE=$(wc -c < "$TEMP_FILE" | tr -d ' ')

if [ "$FILE_SIZE" -le 20 ]; then
  echo "Error: Generated MongoDB snapshot is empty or corrupt." >&2
  rm -f "$TEMP_FILE"
  exit 1
fi

# Upload to MinIO (S-03)
if ! node "$SCRIPT_DIR/../utils/upload.js" "$TEMP_FILE" "$S3_KEY"; then
  echo "Error: Upload to MinIO failed." >&2
  rm -f "$TEMP_FILE"
  exit 1
fi

# Clean up temp file
rm -f "$TEMP_FILE"

echo "=== MongoDB Snapshot Completed successfully ==="
echo "Snapshot Key: ${S3_KEY}"
echo "Snapshot Size: ${FILE_SIZE} bytes"
exit 0
