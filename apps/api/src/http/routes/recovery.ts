import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';

export async function recoveryRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/recovery/pipeline', async (request) => {
    const auth = authOf(request);
    return deps.services.recovery.pipeline(auth.tenantId);
  });

  app.get('/recovery/history', async (request) => {
    const auth = authOf(request);
    const query = request.query as { limit?: string };
    return deps.services.recovery.history(auth.tenantId, query.limit ? Number(query.limit) : 30);
  });

  app.get('/recovery/metrics', async (request) => {
    const auth = authOf(request);
    return deps.services.recovery.metrics(auth.tenantId);
  });

  app.post('/recovery/offers/:id/accept', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    return deps.services.recovery.acceptOffer(tenant, id, null, 'dashboard');
  });

  app.post('/recovery/offers/:id/decline', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    return deps.services.recovery.declineOffer(tenant, id, null, 'dashboard');
  });

  app.post('/recovery/campaigns/:id/retry', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const campaign = await deps.db.query<{ lesson_id: string }>(
      'SELECT lesson_id FROM recovery_campaigns WHERE tenant_id=$1 AND id=$2',
      [auth.tenantId, id],
    );
    if (!campaign.rows[0]) throw new Error('Campaign not found');
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    return deps.services.recovery.startCampaign({
      tenant,
      lessonId: campaign.rows[0].lesson_id,
      reason: 'manual_retry',
      actorUserId: auth.sub,
    });
  });
}
