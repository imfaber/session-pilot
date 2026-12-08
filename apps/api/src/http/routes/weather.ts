import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';
import type { UserRow } from '../../db/rows';

const windowSchema = z.object({
  startsAt: z.string().min(4),
  endsAt: z.string().min(4),
  resourceId: z.string().uuid().nullish(),
  reason: z.string().max(300).optional(),
});

export async function weatherRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.post('/weather/preview', async (request) => {
    const auth = authOf(request);
    const input = parse(windowSchema, request.body);
    return deps.services.weather.preview(auth.tenantId, input);
  });

  app.post('/weather/closures', async (request, reply) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const userResult = await deps.db.query<UserRow>('SELECT * FROM users WHERE tenant_id=$1 AND id=$2', [
      auth.tenantId,
      auth.sub,
    ]);
    if (!userResult.rows[0]) throw new Error('User not found');
    const input = parse(windowSchema, request.body);
    const closure = await deps.services.weather.create(tenant, userResult.rows[0], input);
    reply.status(201);
    return closure;
  });

  app.get('/weather/closures', async (request) => {
    const auth = authOf(request);
    return deps.services.weather.list(auth.tenantId);
  });
}
