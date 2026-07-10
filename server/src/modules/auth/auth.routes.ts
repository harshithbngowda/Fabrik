import type { FastifyInstance, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { usersService } from '../users/users.service';

// Extension of FastifyRequest to include user from JWT
interface AuthenticatedRequest extends FastifyRequest {
  user: {
    id:    string;
    email: string;
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  
  // ── Register ─────────────────────────────────────────────────────────────
  app.post('/register', async (req, reply) => {
    const { email, password } = req.body as { email?: string; password?: string };

    // Validation
    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return reply.status(400).send({ error: 'Invalid email format' });
    }

    if (password.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters long' });
    }

    try {
      // Hash password
      const passwordHash = await bcrypt.hash(password, 10);
      const user = await usersService.createUser(email, passwordHash);
      return reply.status(201).send(user);
    } catch (err: any) {
      // Check for Postgres duplicate key violation (error code 23505)
      if (err.code === '23505') {
        return reply.status(409).send({ error: 'Email already registered' });
      }
      app.log.error(err);
      return reply.status(500).send({ error: 'Internal server error' });
    }
  });

  // ── Login ────────────────────────────────────────────────────────────────
  app.post('/login', async (req, reply) => {
    const { email, password } = req.body as { email?: string; password?: string };

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }

    try {
      const user = await usersService.getUserByEmail(email);
      if (!user) {
        // Prevent user enumeration by returning generic 401
        return reply.status(401).send({ error: 'Invalid email or password' });
      }

      const isValid = await bcrypt.compare(password, user.password_hash);
      if (!isValid) {
        return reply.status(401).send({ error: 'Invalid email or password' });
      }

      // Generate JWT
      const token = app.jwt.sign({ id: user.id, email: user.email });
      return reply.status(200).send({ token });
    } catch (err) {
      app.log.error(err);
      return reply.status(500).send({ error: 'Internal server error' });
    }
  });

  // ── Change Password ──────────────────────────────────────────────────────
  app.put(
    '/password',
    { preValidation: [app.authenticate] },
    async (req, reply) => {
      const authReq = req as AuthenticatedRequest;
      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };

      if (!currentPassword || !newPassword) {
        return reply.status(400).send({ error: 'Current and new password are required' });
      }

      if (newPassword.length < 8) {
        return reply.status(400).send({ error: 'New password must be at least 8 characters long' });
      }

      try {
        const user = await usersService.getUserById(authReq.user.id);
        if (!user) {
          return reply.status(404).send({ error: 'User not found' });
        }

        const isValid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isValid) {
          return reply.status(403).send({ error: 'Incorrect current password' });
        }

        const newHash = await bcrypt.hash(newPassword, 10);
        await usersService.updatePassword(user.id, newHash);

        return reply.status(200).send({ message: 'Password changed successfully' });
      } catch (err) {
        app.log.error(err);
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // ── Delete Account ───────────────────────────────────────────────────────
  app.delete(
    '/user',
    { preValidation: [app.authenticate] },
    async (req, reply) => {
      const authReq = req as AuthenticatedRequest;

      try {
        const deleted = await usersService.deleteUser(authReq.user.id);
        if (!deleted) {
          return reply.status(404).send({ error: 'User not found' });
        }
        return reply.status(200).send({ message: 'Account deleted successfully' });
      } catch (err) {
        app.log.error(err);
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // ── List Users (P-03 Benchmark) ──────────────────────────────────────────
  app.get('/users', async (req, reply) => {
    try {
      const users = await usersService.getAllUsers();
      return reply.send(users);
    } catch (err) {
      app.log.error(err);
      return reply.status(500).send({ error: 'Internal server error' });
    }
  });
}
