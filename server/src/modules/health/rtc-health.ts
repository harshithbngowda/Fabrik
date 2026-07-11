import * as http from 'http';

/**
 * Pings the RTC service GET /health endpoint.
 * Returns true if response is 200 with status === 'healthy'.
 */
export async function pingRtc(): Promise<boolean> {
  const host = process.env.RTC_HOST ?? 'rtc';
  const port = parseInt(process.env.RTC_PORT ?? '4001', 10);

  return new Promise<boolean>((resolve) => {
    const req = http.get(
      { host, port, path: '/health', timeout: 3000 },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => { body += chunk.toString(); });
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            resolve(res.statusCode === 200 && json.status === 'healthy');
          } catch {
            resolve(false);
          }
        });
      }
    );
    req.on('error', (err) => {
      console.error('[rtc-health] ping failed:', err.message);
      resolve(false);
    });
    req.on('timeout', () => {
      console.error('[rtc-health] ping timed out');
      req.destroy();
      resolve(false);
    });
  });
}
