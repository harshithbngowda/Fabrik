// ---------------------------------------------------------------------------
// FileWriter — Phase 1 implementation of HealthWriter.
//
// Appends one JSON line per poll cycle to a local file (default: /logs/health.log).
// The file is bind-mounted from the host so logs survive container restarts.
//
// Phase 2 replaces this with S3Writer; index.ts is untouched.
// ---------------------------------------------------------------------------

import { appendFile, mkdir } from 'fs/promises';
import { dirname } from 'path';
import type { HealthWriter } from './writer';
import type { AggregatedHealth } from '../types';

const LOG_PATH = process.env.LOG_PATH ?? '/logs/health.log';

export class FileWriter implements HealthWriter {
  private initialized = false;

  /** Ensure the log directory exists before the first write. */
  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    await mkdir(dirname(LOG_PATH), { recursive: true });
    this.initialized = true;
  }

  async write(entry: AggregatedHealth): Promise<void> {
    await this.ensureDir();
    const line = JSON.stringify(entry) + '\n';
    await appendFile(LOG_PATH, line, 'utf8');
  }
}
