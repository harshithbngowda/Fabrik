// ---------------------------------------------------------------------------
// HealthWriter interface — the single seam that Phase 2 will swap.
//
// Phase 1: FileWriter (append to logs/health.log)
// Phase 2: S3Writer  (put to S3 bucket)
//
// The index.ts caller depends only on this interface, never on the
// concrete implementation — so Phase 2 is a one-file change.
// ---------------------------------------------------------------------------

import type { AggregatedHealth } from '../types';

export interface HealthWriter {
  write(entry: AggregatedHealth): Promise<void>;
}
