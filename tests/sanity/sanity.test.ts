import request from 'supertest';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

// Load env variables
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const GATEWAY_URL = 'http://localhost:8080';
const SERVER_URL = 'http://localhost:4000';

const PG_CONFIG = {
  host:     process.env.DB_HOST ?? 'localhost',
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME ?? 'fabrik',
  user:     process.env.DB_USER ?? 'fabrik',
  password: process.env.DB_PASSWORD ?? 'fabrik_secret',
};

describe('Fabrik DevOps Phase 1 — Sanity Test Suite', () => {
  let dbClient: Client;

  beforeAll(async () => {
    dbClient = new Client(PG_CONFIG);
    await dbClient.connect();
    // Clean database before starting
    await dbClient.query('DELETE FROM users WHERE email LIKE $1', ['%@test-sanity.com']);
  });

  afterAll(async () => {
    // Final clean
    await dbClient.query('DELETE FROM users WHERE email LIKE $1', ['%@test-sanity.com']);
    await dbClient.end();
  });

  // Helper to count matching users in DB
  const countUsers = async (email: string): Promise<number> => {
    const res = await dbClient.query('SELECT COUNT(*)::int as count FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    return res.rows[0].count;
  };

  // ── A.1 Auth & User Management ───────────────────────────────────────────

  describe('User Registration & Login (S-01 to S-06)', () => {
    const testEmail = 'user1@test-sanity.com';
    const testPass = 'password123';

    test('S-01: Register valid user (positive)', async () => {
      const res = await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email: testEmail, password: testPass })
        .expect(201);

      expect(res.body).toHaveProperty('id');
      expect(res.body.email).toBe(testEmail);
      expect(res.body.password_hash).toBeUndefined(); // Excludes password_hash

      // Verify row exists in DB
      const count = await countUsers(testEmail);
      expect(count).toBe(1);
    });

    test('S-02: Register duplicate email (negative)', async () => {
      const initialCount = await countUsers(testEmail);

      await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email: testEmail, password: testPass })
        .expect(409);

      // Verify no second row created
      const finalCount = await countUsers(testEmail);
      expect(finalCount).toBe(initialCount);
    });

    test('S-03: Register invalid input - weak password (negative)', async () => {
      const badEmail = 'user2@test-sanity.com';
      await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email: badEmail, password: 'short' }) // < 8 characters
        .expect(400);

      const count = await countUsers(badEmail);
      expect(count).toBe(0);
    });

    test('S-03: Register invalid input - malformed email (negative)', async () => {
      const badEmail = 'malformed-email';
      await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email: badEmail, password: 'password123' })
        .expect(400);

      const count = await countUsers(badEmail);
      expect(count).toBe(0);
    });

    test('S-04: Login with valid credentials (positive)', async () => {
      const res = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email: testEmail, password: testPass })
        .expect(200);

      expect(res.body).toHaveProperty('token');
      expect(typeof res.body.token).toBe('string');
    });

    test('S-05: Login with wrong password (negative)', async () => {
      const res = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email: testEmail, password: 'wrongpassword' })
        .expect(401);

      expect(res.body.token).toBeUndefined();
      expect(res.body.error).toBe('Invalid email or password'); // Generic message
    });

    test('S-06: Login with unknown email (negative)', async () => {
      const res = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email: 'nonexistent@test-sanity.com', password: testPass })
        .expect(401);

      expect(res.body.token).toBeUndefined();
      expect(res.body.error).toBe('Invalid email or password'); // No user enumeration
    });
  });

  describe('Password Change (S-07 to S-09)', () => {
    const email = 'user3@test-sanity.com';
    const originalPass = 'password123';
    const newPass = 'newsecurepass123';
    let token = '';

    beforeAll(async () => {
      // Register and login to get JWT
      await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email, password: originalPass });
      const res = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email, password: originalPass });
      token = res.body.token;
    });

    test('S-07: Change password with correct current password (positive)', async () => {
      await request(GATEWAY_URL)
        .put('/api/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: originalPass, newPassword: newPass })
        .expect(200);

      // Verify old password fails
      await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email, password: originalPass })
        .expect(401);

      // Verify new password works
      const loginRes = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email, password: newPass })
        .expect(200);
      
      // Update token for subsequent tests
      token = loginRes.body.token;
    });

    test('S-08: Change password with wrong current password (negative)', async () => {
      await request(GATEWAY_URL)
        .put('/api/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'completelywrong', newPassword: 'anotherpassword123' })
        .expect(403);
    });

    test('S-09: Change password unauthenticated (negative)', async () => {
      await request(GATEWAY_URL)
        .put('/api/auth/password')
        .send({ currentPassword: newPass, newPassword: 'anotherpassword123' })
        .expect(401);
    });
  });

  describe('Account Deletion (S-10 to S-11)', () => {
    const email = 'user4@test-sanity.com';
    const pass = 'password123';
    let token = '';
    let userId = '';

    beforeAll(async () => {
      const reg = await request(GATEWAY_URL)
        .post('/api/auth/register')
        .send({ email, password: pass });
      userId = reg.body.id;

      const res = await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email, password: pass });
      token = res.body.token;
    });

    test('S-11: Delete account unauthenticated (negative)', async () => {
      await request(GATEWAY_URL)
        .delete('/api/auth/user')
        .expect(401);

      // Verify row still exists
      const count = await countUsers(email);
      expect(count).toBe(1);
    });

    test('S-10: Delete own account authenticated (positive)', async () => {
      await request(GATEWAY_URL)
        .delete('/api/auth/user')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      // Verify row removed from DB
      const count = await countUsers(email);
      expect(count).toBe(0);

      // Subsequent login fails
      await request(GATEWAY_URL)
        .post('/api/auth/login')
        .send({ email, password: pass })
        .expect(401);
    });
  });

  // ── A.2 Health & Infra ───────────────────────────────────────────────────

  describe('Health Checks & Routing (H-01 to H-05)', () => {
    test('H-01 & H-04: Services report healthy status via gateway', async () => {
      const res = await request(GATEWAY_URL)
        .get('/api/health')
        .expect(200);

      expect(res.body.status).toBe('healthy');
      expect(res.body.dependencies.postgres).toBe('healthy');
      expect(res.body.dependencies.storage).toBe('healthy');
    });

    test('H-05: Gateway rejects unknown route with 404', async () => {
      await request(GATEWAY_URL)
        .get('/api/does-not-exist-route')
        .expect(404);
    });
  });
});
