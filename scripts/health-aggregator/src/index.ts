import type { AggregatedHealth, ServiceHealth, DirectCheckHealth, ServiceStatus } from './types';
import { FileWriter } from './writers/file-writer';
import { Client as pgClient } from 'pg';
import { Client as minioClient } from 'minio';
import * as dotenv from 'dotenv';
import path from 'path';

// Load .env in development
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

// ── Configuration ──────────────────────────────────────────────────────────
const POLL_INTERVAL_MS =
  parseInt(process.env.POLL_INTERVAL_SECONDS ?? '15', 10) * 1000;

// HTTP Health URL configuration
const HEALTH_URLS = {
  // Use localhost or local IP for host routing, falls back to compose names
  gateway: process.env.GATEWAY_HEALTH_URL ?? 'http://localhost:8080/health',
  client:  process.env.CLIENT_HEALTH_URL  ?? 'http://localhost:8080/health', // nginx routing to client
  server:  process.env.SERVER_HEALTH_URL  ?? 'http://localhost:8080/api/health',
} as const;

// Postgres configuration
const PG_CONFIG = {
  host:     process.env.DB_HOST ?? 'localhost',
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME ?? 'fabrik',
  user:     process.env.DB_USER ?? 'fabrik',
  password: process.env.DB_PASSWORD ?? 'fabrik_secret',
};

// MinIO configuration
const MINIO_CONFIG = {
  endPoint:  process.env.MINIO_ENDPOINT ?? 'localhost',
  port:      parseInt(process.env.MINIO_PORT ?? '9000', 10),
  useSSL:    process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin_secret',
};

const BUCKET_NAME = process.env.MINIO_BUCKET ?? 'fabrik-sandbox';

// Initialize the file writer
const writer = new FileWriter();

let cycle = 0;

// ── Probing Helpers ────────────────────────────────────────────────────────

async function probeHttp(
  service: string,
  url: string,
): Promise<ServiceHealth> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5_000),
    });
    const latency_ms = Date.now() - start;

    let status: ServiceStatus;
    if (res.ok) {
      try {
        const body = await res.json() as { status?: string };
        const svc = body.status ?? 'healthy';
        status = (svc === 'healthy' || svc === 'degraded' || svc === 'unhealthy')
          ? (svc as ServiceStatus)
          : 'degraded';
      } catch {
        status = 'healthy';
      }
    } else {
      status = res.status >= 500 ? 'unhealthy' : 'degraded';
    }

    return { service, status, latency_ms };
  } catch (err: unknown) {
    const latency_ms = Date.now() - start;
    const error = err instanceof Error ? err.message : String(err);
    return { service, status: 'unreachable', latency_ms, error };
  }
}

async function checkPostgresDirect(): Promise<DirectCheckHealth> {
  const start = Date.now();
  const client = new pgClient({
    ...PG_CONFIG,
    connectionTimeoutMillis: 3000,
  });

  try {
    await client.connect();
    await client.query('SELECT 1');
    const latency_ms = Date.now() - start;
    return { status: 'healthy', latency_ms };
  } catch (err: any) {
    const latency_ms = Date.now() - start;
    return { status: 'unhealthy', latency_ms, error: err.message };
  } finally {
    try {
      await client.end();
    } catch {
      // ignore
    }
  }
}

async function checkStorageDirect(): Promise<DirectCheckHealth> {
  const start = Date.now();
  try {
    const client = new minioClient({
      endPoint:  MINIO_CONFIG.endPoint,
      port:      MINIO_CONFIG.port,
      useSSL:    MINIO_CONFIG.useSSL,
      accessKey: MINIO_CONFIG.accessKey,
      secretKey: MINIO_CONFIG.secretKey,
    });
    
    // Check if the bucket exists to prove connectivity
    await client.bucketExists(BUCKET_NAME);
    const latency_ms = Date.now() - start;
    return { status: 'healthy', latency_ms };
  } catch (err: any) {
    const latency_ms = Date.now() - start;
    return { status: 'unhealthy', latency_ms, error: err.message };
  }
}

// ── Poll cycle ─────────────────────────────────────────────────────────────
async function poll(): Promise<void> {
  cycle += 1;

  const [gateway, client, server, postgres, storage] = await Promise.all([
    probeHttp('gateway', HEALTH_URLS.gateway),
    probeHttp('client',  HEALTH_URLS.client),
    probeHttp('server',  HEALTH_URLS.server),
    checkPostgresDirect(),
    checkStorageDirect(),
  ]);

  const entry: AggregatedHealth = {
    timestamp:  new Date().toISOString(),
    poll_cycle: cycle,
    services:   { gateway, client, server },
    direct_checks: { postgres, storage },
  };

  // Write to NDJSON log file
  await writer.write(entry);

  // Echo to stdout for logging visibility
  console.log(JSON.stringify(entry));
}

// ── Boot ───────────────────────────────────────────────────────────────────
console.log(
  `[health-aggregator] starting — ` +
  `interval=${POLL_INTERVAL_MS / 1000}s ` +
  `gateway=${HEALTH_URLS.gateway} ` +
  `client=${HEALTH_URLS.client} ` +
  `server=${HEALTH_URLS.server}`,
);

// First poll immediately, then on interval.
void poll().catch(console.error);
setInterval(() => { void poll().catch(console.error); }, POLL_INTERVAL_MS);
