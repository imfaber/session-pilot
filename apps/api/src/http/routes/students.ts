import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';
import { badRequest } from '../../core/errors';

const time = z.string().regex(/^\d{2}:\d{2}$/);
const studentSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30),
  email: z.string().max(200).nullish(),
  level: z.number().min(1).max(5).optional(),
  yearsPractice: z.number().int().min(0).max(60).nullish(),
  weeklyFrequency: z.number().int().min(1).max(14).nullish(),
  preferredDays: z.array(z.number().int().min(1).max(7)).optional(),
  preferredTimeStart: time.nullish(),
  preferredTimeEnd: time.nullish(),
  objectives: z.string().max(1000).nullish(),
  notes: z.string().max(2000).nullish(),
  creditBalance: z.number().int().min(0).max(200).optional(),
  optIn: z.boolean().optional(),
});

const updateSchema = studentSchema.partial().extend({
  status: z.enum(['active', 'paused', 'archived']).optional(),
  levelSource: z.string().max(40).optional(),
});

export async function studentRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/students', async (request) => {
    const auth = authOf(request);
    const query = request.query as { search?: string; status?: string; levelMin?: string; levelMax?: string };
    return deps.services.students.list(auth.tenantId, {
      search: query.search,
      status: query.status,
      levelMin: query.levelMin ? Number(query.levelMin) : undefined,
      levelMax: query.levelMax ? Number(query.levelMax) : undefined,
    });
  });

  app.post('/students', async (request, reply) => {
    const auth = authOf(request);
    const input = parse(studentSchema, request.body);
    const student = await deps.services.students.create(auth.tenantId, input, auth.sub);
    reply.status(201);
    return student;
  });

  app.get('/students/:id', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    return deps.services.students.get(auth.tenantId, id);
  });

  app.patch('/students/:id', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const input = parse(updateSchema, request.body);
    return deps.services.students.update(auth.tenantId, id, input, auth.sub);
  });

  app.delete('/students/:id', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    await deps.services.students.remove(auth.tenantId, id, auth.sub);
    return { ok: true };
  });

  app.post('/students/:id/credits', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const input = parse(
      z.object({ delta: z.number().int().min(-100).max(100), reason: z.string().max(120).optional() }),
      request.body,
    );
    return deps.services.students.adjustCredits(auth.tenantId, id, {
      delta: input.delta,
      reason: input.reason,
      createdBy: auth.sub,
    });
  });

  app.post('/students/:id/feedback', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const input = parse(
      z.object({
        signal: z.enum(['too_easy', 'appropriate', 'too_advanced']),
        lessonId: z.string().uuid().optional(),
        source: z.string().max(40).optional(),
      }),
      request.body,
    );
    return deps.services.students.recordFeedback(auth.tenantId, id, {
      signal: input.signal,
      lessonId: input.lessonId,
      coachId: auth.sub,
      source: input.source ?? 'dashboard',
    });
  });

  app.post('/students/:id/waitlist', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const input = parse(
      z.object({
        active: z.boolean().optional(),
        preferredDays: z.array(z.number().int().min(1).max(7)).optional(),
        preferredTimeStart: time.nullish(),
        preferredTimeEnd: time.nullish(),
        levelMin: z.number().min(1).max(5).optional(),
        levelMax: z.number().min(1).max(5).optional(),
        notes: z.string().max(500).nullish(),
      }),
      request.body,
    );
    return deps.services.students.setWaitlist(auth.tenantId, id, input);
  });

  app.post('/students/:id/invite', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const student = await deps.db.query<import('../../db/rows').StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [auth.tenantId, id],
    );
    if (!student.rows[0]) throw badRequest('Student not found');
    if (student.rows[0].opt_in_at) {
      await deps.services.webhook.sendWelcome(tenant, student.rows[0]);
    } else {
      await deps.services.webhook.sendWelcome(tenant, student.rows[0]);
    }
    return { ok: true, sent: true };
  });

  app.post('/students/:id/onboarding', async (request) => {
    const auth = authOf(request);
    const { id } = request.params as { id: string };
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const student = await deps.db.query<import('../../db/rows').StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [auth.tenantId, id],
    );
    if (!student.rows[0]) throw badRequest('Student not found');
    return deps.services.webhook.startOnboarding(tenant, student.rows[0]);
  });
}
