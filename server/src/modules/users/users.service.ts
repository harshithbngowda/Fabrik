import { db } from '../../db';

export interface User {
  id:            string;
  email:         string;
  password_hash: string;
  created_at:    Date;
  updated_at:    Date;
}

export interface PaginatedUsersResult {
  data:        Array<{ id: string; email: string; created_at: Date }>;
  next_cursor: string | null;
  total_hint:  number;
}

export class UsersService {
  async createUser(email: string, passwordHash: string): Promise<Omit<User, 'password_hash'>> {
    const result = await db.query(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email, created_at, updated_at`,
      [email.toLowerCase().trim(), passwordHash]
    );
    return result.rows[0];
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const result = await db.query(
      'SELECT id, email, password_hash, created_at, updated_at FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    return result.rows[0] || null;
  }

  async getUserById(id: string): Promise<User | null> {
    const result = await db.query(
      'SELECT id, email, password_hash, created_at, updated_at FROM users WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async updatePassword(id: string, newPasswordHash: string): Promise<boolean> {
    const result = await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [newPasswordHash, id]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async deleteUser(id: string): Promise<boolean> {
    const result = await db.query('DELETE FROM users WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }

  async getAllUsers(): Promise<Omit<User, 'password_hash'>[]> {
    const result = await db.query('SELECT id, email, created_at, updated_at FROM users');
    return result.rows;
  }

  /**
   * Cursor-based paginated user list.
   * Uses idx_users_created_at index for performance.
   * Cursor is the UUID of the last-seen user (keyset pagination by created_at DESC, id DESC).
   */
  async listUsers(limit: number, cursor?: string): Promise<PaginatedUsersResult> {
    // Clamp limit between 1 and 200
    const safeLimit = Math.min(Math.max(limit, 1), 200);

    let rows: any[];

    if (cursor) {
      // Fetch the created_at of the cursor row to use as the keyset boundary
      const cursorRow = await db.query(
        'SELECT id, created_at FROM users WHERE id = $1',
        [cursor]
      );
      if (cursorRow.rowCount === 0) {
        throw new Error('INVALID_CURSOR');
      }
      const cursorCreatedAt: Date = cursorRow.rows[0].created_at;

      // Page after cursor using (created_at, id) for stable ordering
      const result = await db.query(
        `SELECT id, email, created_at
         FROM users
         WHERE (created_at, id) < ($1, $2)
         ORDER BY created_at DESC, id DESC
         LIMIT $3`,
        [cursorCreatedAt, cursor, safeLimit]
      );
      rows = result.rows;
    } else {
      // First page — no cursor
      const result = await db.query(
        `SELECT id, email, created_at
         FROM users
         ORDER BY created_at DESC, id DESC
         LIMIT $1`,
        [safeLimit]
      );
      rows = result.rows;
    }

    // Get approximate total count for total_hint
    const countResult = await db.query(
      `SELECT reltuples::bigint AS estimate
       FROM pg_class
       WHERE relname = 'users'`
    );
    const totalHint = parseInt(countResult.rows[0]?.estimate ?? '0', 10);

    // next_cursor is the id of the last row returned (null if we got fewer rows than limit)
    const nextCursor: string | null = rows.length === safeLimit ? rows[rows.length - 1].id : null;

    return {
      data:        rows as Array<{ id: string; email: string; created_at: Date }>,
      next_cursor: nextCursor,
      total_hint:  totalHint,
    };
  }
}

export const usersService = new UsersService();
