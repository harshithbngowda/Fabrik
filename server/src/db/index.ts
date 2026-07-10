import { Pool } from 'pg';

const pool = new Pool({
  host:     process.env.DB_HOST ?? 'localhost',
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME ?? 'fabrik',
  user:     process.env.DB_USER ?? 'fabrik',
  password: process.env.DB_PASSWORD ?? 'fabrik_secret',
  // Keep pool size small for low-footprint requirement
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[pg pool] Unexpected error on idle client:', err.message);
});

export const db = {
  query: (text: string, params?: any[]) => pool.query(text, params),
  getPool: () => pool,
  end: () => pool.end(),
};
