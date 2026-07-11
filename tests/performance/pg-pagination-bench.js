/**
 * Phase 3 — P3-01 through P3-08 Benchmark Script
 * Seeds 1k, 10k, 100k rows and tests paginated /api/users endpoint
 */
const { Client } = require('pg');
const http = require('http');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const PG_CONFIG = {
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME ?? 'fabrik',
  user: process.env.DB_USER ?? 'fabrik',
  password: process.env.DB_PASSWORD ?? 'fabrik_secret',
};

const GATEWAY_URL = 'http://localhost:8080';

async function httpGet(url) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    http.get(url, (res) => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        const elapsed = Date.now() - start;
        try {
          resolve({ data: JSON.parse(body), status: res.statusCode, ms: elapsed });
        } catch (e) {
          resolve({ data: body, status: res.statusCode, ms: elapsed });
        }
      });
    }).on('error', reject);
  });
}

async function countUsers(client) {
  const res = await client.query('SELECT COUNT(*) as c FROM users');
  return parseInt(res.rows[0].c, 10);
}

async function seedUsers(client, targetCount) {
  const current = await countUsers(client);
  if (current >= targetCount) {
    console.log(`  Already have ${current} users, skipping seed to ${targetCount}`);
    return;
  }
  const needed = targetCount - current;
  console.log(`  Seeding ${needed} users (current: ${current}, target: ${targetCount})...`);
  
  const BATCH = 1000;
  let inserted = 0;
  while (inserted < needed) {
    const batchSize = Math.min(BATCH, needed - inserted);
    const values = [];
    const params = [];
    for (let i = 0; i < batchSize; i++) {
      const idx = current + inserted + i;
      params.push(`('bench_${idx}@perf-test.com', '$2b$10$rT9fQaVuVpVQsFE5X7JlQObJnX5E8iUt7bBxvxe6bWbE1.nHqcCQa')`);
    }
    await client.query(`INSERT INTO users (email, password_hash) VALUES ${params.join(',')}`);
    inserted += batchSize;
    if (inserted % 10000 === 0) process.stdout.write(`  ${inserted}/${needed}...\n`);
  }
  console.log(`  Seeding done. Total: ${await countUsers(client)}`);
}

async function runTest(label, url, expectedMinCount) {
  const result = await httpGet(url);
  const { data, status, ms } = result;
  const pass = status === 200 && data.data && Array.isArray(data.data);
  console.log(`  ${pass ? '✅' : '❌'} ${label}: ${ms}ms | status=${status} | rows=${data.data?.length ?? 'N/A'} | next_cursor=${data.next_cursor ? 'present' : 'null'}`);
  return { ms, pass, data, status };
}

async function main() {
  const client = new Client(PG_CONFIG);
  await client.connect();
  console.log('\n=== Phase 3 — Postgres Optimization Tests ===\n');

  // ── P3-01: page size check (100 users seeded, limit=10) ──
  console.log('--- P3-01/P3-02/P3-03: Pagination correctness (100 users) ---');
  await seedUsers(client, 100);

  const p01 = await runTest('P3-01: GET /api/users?limit=10 (page 1)', `${GATEWAY_URL}/api/users?limit=10`, 10);
  const firstPageData = p01.data.data;
  const firstPageCount = firstPageData?.length ?? 0;
  console.log(`  P3-01 PASS: returned ${firstPageCount} rows = ${firstPageCount === 10 ? '✅' : '❌ expected 10'}, next_cursor present = ${p01.data.next_cursor ? '✅' : '❌'}`);

  // P3-02: cursor pagination — no duplicates
  if (p01.data.next_cursor) {
    const p02 = await runTest('P3-02: GET /api/users?limit=10&cursor=... (page 2)', `${GATEWAY_URL}/api/users?limit=10&cursor=${p01.data.next_cursor}`, 10);
    const page2Ids = (p02.data.data ?? []).map(u => u.id);
    const page1Ids = firstPageData.map(u => u.id);
    const hasDuplicates = page2Ids.some(id => page1Ids.includes(id));
    console.log(`  P3-02 PASS: no duplicates = ${hasDuplicates ? '❌' : '✅'}`);
  }

  // P3-03: last page has null cursor
  const lastUserRes = await client.query('SELECT id FROM users ORDER BY created_at ASC, id ASC LIMIT 1');
  const absoluteLastId = lastUserRes.rows[0]?.id;
  if (absoluteLastId) {
    const lastPageResult = await httpGet(`${GATEWAY_URL}/api/users?limit=10&cursor=${absoluteLastId}`);
    console.log(`  P3-03: last page null cursor = ${lastPageResult.data.next_cursor === null ? '✅' : '❌'} (next_cursor=${lastPageResult.data.next_cursor})`);
  }

  // ── P3-04: limit clamped to max 200 ──
  console.log('\n--- P3-04: Limit clamping to max 200 ---');
  const p04 = await httpGet(`${GATEWAY_URL}/api/users?limit=999`);
  console.log(`  P3-04: status=${p04.status} rows=${p04.data.data?.length ?? 'N/A'} (expect ≤200) = ${(p04.status === 200 && (p04.data.data?.length ?? 0) <= 200) ? '✅' : '❌'}`);

  // ── P3-05: invalid cursor returns 400 ──
  console.log('\n--- P3-05: Invalid cursor returns 400 ---');
  const p05 = await httpGet(`${GATEWAY_URL}/api/users?cursor=notauuid`);
  console.log(`  P3-05: status=${p05.status} = ${p05.status === 400 ? '✅' : '❌'}`);

  // ── P3-06: 1k rows, one page < 100ms ──
  console.log('\n--- P3-06: Performance — 1k rows, limit=50 ---');
  await seedUsers(client, 1000);
  const p06Results = [];
  for (let i = 0; i < 5; i++) {
    const r = await httpGet(`${GATEWAY_URL}/api/users?limit=50`);
    p06Results.push(r.ms);
  }
  const p06Avg = Math.round(p06Results.reduce((a, b) => a + b, 0) / p06Results.length);
  console.log(`  P3-06: avg=${p06Avg}ms (min=${Math.min(...p06Results)}ms, max=${Math.max(...p06Results)}ms) target=<100ms = ${p06Avg < 100 ? '✅' : '⚠️ over'}`);

  // ── P3-07: 10k rows, one page < 100ms ──
  console.log('\n--- P3-07: Performance — 10k rows, limit=50 ---');
  await seedUsers(client, 10000);
  const p07Results = [];
  for (let i = 0; i < 5; i++) {
    const r = await httpGet(`${GATEWAY_URL}/api/users?limit=50`);
    p07Results.push(r.ms);
  }
  const p07Avg = Math.round(p07Results.reduce((a, b) => a + b, 0) / p07Results.length);
  console.log(`  P3-07: avg=${p07Avg}ms (min=${Math.min(...p07Results)}ms, max=${Math.max(...p07Results)}ms) target=<100ms = ${p07Avg < 100 ? '✅' : '⚠️ over'}`);

  // ── P3-08: 100k rows, one page < 100ms ──
  console.log('\n--- P3-08: Performance — 100k rows, limit=50 ---');
  await seedUsers(client, 100000);
  const p08Results = [];
  for (let i = 0; i < 5; i++) {
    const r = await httpGet(`${GATEWAY_URL}/api/users?limit=50`);
    p08Results.push(r.ms);
  }
  const p08Avg = Math.round(p08Results.reduce((a, b) => a + b, 0) / p08Results.length);
  console.log(`  P3-08: avg=${p08Avg}ms (min=${Math.min(...p08Results)}ms, max=${Math.max(...p08Results)}ms) target=<100ms = ${p08Avg < 100 ? '✅' : '⚠️ over'}`);

  console.log('\n=== Summary ===');
  console.log(`P3-06: 1k rows avg  → ${p06Avg}ms`);
  console.log(`P3-07: 10k rows avg → ${p07Avg}ms`);
  console.log(`P3-08: 100k rows avg → ${p08Avg}ms`);

  await client.end();
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
