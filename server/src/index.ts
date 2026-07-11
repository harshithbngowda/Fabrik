// ---------------------------------------------------------------------------
// Fabrik Phase 1 — Server entry point (Fastify)
// ---------------------------------------------------------------------------

import * as dotenv from 'dotenv';
import path from 'path';

// Load .env from project root in development
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import { runMigrations } from './db/migrate';
import { authRoutes } from './modules/auth/auth.routes';
import { usersRoutes } from './modules/users/users.routes';
import { db } from './db';
import { storageService } from './modules/storage/minio-storage.service';
import { pingMongo } from './modules/health/mongo-health';
import { pingRtc } from './modules/health/rtc-health';

// Extend Fastify Instance to recognize the authenticate decorator
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: any, reply: any) => Promise<void>;
  }
}

const PORT = parseInt(process.env.PORT ?? '4000', 10);
const HOST = '0.0.0.0';

const app = Fastify({
  logger: {
    level: process.env.NODE_ENV === 'production' ? 'warn' : 'info',
  },
});

// ── JWT Configuration ──────────────────────────────────────────────────────
app.register(fastifyJwt, {
  secret: process.env.JWT_SECRET ?? 'change_me_in_production',
});

// Decorate App with authenticate hook
app.decorate('authenticate', async (request: any, reply: any) => {
  try {
    await request.jwtVerify();
  } catch (err) {
    return reply.status(401).send({ error: 'Unauthorized' });
  }
});

// ── Register Routes ────────────────────────────────────────────────────────
app.register(authRoutes, { prefix: '/api/auth' });
app.register(usersRoutes, { prefix: '' });

// ── Health Endpoint ────────────────────────────────────────────────────────
app.get('/api/health', async (_req, reply) => {
  let postgresStatus = 'healthy';
  let storageStatus = 'healthy';
  let mongoStatus = 'healthy';
  let rtcStatus = 'healthy';

  try {
    // Simple query to verify DB connection
    await db.query('SELECT 1');
  } catch (err) {
    postgresStatus = 'unhealthy';
  }

  try {
    const isStorageAlive = await storageService.ping();
    if (!isStorageAlive) {
      storageStatus = 'unhealthy';
    }
  } catch (err) {
    storageStatus = 'unhealthy';
  }

  try {
    const isMongoAlive = await pingMongo();
    if (!isMongoAlive) {
      mongoStatus = 'unhealthy';
    }
  } catch (err) {
    mongoStatus = 'unhealthy';
  }

  try {
    const isRtcAlive = await pingRtc();
    if (!isRtcAlive) {
      rtcStatus = 'unhealthy';
    }
  } catch (err) {
    rtcStatus = 'unhealthy';
  }

  let status = 'healthy';
  if (postgresStatus === 'unhealthy' || storageStatus === 'unhealthy') {
    status = 'unhealthy';
  } else if (mongoStatus === 'unhealthy' || rtcStatus === 'unhealthy') {
    status = 'degraded';
  }

  return reply.send({
    status,
    service:         'server',
    uptime_seconds:  Math.floor(process.uptime()),
    timestamp:       new Date().toISOString(),
    dependencies: {
      postgres: postgresStatus,
      storage:  storageStatus,
      mongo:    mongoStatus,
      rtc:      rtcStatus,
    },
  });
});

// ── 404 catch-all ──────────────────────────────────────────────────────────
app.setNotFoundHandler((_req, reply) => {
  reply.status(404).send({ error: 'Not Found' });
});

// ── Boot ───────────────────────────────────────────────────────────────────
async function start() {
  try {
    // Stage 2: Run Postgres migrations on startup
    await runMigrations();

    await app.listen({ port: PORT, host: HOST });
    console.log(`[server] running on http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

void start();
