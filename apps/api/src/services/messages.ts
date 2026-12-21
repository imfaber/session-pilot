import type { Database, SqlClient } from '../db/database';
import type { MessageRow } from '../db/rows';
import type { Clock } from '../core/clock';
import type { MessagingGateway, OutboundButton } from '../messaging/gateway';
import type { Config } from '../config';
import { newId, newToken } from '../core/crypto';
import { notFound } from '../core/errors';
import { mapMessage } from './presenters';
import { normalizePhone } from './students';

export interface QueueMessageInput {
  tenantId: string;
  studentId?: string | null;
  userId?: string | null;
  body: string;
  buttons?: OutboundButton[];
  templateName?: string;
  templateParams?: string[];
  templateLanguage?: string;
  kind?: 'text' | 'buttons' | 'template';
  status?: 'queued' | 'simulated';
}

export class MessageService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      gateway: MessagingGateway;
      config: Config;
    },
  ) {}

  async queueOutbound(input: QueueMessageInput): Promise<MessageRow> {
    return this.deps.db.transaction((tx) => this.queueOutboundTx(tx, input));
  }

  async queueOutboundTx(tx: SqlClient, input: QueueMessageInput): Promise<MessageRow> {
    const id = newId();
    const now = this.deps.clock.now();
    const kind = input.kind ?? (input.buttons?.length ? 'buttons' : 'text');
    const rows = await tx.query<MessageRow>(
      `INSERT INTO messages
        (id, tenant_id, student_id, user_id, direction, kind, body, payload, template_name, status, created_at)
       VALUES ($1,$2,$3,$4,'outbound',$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        id,
        input.tenantId,
        input.studentId ?? null,
        input.userId ?? null,
        kind,
        input.body,
        JSON.stringify({
          buttons: input.buttons ?? [],
          templateParams: input.templateParams ?? [],
          templateLanguage: input.templateLanguage ?? 'en',
        }),
        input.templateName ?? null,
        input.status ?? 'queued',
        now,
      ],
    );
    if ((input.status ?? 'queued') === 'queued') {
      await tx.query(
        `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
         VALUES ($1,$2,'message.send',$3,$4,$5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          newId(),
          input.tenantId,
          now,
          JSON.stringify({ messageId: id }),
          `message:${id}`,
        ],
      );
    }
    return rows.rows[0];
  }

  async sendText(tenantId: string, studentId: string, body: string): Promise<MessageRow> {
    return this.queueOutbound({ tenantId, studentId, body });
  }

  async sendButtons(
    tenantId: string,
    studentId: string,
    body: string,
    buttons: OutboundButton[],
    options: { templateName?: string; templateParams?: string[]; templateLanguage?: string } = {},
  ): Promise<MessageRow> {
    return this.queueOutbound({
      tenantId,
      studentId,
      body,
      buttons,
      templateName: options.templateName,
      templateParams: options.templateParams,
      templateLanguage: options.templateLanguage,
      kind: options.templateName ? 'template' : 'buttons',
    });
  }

  async deliver(messageId: string): Promise<void> {
    const { db } = this.deps;
    const messageResult = await db.query<MessageRow & { phone_e164: string; opt_out_at: Date | null; opt_in_at: Date | null }>(
      `SELECT m.*, s.phone_e164, s.opt_out_at, s.opt_in_at
       FROM messages m
       LEFT JOIN students s ON s.id = m.student_id
       WHERE m.id = $1`,
      [messageId],
    );
    const message = messageResult.rows[0];
    if (!message || message.direction !== 'outbound' || !['queued', 'failed'].includes(message.status)) return;
    if (!message.phone_e164) {
      await db.query("UPDATE messages SET status='failed', error='No recipient phone' WHERE id=$1", [messageId]);
      return;
    }
    if (message.opt_out_at) {
      await db.query("UPDATE messages SET status='failed', error='Student opted out' WHERE id=$1", [messageId]);
      return;
    }
    if (!message.opt_in_at) {
      await db.query("UPDATE messages SET status='failed', error='No WhatsApp opt-in' WHERE id=$1", [messageId]);
      return;
    }

    const tenant = await db.query<{ whatsapp_phone_number_id: string | null }>(
      'SELECT whatsapp_phone_number_id FROM tenants WHERE id = $1',
      [message.tenant_id],
    );
    const payload = message.payload as {
      buttons?: OutboundButton[];
      templateParams?: string[];
      templateLanguage?: string;
    };
    try {
      const result = await this.deps.gateway.send({
        to: message.phone_e164,
        kind: message.template_name ? 'template' : message.kind === 'buttons' ? 'buttons' : 'text',
        body: message.body,
        buttons: payload.buttons,
        templateName: message.template_name ?? undefined,
        templateParams: payload.templateParams,
        templateLanguage: payload.templateLanguage,
        tenantPhoneNumberId: tenant.rows[0]?.whatsapp_phone_number_id,
      });
      await db.query(
        `UPDATE messages
         SET status=$1, wa_message_id=$2, sent_at=$3, error=NULL
         WHERE id=$4`,
        [result.status, result.providerMessageId, this.deps.clock.now(), messageId],
      );
    } catch (error) {
      await db.query("UPDATE messages SET status='failed', error=$1 WHERE id=$2", [
        error instanceof Error ? error.message.slice(0, 500) : 'Unknown provider error',
        messageId,
      ]);
      throw error;
    }
  }

  async recordInbound(input: {
    tenantId: string;
    studentId: string;
    body: string;
    waMessageId: string;
    kind?: string;
    payload?: Record<string, unknown>;
    receivedAt?: Date;
  }): Promise<MessageRow | null> {
    const { db } = this.deps;
    const now = input.receivedAt ?? this.deps.clock.now();
    return db.transaction(async (tx) => {
      const id = newId();
      const inserted = await tx.query<MessageRow>(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, kind, body, payload, wa_message_id, status, created_at)
         VALUES ($1,$2,$3,'inbound',$4,$5,$6,$7,'received',$8)
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [
          id,
          input.tenantId,
          input.studentId,
          input.kind ?? 'text',
          input.body,
          JSON.stringify(input.payload ?? {}),
          input.waMessageId,
          now,
        ],
      );
      if (!inserted.rows[0]) return null;
      await tx.query(
        `UPDATE students
         SET last_inbound_at=$1,
             opt_in_at=COALESCE(opt_in_at,$1),
             consent_source=COALESCE(consent_source,'whatsapp_inbound'),
             updated_at=now()
         WHERE id=$2 AND tenant_id=$3`,
        [now, input.studentId, input.tenantId],
      );
      return inserted.rows[0];
    });
  }

  async findStudentByPhone(tenantId: string, phone: string) {
    const normalized = normalizePhone(phone);
    const result = await this.deps.db.query<
      import('../db/rows').StudentRow
    >('SELECT * FROM students WHERE tenant_id=$1 AND (phone_e164=$2 OR regexp_replace(phone_e164, \'[^0-9+]\', \'\', \'g\')=$2)', [
      tenantId,
      normalized,
    ]);
    return result.rows[0] ?? null;
  }

  async updateDeliveryStatus(waMessageId: string, status: string): Promise<void> {
    if (!['sent', 'delivered', 'read', 'failed'].includes(status)) return;
    await this.deps.db.query(
      `UPDATE messages SET status=$1,
        read_at=CASE WHEN $1='read' THEN now() ELSE read_at END
       WHERE wa_message_id=$2`,
      [status, waMessageId],
    );
  }

  async conversations(tenantId: string) {
    const result = await this.deps.db.query<{
      id: string;
      full_name: string;
      phone_e164: string;
      level: string | number;
      credit_balance: number;
      opt_in_at: Date | null;
      last_inbound_at: Date | null;
      last_body: string | null;
      last_at: Date | null;
      last_direction: string | null;
      unread: number | string;
      active_offers: number | string;
    }>(
      `SELECT s.id, s.full_name, s.phone_e164, s.level, s.credit_balance, s.opt_in_at, s.last_inbound_at,
        (SELECT body FROM messages m WHERE m.tenant_id=s.tenant_id AND m.student_id=s.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
        (SELECT created_at FROM messages m WHERE m.tenant_id=s.tenant_id AND m.student_id=s.id ORDER BY m.created_at DESC LIMIT 1) AS last_at,
        (SELECT direction FROM messages m WHERE m.tenant_id=s.tenant_id AND m.student_id=s.id ORDER BY m.created_at DESC LIMIT 1) AS last_direction,
        (SELECT count(*)::int FROM messages m WHERE m.tenant_id=s.tenant_id AND m.student_id=s.id AND m.direction='inbound' AND m.read_at IS NULL) AS unread,
        (SELECT count(*)::int FROM recovery_offers o WHERE o.tenant_id=s.tenant_id AND o.student_id=s.id AND o.status='sent') AS active_offers
       FROM students s
       WHERE s.tenant_id=$1
       ORDER BY last_at DESC NULLS LAST, s.full_name ASC
       LIMIT 100`,
      [tenantId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      phone: row.phone_e164,
      level: Number(row.level),
      creditBalance: row.credit_balance,
      optIn: Boolean(row.opt_in_at),
      lastInboundAt: row.last_inbound_at,
      lastMessage: row.last_body,
      lastMessageAt: row.last_at,
      lastDirection: row.last_direction,
      unread: Number(row.unread),
      hasActiveOffer: Number(row.active_offers) > 0,
      initials: row.full_name
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase(),
    }));
  }

  async messagesForStudent(tenantId: string, studentId: string, limit = 80) {
    const result = await this.deps.db.query<MessageRow & { student_name: string }>(
      `SELECT m.*, s.full_name AS student_name
       FROM messages m LEFT JOIN students s ON s.id=m.student_id
       WHERE m.tenant_id=$1 AND m.student_id=$2
       ORDER BY m.created_at ASC
       LIMIT $3`,
      [tenantId, studentId, limit],
    );
    return result.rows.map((row) => mapMessage(row, row.student_name));
  }

  async markRead(tenantId: string, studentId: string): Promise<void> {
    await this.deps.db.query(
      "UPDATE messages SET read_at=now() WHERE tenant_id=$1 AND student_id=$2 AND direction='inbound' AND read_at IS NULL",
      [tenantId, studentId],
    );
  }

  async recent(tenantId: string, limit = 10) {
    const result = await this.deps.db.query<MessageRow & { student_name: string }>(
      `SELECT m.*, s.full_name AS student_name
       FROM messages m LEFT JOIN students s ON s.id=m.student_id
       WHERE m.tenant_id=$1 AND m.direction='outbound'
       ORDER BY m.created_at DESC
       LIMIT $2`,
      [tenantId, limit],
    );
    return result.rows.map((row) => mapMessage(row, row.student_name));
  }

  async findMessage(tenantId: string, id: string) {
    const result = await this.deps.db.query<MessageRow>(
      'SELECT * FROM messages WHERE tenant_id=$1 AND id=$2',
      [tenantId, id],
    );
    if (!result.rows[0]) throw notFound('Message not found');
    return result.rows[0];
  }

  simulatorInboundId(): string {
    return `sim_in_${newToken(12)}`;
  }
}
