import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../container';
import { authOf } from '../../http/helpers';

export async function dashboardRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/dashboard/summary', async (request, reply) => {
    const auth = authOf(request);
    const summary = await deps.services.dashboard.summary(auth.tenantId, auth.sub);
    reply.header('Cache-Control', 'no-store');
    return summary;
  });

  app.get('/dashboard/activity', async (request) => {
    const auth = authOf(request);
    return deps.services.dashboard.activity(auth.tenantId, 30);
  });

  app.get('/dashboard/notifications', async (request) => {
    const auth = authOf(request);
    return deps.services.dashboard.notifications(auth.tenantId);
  });

  app.post('/dashboard/notifications/read', async (request) => {
    const auth = authOf(request);
    await deps.services.dashboard.markNotificationsRead(auth.tenantId);
    return { ok: true };
  });

  app.get('/dashboard/usage', async (request) => {
    const auth = authOf(request);
    return deps.services.dashboard.usage(auth.tenantId);
  });
}
