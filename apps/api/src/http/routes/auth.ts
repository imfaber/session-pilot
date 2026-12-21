import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, clearSessionCookie, parse, requireAuth, setSessionCookie } from '../../http/helpers';

const loginSchema = z.object({
  email: z.string().min(3).max(200),
  password: z.string().min(1).max(200),
});

export async function authRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.post('/auth/login', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (request, reply) => {
    const input = parse(loginSchema, request.body);
    const result = await deps.services.auth.login(input.email, input.password);
    setSessionCookie(reply, result.token, deps.config, request);
    return {
      user: {
        id: result.user.id,
        name: result.user.full_name,
        email: result.user.email,
        role: result.user.role,
        phone: result.user.phone_e164,
      },
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
        sector: result.tenant.sector,
        plan: result.tenant.plan,
        locale: result.tenant.locale,
      },
    };
  });

  app.post('/auth/logout', async (request, reply) => {
    clearSessionCookie(reply, deps.config, request);
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: requireAuth(deps.config) }, async (request, reply) => {
    const auth = authOf(request);
    const result = await deps.services.auth.me(auth);
    reply.header('Cache-Control', 'no-store');
    return result;
  });
}
