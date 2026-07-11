/**
 * Concurrency test for Phase 4: Load Balancing
 * Fires 100 concurrent requests to http://localhost:8081/api/health
 */
const http = require('http');

const URL = 'http://localhost:8081/api/health';

function makeRequest(index) {
  return new Promise((resolve) => {
    const start = Date.now();
    http.get(URL, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        resolve({
          index,
          status: res.statusCode,
          ms: Date.now() - start,
          success: res.statusCode === 200
        });
      });
    }).on('error', (err) => {
      resolve({
        index,
        status: 500,
        ms: Date.now() - start,
        success: false,
        error: err.message
      });
    });
  });
}

async function run() {
  console.log(`Firing 100 concurrent requests to ${URL}...`);
  const promises = [];
  for (let i = 1; i <= 100; i++) {
    promises.push(makeRequest(i));
  }

  const results = await Promise.all(promises);
  
  const successCount = results.filter(r => r.success).length;
  const failureCount = results.length - successCount;
  
  console.log('\n--- Concurrency Test Results ---');
  console.log(`Total Requests: ${results.length}`);
  console.log(`Successes (200 OK): ${successCount}`);
  console.log(`Failures: ${failureCount}`);
  
  if (failureCount > 0) {
    console.error('Failed requests details:');
    results.filter(r => !r.success).forEach(r => {
      console.error(`  Req #${r.index}: status=${r.status}, ms=${r.ms}ms, error=${r.error ?? 'None'}`);
    });
    process.exit(1);
  } else {
    console.log('✅ All 100 concurrent requests returned HTTP 200 OK.');
    const latencies = results.map(r => r.ms);
    const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    console.log(`Average Latency: ${avg}ms (min: ${Math.min(...latencies)}ms, max: ${Math.max(...latencies)}ms)`);
    process.exit(0);
  }
}

run();
