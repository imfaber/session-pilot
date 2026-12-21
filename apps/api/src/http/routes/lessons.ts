import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DateTime } from 'luxon';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';
import type { UserRow } from '../../db/rows';

const lessonSchema = z.object({
  title: z.string().min(2).max(160),
  coachId: z.string().uuid().optional(),
  resourceId: z.string().uuid().nullish(),
  kind: z.enum(['individual', 'group', 'clinic']).optional(),
  startsAt: z.string().min(4),
  endsAt: z.string().min(4),
  capacity: z.number().int().min(1).max(50),
  levelMin: z.number().min(1).max(5).optional(),
  levelMax: z.number().min(1).max(5).optional(),
  priceCents: z.number().int().min(0).max(1_000_000).optional(),
  notes: z.string().max(2000).nullish(),
  repeatWeeks: z.number().int().min(1).max(12).optional(),
  participants: z.array(z.object({ studentId: z.string().uuid() })).max(60).optional(),
});

export async function lessonRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/lessons', async (request) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const query = request.query as { from?: string; to?: string; coachId?: string; status?: string };
    const now = deps.clock.now();
    const from =
      query.from ??
      DateTime.fromJSDate(now, { zone: tenant.timezone }).startOf('day').minus({ days: 1 }).toUTC().toISO() ??
      now.toISOString();
    const to =
      query.to ??
      DateTime.fromJSDate(now, { zone: tenant.timezone }).startOf('day').plus({ days: 9 }).toUTC().toISO() ??
      now.toISOString();
    return deps.services.lessons.list(auth.tenantId, {
      from,
      to,
      coachId: query.coachId,
      status: query.status,
    });
  });

  app.post('/lessons', async (request, reply) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const user = await getUser(deps, auth.tenantId, auth.sub);
    const input = parse(lessonSchema, request.body);
    const result = await deps.services.lessons.create(tenant, user, input);
    reply.status(201);
    return result;
  });

  app.get('/lessons/:id', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    return deps.services.lessons.get(auth.tenantId, id);
  });

  app.delete('/lessons/:id', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const user = await getUser(deps, auth.tenantId, auth.sub);
    return deps.services.lessons.remove(auth.tenantId, id, user);
  });

  app.post('/lessons/:id/reminders', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const user = await getUser(deps, auth.tenantId, auth.sub);
    return deps.services.lessons.sendReminders(tenant, id, user, true);
  });

  app.post('/lessons/:id/complete', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const user = await getUser(deps, auth.tenantId, auth.sub);
    return deps.services.lessons.complete(tenant, id, user);
  });

  app.post('/lessons/:id/participants', async (request, reply) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const input = parse(z.object({ studentId: z.string().uuid() }), request.body);
    const user = await getUser(deps, auth.tenantId, auth.sub);
    const participantId = await deps.services.lessons.addParticipant(auth.tenantId, id, input.studentId, user);
    reply.status(201);
    return { id: participantId };
  });

  app.post('/lessons/:id/participants/:participantId/cancel', async (request) => {
    const auth = authOf(request);
    const { id, participantId } = request.params as { id: string; participantId: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const user = await getUser(deps, auth.tenantId, auth.sub);
    const input = parse(z.object({ reason: z.string().max(200).optional() }), request.body ?? {});
    return deps.services.lessons.cancelParticipant(
      tenant,
      id,
      participantId,
      user,
      input.reason ?? 'cancelled_by_manager',
      'manager',
    );
  });

  app.post('/lessons/:id/participants/:participantId/no-show', async (request) => {
    const auth = authOf(request);
    const { id, participantId } = request.params as { id: string; participantId: string };
    const user = await getUser(deps, auth.tenantId, auth.sub);
    return deps.services.lessons.markNoShow(auth.tenantId, id, participantId, user);
  });

  app.post('/lessons/:id/recover', async (request, reply) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const campaign = await deps.services.recovery.startCampaign({
      tenant,
      lessonId: id,
      reason: 'manual_retry',
      actorUserId: auth.sub,
    });
    if (!campaign) return reply.status(409).send({ error: { code: 'NO_VACANCY', message: 'No open seat or lesson already closed' } });
    return campaign;
  });

  app.get('/coaches', async (request) => {
    const auth = authOf(request);
    const result = await deps.db.query<UserRow>(
      "SELECT * FROM users WHERE tenant_id=$1 AND active=true AND role IN ('owner','admin','coach') ORDER BY full_name",
      [auth.tenantId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.full_name,
      email: row.email,
      role: row.role,
    }));
  });

  app.get('/resources', async (request) => {
    const auth = authOf(request);
    const result = await deps.db.query<{
      id: string;
      name: string;
      kind: string;
      surface: string | null;
      indoor: boolean;
      capacity: number;
    }>(
      'SELECT id, name, kind, surface, indoor, capacity FROM resources WHERE tenant_id=$1 AND active=true ORDER BY sort_order, name',
      [auth.tenantId],
    );
    return result.rows;
  });

  app.get('/team', async (request) => {
    const auth = authOf(request);
    const result = await deps.db.query<UserRow>(
      'SELECT * FROM users WHERE tenant_id=$1 ORDER BY full_name',
      [auth.tenantId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      name: row.full_name,
      email: row.email,
      role: row.role,
      phone: row.phone_e164,
      active: row.active,
      lastLoginAt: row.last_login_at,
    }));
  });
}

async function getUser(deps: AppDeps, tenantId: string, userId: string): Promise<UserRow> {
  const result = await deps.db.query<UserRow>('SELECT * FROM users WHERE tenant_id=$1 AND id=$2', [tenantId, userId]);
  if (!result.rows[0]) throw new Error('Authenticated user not found');
  return result.rows[0];
}
