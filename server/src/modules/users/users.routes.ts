import { FastifyInstance } from 'fastify';
import { usersService } from './users.service';

// UUID v4 regex for cursor validation
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function usersRoutes(app: FastifyInstance) {
  /**
   * GET /api/users
   * Cursor-based paginated users list.
   * Query params:
   *   limit  — number of rows to return (1–200, default 50)
   *   cursor — UUID of the last-seen user from previous page
   */
  app.get('/api/users', async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;

    // Parse and validate limit
    const rawLimit = query.limit !== undefined ? parseInt(query.limit, 10) : 50;
    if (isNaN(rawLimit) || rawLimit < 1) {
      return reply.status(400).send({ error: 'Invalid limit parameter' });
    }

    // Parse and validate cursor (must be a UUID if provided)
    const cursor = query.cursor;
    if (cursor !== undefined && !UUID_REGEX.test(cursor)) {
      return reply.status(400).send({ error: 'Invalid cursor: must be a UUID' });
    }

    try {
      const result = await usersService.listUsers(rawLimit, cursor);
      return reply.send(result);
    } catch (err: any) {
      if (err?.message === 'INVALID_CURSOR') {
        return reply.status(400).send({ error: 'Invalid cursor: user not found' });
      }
      app.log.error(err);
      return reply.status(500).send({ error: 'Internal server error' });
    }
  });
}
