-- ---------------------------------------------------------------------------
-- Migration 002: Add indexes for performance optimization (Phase 3)
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC);
