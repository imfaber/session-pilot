import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../container';
import type { StudentRow } from '../../db/rows';
import { verifyWhatsAppSignature } from '../../core/auth-tokens';

interface MetaMessage {
  from: string;
  id: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id: string; title?: string };
    list_reply?: { id: string; title?: string };
  };
}

interface MetaStatus {
  id: string;
  status: string;
  recipient_id?: string;
  timestamp?: string;
}

interface MetaValue {
  metadata?: { phone_number_id?: string; display_phone_number?: string };
  contacts?: Array<{ wa_id: string; profile?: { name?: string } }>;
  messages?: MetaMessage[];
  statuses?: MetaStatus[];
}

interface MetaPayload {
  object?: string;
  entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: MetaValue }> }>;
}

export async function webhookRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  app.get('/webhooks/whatsapp', async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    if (mode !== 'subscribe' || !token) {
      return reply.status(400).send({ error: { code: 'INVALID_VERIFY_REQUEST', message: 'Missing verify parameters' } });
    }
    const tenant = await deps.services.webhook.resolveTenantByVerifyToken(token);
    if (token !== deps.config.whatsappVerifyToken && !tenant) {
      return reply.status(403).send({ error: { code: 'INVALID_VERIFY_TOKEN', message: 'Verify token mismatch' } });
    }
    return reply.type('text/plain').send(challenge ?? '');
  });

  app.post('/webhooks/whatsapp', async (request, reply) => {
    const rawBody =
      request.rawBody ??
      (typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}));
    const signature = request.headers['x-hub-signature-256'] as string | undefined;
    if (!verifyWhatsAppSignature(rawBody, signature, deps.config.whatsappAppSecret)) {
      return reply.status(401).send({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' } });
    }
    let payload: MetaPayload;
    try {
      payload = JSON.parse(rawBody) as MetaPayload;
    } catch {
      return reply.status(400).send({ error: { code: 'INVALID_PAYLOAD', message: 'Invalid JSON' } });
    }
    if (payload.object && payload.object !== 'whatsapp_business_account') {
      return { received: true, ignored: true };
    }

    let processed = 0;
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;
        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) continue;
        const tenant = await deps.services.webhook.resolveTenantByPhoneNumberId(phoneNumberId);
        if (!tenant) {
          request.log.warn({ phoneNumberId }, 'Inbound WhatsApp message for unknown phone_number_id');
          continue;
        }
        for (const status of value.statuses ?? []) {
          await deps.services.messages.updateDeliveryStatus(status.id, status.status);
        }
        const contactNames = new Map<string, string>();
        for (const contact of value.contacts ?? []) {
          if (contact.profile?.name) contactNames.set(contact.wa_id, contact.profile.name);
        }
        for (const message of value.messages ?? []) {
          try {
            const parsed = parseMetaMessage(message);
            const student = await deps.services.webhook.resolveOrCreateStudent(
              tenant,
              message.from,
              contactNames.get(message.from),
            );
            await deps.services.webhook.receive({
              tenant,
              student,
              body: parsed.body,
              buttonId: parsed.buttonId,
              waMessageId: message.id,
              kind: parsed.kind,
              payload: { metaType: message.type },
              receivedAt: message.timestamp ? new Date(Number(message.timestamp) * 1000) : undefined,
            });
            processed += 1;
          } catch (error) {
            request.log.error({ err: error, messageId: message.id }, 'Failed to process inbound WhatsApp message');
          }
        }
      }
    }
    return { received: true, processed };
  });
}

function parseMetaMessage(message: MetaMessage): { body: string; buttonId: string | null; kind: string } {
  if (message.type === 'text') {
    return { body: message.text?.body ?? '', buttonId: null, kind: 'text' };
  }
  if (message.type === 'button') {
    return {
      body: message.button?.text ?? message.button?.payload ?? 'button',
      buttonId: message.button?.payload ?? message.button?.text ?? null,
      kind: 'button',
    };
  }
  if (message.type === 'interactive') {
    const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
    return {
      body: reply?.title ?? 'interactive reply',
      buttonId: reply?.id ?? null,
      kind: 'interactive',
    };
  }
  if (message.type === 'reaction') {
    return { body: '[reaction]', buttonId: null, kind: 'reaction' };
  }
  if (message.type === 'image' || message.type === 'audio' || message.type === 'document') {
    return { body: `[${message.type}]`, buttonId: null, kind: message.type };
  }
  return { body: `[${message.type}]`, buttonId: null, kind: message.type };
}

export type { MetaPayload, MetaValue, MetaMessage, MetaStatus };
export type { StudentRow };
