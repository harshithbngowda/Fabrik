import * as fs from 'fs/promises';
import * as path from 'path';
import { db } from './index';

export async function runMigrations(): Promise<void> {
  console.log('[migrations] Checking database migrations...');

  // Create schema_migrations table if not exists
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      run_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Find the migrations directory
  // We check both src/ and dist/ paths to handle both tsx/ts-node and raw node execution
  const possiblePaths = [
    path.join(__dirname, 'migrations'),
    path.join(process.cwd(), 'src', 'db', 'migrations'),
    path.join(process.cwd(), 'dist', 'db', 'migrations'),
  ];

  let migrationDir = '';
  for (const p of possiblePaths) {
    try {
      const stats = await fs.stat(p);
      if (stats.isDirectory()) {
        migrationDir = p;
        break;
      }
    } catch {
      // ignore and try next
    }
  }

  if (!migrationDir) {
    throw new Error(`[migrations] Could not locate migrations directory. Checked: ${possiblePaths.join(', ')}`);
  }

  console.log(`[migrations] Reading migrations from: ${migrationDir}`);
  const files = await fs.readdir(migrationDir);
  const sqlFiles = files.filter(f => f.endsWith('.sql')).sort();

  for (const file of sqlFiles) {
    const hasRun = await db.query(
      'SELECT 1 FROM schema_migrations WHERE version = $1',
      [file]
    );

    if (hasRun.rowCount === 0) {
      console.log(`[migrations] Running migration: ${file}`);
      const filePath = path.join(migrationDir, file);
      const sql = await fs.readFile(filePath, 'utf8');

      // Run migration inside a transaction
      const client = await db.getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        console.log(`[migrations] Completed migration: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[migrations] Error in migration ${file}:`, err);
        throw err;
      } finally {
        client.release();
      }
    } else {
      console.log(`[migrations] Migration already run: ${file}`);
    }
  }

  console.log('[migrations] All migrations up to date.');
}
