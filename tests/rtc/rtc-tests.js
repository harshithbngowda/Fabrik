/**
 * Phase 3 — R-01 through R-10 RTC Service Tests
 */
const http = require('http');
const WebSocket = require('ws');

const RTC_HOST = 'localhost';
const RTC_PORT = 4001;
const RTC_BASE = `http://${RTC_HOST}:${RTC_PORT}`;
const RTC_WS   = `ws://${RTC_HOST}:${RTC_PORT}`;

// ── helpers ──────────────────────────────────────────────────────────────────

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        try { resolve({ data: JSON.parse(body), status: res.statusCode }); }
        catch { resolve({ data: body, status: res.statusCode }); }
      });
    }).on('error', reject);
  });
}

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(RTC_WS);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
    setTimeout(() => reject(new Error('WS connect timeout')), 3000);
  });
}

function nextMessage(ws, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('message timeout')), timeout);
    ws.once('message', (raw) => {
      clearTimeout(timer);
      resolve(JSON.parse(raw.toString()));
    });
  });
}

// Drain all pending messages within a window, return them
function drainMessages(ws, windowMs = 500) {
  return new Promise((resolve) => {
    const msgs = [];
    const done = setTimeout(() => {
      ws.removeListener('message', handler);
      resolve(msgs);
    }, windowMs);
    function handler(raw) {
      msgs.push(JSON.parse(raw.toString()));
    }
    ws.on('message', handler);
  });
}

function sendMsg(ws, obj) {
  ws.send(JSON.stringify(obj));
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

let passed = 0;
let failed = 0;

function ok(label, cond, detail = '') {
  if (cond) {
    console.log(`  ✅ ${label}${detail ? ' — ' + detail : ''}`);
    passed++;
  } else {
    console.log(`  ❌ ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

// ── tests ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n=== Phase 3 — RTC Service Tests (R-01 through R-10) ===\n');

  // ── R-01: HTTP health endpoint ─────────────────────────────────────────────
  console.log('--- R-01: GET /health ---');
  const r01 = await httpGet(`${RTC_BASE}/health`);
  ok('R-01', r01.status === 200 && r01.data.status === 'healthy',
     `status=${r01.status} body=${JSON.stringify(r01.data)}`);

  // ── R-02: rtc visible in /api/health ──────────────────────────────────────
  console.log('\n--- R-02: rtc in /api/health ---');
  const r02 = await httpGet('http://localhost:8080/api/health');
  ok('R-02', r02.data?.dependencies?.rtc === 'healthy',
     `rtc=${r02.data?.dependencies?.rtc} full=${JSON.stringify(r02.data?.dependencies)}`);

  // ── R-03: client can join a room ──────────────────────────────────────────
  console.log('\n--- R-03: join room ---');
  const wsA = await connect();
  sendMsg(wsA, { type: 'join', room: 'room-test', user_id: 'user-A' });
  const r03msg = await nextMessage(wsA);
  ok('R-03 joined type', r03msg.type === 'joined', `type=${r03msg.type}`);
  ok('R-03 room matches', r03msg.room === 'room-test', `room=${r03msg.room}`);
  ok('R-03 members array', Array.isArray(r03msg.members), `members=${JSON.stringify(r03msg.members)}`);

  // ── R-04: second client sees member_joined ─────────────────────────────────
  console.log('\n--- R-04: second client gets member_joined ---');
  const wsB = await connect();

  // Set up listeners on both wsA and wsB *before* wsB joins
  const memberJoinedPromise = nextMessage(wsA, 3000);
  const joinedBPromise = nextMessage(wsB, 3000);

  sendMsg(wsB, { type: 'join', room: 'room-test', user_id: 'user-B' });

  const r04memberJoined = await memberJoinedPromise;
  ok('R-04 event type', r04memberJoined.type === 'member_joined',
     `type=${r04memberJoined.type}`);
  ok('R-04 user_id correct', r04memberJoined.user_id === 'user-B',
     `user_id=${r04memberJoined.user_id}`);

  // Resolve wsB's joined ack
  const r04joinedB = await joinedBPromise;
  ok('R-04 wsB joined includes user-A', r04joinedB.members?.includes('user-A'),
     `members=${JSON.stringify(r04joinedB.members)}`);

  // ── R-09: join nonexistent room creates it ─────────────────────────────────
  // Run R-09 before R-05 so wsC room test doesn't pollute
  console.log('\n--- R-09: join nonexistent room ---');
  const wsD = await connect();
  sendMsg(wsD, { type: 'join', room: 'brand-new-room', user_id: 'user-D' });
  const r09 = await nextMessage(wsD, 2000);
  ok('R-09 joined response', r09.type === 'joined', `type=${r09.type}`);
  ok('R-09 new room empty members', Array.isArray(r09.members) && r09.members.length === 0,
     `members=${JSON.stringify(r09.members)}`);
  wsD.close();

  // ── R-05: signal routed to correct recipient ───────────────────────────────
  console.log('\n--- R-05: unicast signal ---');
  const wsC = await connect();

  // Pre-listen for member_joined on A and B before wsC joins
  const cJoinedOnA = nextMessage(wsA, 3000);
  const cJoinedOnB = nextMessage(wsB, 3000);
  sendMsg(wsC, { type: 'join', room: 'room-test', user_id: 'user-C' });
  const r05cJoinedAck = await nextMessage(wsC, 2000); // wsC's own joined ack
  await cJoinedOnA; // drain wsA's member_joined for user-C
  await cJoinedOnB; // drain wsB's member_joined for user-C

  // Now send signal from A to C only
  // Set up listeners BEFORE sending
  const signalAtA = nextMessage(wsA, 1500).catch(() => null);
  const signalAtB = nextMessage(wsB, 1500).catch(() => null);
  const signalAtC = nextMessage(wsC, 1500).catch(() => null);

  sendMsg(wsA, { type: 'signal', room: 'room-test', user_id: 'user-A', to: 'user-C', payload: { sdp: 'test-sdp' } });

  const [sigA, sigB, sigC] = await Promise.all([signalAtA, signalAtB, signalAtC]);

  ok('R-05 only C got signal',
     sigA?.type !== 'signal' && sigB?.type !== 'signal' && sigC?.type === 'signal',
     `A_type=${sigA?.type} B_type=${sigB?.type} C_type=${sigC?.type}`);

  // ── R-06: broadcast reaches all room members ───────────────────────────────
  console.log('\n--- R-06: broadcast ---');
  const bcastAtA = nextMessage(wsA, 1500).catch(() => null);
  const bcastAtB = nextMessage(wsB, 1500).catch(() => null);
  const bcastAtC = nextMessage(wsC, 1500).catch(() => null);

  sendMsg(wsA, { type: 'broadcast', room: 'room-test', user_id: 'user-A', payload: { msg: 'hello' } });

  const [bA, bB, bC] = await Promise.all([bcastAtA, bcastAtB, bcastAtC]);

  ok('R-06 B got broadcast', bB?.type === 'broadcast', `type=${bB?.type}`);
  ok('R-06 C got broadcast', bC?.type === 'broadcast', `type=${bC?.type}`);
  ok('R-06 sender A did NOT get own broadcast', bA?.type !== 'broadcast', `A_type=${bA?.type}`);

  // ── R-07: member_left on disconnect ────────────────────────────────────────
  console.log('\n--- R-07: member_left on disconnect ---');
  const leftAtA = nextMessage(wsA, 3000).catch(() => null);
  const leftAtB = nextMessage(wsB, 3000).catch(() => null);
  wsC.close();

  const [leftA] = await Promise.all([leftAtA, leftAtB]);
  ok('R-07 member_left received', leftA?.type === 'member_left',
     `type=${leftA?.type} user_id=${leftA?.user_id}`);
  ok('R-07 user_id is user-C', leftA?.user_id === 'user-C',
     `user_id=${leftA?.user_id}`);

  // ── R-10: signal to nonexistent user ──────────────────────────────────────
  console.log('\n--- R-10: signal to nonexistent user ---');
  const errAtA = nextMessage(wsA, 2000).catch(() => null);
  sendMsg(wsA, { type: 'signal', room: 'room-test', user_id: 'user-A', to: 'ghost-user', payload: {} });
  const r10 = await errAtA;
  ok('R-10 error response', r10?.type === 'error', `type=${r10?.type} msg=${r10?.message}`);

  wsA.close();
  wsB.close();
  await sleep(500);

  // ── R-08: RTC unhealthy when stopped ──────────────────────────────────────
  // Run LAST — stops the container, verifies degraded health, then restarts
  console.log('\n--- R-08: RTC unhealthy when stopped ---');
  const { execSync } = require('child_process');
  try {
    execSync('docker stop infra-rtc-1 infra-rtc-2 infra-rtc-3', { stdio: 'ignore' });
    console.log('  rtc containers stopped, waiting 4s for health check...');
    await sleep(4000);
    const r08 = await httpGet('http://localhost:8080/api/health');
    ok('R-08 rtc unhealthy', r08.data?.dependencies?.rtc === 'unhealthy',
       `rtc=${r08.data?.dependencies?.rtc}`);
    ok('R-08 status degraded', r08.data?.status === 'degraded',
       `status=${r08.data?.status}`);
    ok('R-08 server did not crash', r08.status === 200,
       `httpStatus=${r08.status}`);
  } finally {
    console.log('  Restarting rtc containers...');
    execSync('docker start infra-rtc-1 infra-rtc-2 infra-rtc-3', { stdio: 'ignore' });
    await sleep(3000);
    const healthAfter = await httpGet('http://localhost:8080/api/health');
    console.log(`  Post-restart rtc=${healthAfter.data?.dependencies?.rtc} status=${healthAfter.data?.status}`);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(`\n=== Summary: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('\nFatal error:', err.message, err.stack);
  process.exit(1);
});
