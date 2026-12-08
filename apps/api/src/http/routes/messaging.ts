import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../../container';
import { authOf, parse } from '../../http/helpers';
import type { StudentRow } from '../../db/rows';
import { notFound } from '../../core/errors';

const inboundSchema = z.object({
  studentId: z.string().uuid(),
  body: z.string().max(2000).optional(),
  buttonId: z.string().max(200).optional(),
});

export async function messagingRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/conversations', async (request) => {
    const auth = authOf(request);
    return deps.services.messages.conversations(auth.tenantId);
  });

  app.get('/conversations/:studentId/messages', async (request) => {
    const auth = authOf(request);
    const { studentId } = request.params as { studentId: string };
    const query = request.query as { limit?: string };
    return deps.services.messages.messagesForStudent(
      auth.tenantId,
      studentId,
      query.limit ? Math.min(200, Number(query.limit)) : 100,
    );
  });

  app.post('/conversations/:studentId/read', async (request) => {
    const auth = authOf(request);
    const { studentId } = request.params as { studentId: string };
    await deps.services.messages.markRead(auth.tenantId, studentId);
    return { ok: true };
  });

  app.post('/simulator/inbound', async (request) => {
    const auth = authOf(request);
    const input = parse(inboundSchema, request.body);
    const student = await deps.db.query<StudentRow>('SELECT * FROM students WHERE tenant_id=$1 AND id=$2', [
      auth.tenantId,
      input.studentId,
    ]);
    if (!student.rows[0]) throw notFound('Student not found');
    if (!input.body && !input.buttonId) throw notFound('Provide a message body or buttonId');

    const result = await deps.services.webhook.receive({
      tenant: await deps.services.dashboard.tenant(auth.tenantId),
      student: student.rows[0],
      body: input.body ?? input.buttonId ?? '',
      buttonId: input.buttonId ?? null,
      waMessageId: deps.services.messages.simulatorInboundId(),
      kind: input.buttonId ? 'button' : 'text',
      payload: { simulated: true, buttonId: input.buttonId ?? null },
    });
    await deps.scheduler.tick(10);
    return result;
  });

  app.get('/whatsapp/status', async (request) => {
    const auth = authOf(request);
    const tenant = await deps.services.dashboard.tenant(auth.tenantId);
    const usage = await deps.services.dashboard.usage(auth.tenantId);
    return {
      mode: deps.config.whatsappMode,
      connected: Boolean(tenant.whatsapp_phone_number_id),
      displayPhone: tenant.whatsapp_display_phone,
      phoneNumberId: tenant.whatsapp_phone_number_id,
      verifyToken: tenant.whatsapp_verify_token ?? deps.config.whatsappVerifyToken,
      usage,
    };
  });
}
