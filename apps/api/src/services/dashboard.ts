import { DateTime } from 'luxon';
import type { Database } from '../db/database';
import type { Clock } from '../core/clock';
import type { NotificationRow, TenantRow } from '../db/rows';
import { num } from '../db/rows';
import { badRequest, notFound } from '../core/errors';
import { dayBounds, monthBounds } from '../core/time';
import { sectorPreset } from '../domain/sectors';
import { localeTag, localizeSectorPreset, normalizeLocale } from '../i18n/messages';
import { mapNotification } from './notifications';
import type { LessonService } from './lessons';
import type { MessageService } from './messages';
import type { RecoveryService } from './recovery';

const planLimits: Record<string, number> = { solo: 400, club: 2000, school: 2000, scale: 5000 };

export class DashboardService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      lessons: LessonService;
      messages: MessageService;
      recovery: RecoveryService;
    },
  ) {}

  async tenant(tenantId: string): Promise<TenantRow> {
    const result = await this.deps.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [tenantId]);
    if (!result.rows[0]) throw notFound('Workspace not found');
    return result.rows[0];
  }

  async summary(tenantId: string, userId: string) {
    const tenant = await this.tenant(tenantId);
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const today = dayBounds(now, tenant.timezone);
    const month = monthBounds(now, tenant.timezone);
    const monthAgo = new Date(now.getTime() - 30 * 86_400_000);

    const [students, pending, confirmations, todayLessons, recoveryMetrics, pipeline, recentMessages, notifications, usage, closures, credits] =
      await Promise.all([
        this.deps.db.query<{ count: number | string }>(
          "SELECT count(*)::int AS count FROM students WHERE tenant_id=$1 AND status='active'",
          [tenantId],
        ),
        this.deps.db.query<{ count: number | string }>(
          `SELECT count(*)::int AS count FROM lesson_participants lp
           JOIN lessons l ON l.id=lp.lesson_id
           WHERE lp.tenant_id=$1 AND lp.status='pending' AND l.starts_at > $2
             AND l.status NOT IN ('cancelled','completed')`,
          [tenantId, now],
        ),
        this.deps.db.query<{ confirmed: number | string; cancelled: number | string }>(
          `SELECT
            count(*) FILTER (WHERE status IN ('confirmed','attended'))::int AS confirmed,
            count(*) FILTER (WHERE status='cancelled')::int AS cancelled
           FROM lesson_participants
           WHERE tenant_id=$1 AND reminder_sent_at IS NOT NULL AND reminder_sent_at >= $2`,
          [tenantId, monthAgo],
        ),
        this.deps.lessons.todaysSchedule(tenantId, today.start, today.end),
        this.deps.recovery.metrics(tenantId),
        this.deps.recovery.pipeline(tenantId),
        this.deps.messages.recent(tenantId, 7),
        this.deps.db.query<NotificationRow>(
          'SELECT * FROM notifications WHERE tenant_id=$1 AND user_id IS NULL ORDER BY created_at DESC LIMIT 6',
          [tenantId],
        ),
        this.deps.db.query<{ count: number | string }>(
          "SELECT count(*)::int AS count FROM messages WHERE tenant_id=$1 AND direction='outbound' AND created_at >= $2",
          [tenantId, month.start],
        ),
        this.deps.db.query<{ count: number | string }>(
          'SELECT count(*)::int AS count FROM weather_closures WHERE tenant_id=$1 AND created_at >= $2',
          [tenantId, month.start],
        ),
        this.deps.db.query<{ total: number | string | null }>(
          'SELECT sum(credit_balance)::int AS total FROM students WHERE tenant_id=$1 AND status=$2',
          [tenantId, 'active'],
        ),
      ]);

    const confirmed = Number(confirmations.rows[0]?.confirmed ?? 0);
    const cancelled = Number(confirmations.rows[0]?.cancelled ?? 0);
    const responded = confirmed + cancelled;
    const messageLimit = planLimits[tenant.plan] ?? 400;
    const todaySeats = todayLessons.reduce((sum, lesson) => sum + lesson.seatsTaken, 0);
    const todayCapacity = todayLessons.reduce((sum, lesson) => sum + lesson.capacity, 0);
    const adminMinutes = confirmed * 2 + recoveryMetrics.filled * 20;

    const weekly = await this.weeklyRecovery(tenant);
    const timezone = tenant.timezone;

    return {
      generatedAt: now,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        sector: tenant.sector,
        timezone,
        currency: tenant.currency,
        locale,
        plan: tenant.plan,
        whatsappConnected: Boolean(tenant.whatsapp_phone_number_id),
        whatsappPhone: tenant.whatsapp_display_phone,
        preset: localizeSectorPreset(sectorPreset(tenant.sector), locale),
        reminderHours: tenant.reminder_hours,
        cancellationWindowHours: tenant.cancellation_window_hours,
        recoveryOfferTtlMinutes: tenant.recovery_offer_ttl_minutes,
        autoRecovery: tenant.auto_recovery,
      },
      user: { id: userId },
      kpis: {
        recoveredSlots: recoveryMetrics.filled,
        recoveredValueCents: recoveryMetrics.valueCents,
        recoveryRate: recoveryMetrics.recoveryRate,
        avgMinutesToFill: recoveryMetrics.avgMinutesToFill,
        confirmationRate: responded === 0 ? 0 : Math.round((confirmed / responded) * 100),
        activeStudents: Number(students.rows[0]?.count ?? 0),
        pendingConfirmations: Number(pending.rows[0]?.count ?? 0),
        lessonsToday: todayLessons.length,
        utilisation: todayCapacity === 0 ? 0 : Math.round((todaySeats / todayCapacity) * 100),
        adminMinutesSaved: adminMinutes,
        creditsOutstanding: Number(credits.rows[0]?.total ?? 0),
        weatherClosures: Number(closures.rows[0]?.count ?? 0),
        messageUsage: {
          used: Number(usage.rows[0]?.count ?? 0),
          limit: messageLimit,
          percent: Math.round((Number(usage.rows[0]?.count ?? 0) / messageLimit) * 100),
        },
      },
      today: todayLessons,
      recoveryPipeline: pipeline,
      weeklyRecovery: weekly,
      recentMessages,
      notifications: notifications.rows.map(mapNotification),
      weatherClosures: Number(closures.rows[0]?.count ?? 0),
      monthLabel: DateTime.fromJSDate(now, { zone: timezone }).setLocale(localeTag(locale)).toFormat('LLLL yyyy'),
    };
  }

  private async weeklyRecovery(tenant: TenantRow) {
    const locale = normalizeLocale(tenant.locale);
    const start = DateTime.fromJSDate(this.deps.clock.now(), { zone: tenant.timezone })
      .setLocale(localeTag(locale))
      .startOf('week')
      .minus({ weeks: 7 });
    const result = await this.deps.db.query<{
      week_start: Date;
      filled: number | string;
      value_cents: number | string;
      total: number | string;
    }>(
      `SELECT date_trunc('week', c.closed_at) AS week_start,
              count(*) FILTER (WHERE c.status='filled')::int AS filled,
              COALESCE(sum(l.price_cents) FILTER (WHERE c.status='filled'),0)::int AS value_cents,
              count(*)::int AS total
       FROM recovery_campaigns c JOIN lessons l ON l.id=c.lesson_id
       WHERE c.tenant_id=$1 AND c.closed_at >= $2
       GROUP BY date_trunc('week', c.closed_at)
       ORDER BY week_start ASC`,
      [tenant.id, start.toUTC().toJSDate()],
    );
    const byWeek = new Map<string, { filled: number; valueCents: number; total: number }>();
    for (const row of result.rows) {
      const key = DateTime.fromJSDate(new Date(row.week_start), { zone: tenant.timezone })
        .startOf('week')
        .toISODate();
      if (key) {
        byWeek.set(key, {
          filled: Number(row.filled),
          valueCents: Number(row.value_cents),
          total: Number(row.total),
        });
      }
    }
    return Array.from({ length: 8 }).map((_, index) => {
      const date = start.plus({ weeks: index });
      const key = date.toISODate() ?? '';
      const data = byWeek.get(key) ?? { filled: 0, valueCents: 0, total: 0 };
      return {
        weekStart: date.toUTC().toISO(),
        label: date.toFormat('d LLL'),
        ...data,
      };
    });
  }

  async notifications(tenantId: string) {
    const result = await this.deps.db.query<NotificationRow>(
      'SELECT * FROM notifications WHERE tenant_id=$1 AND user_id IS NULL ORDER BY created_at DESC LIMIT 25',
      [tenantId],
    );
    return result.rows.map(mapNotification);
  }

  async markNotificationsRead(tenantId: string): Promise<void> {
    await this.deps.db.query(
      'UPDATE notifications SET read_at=now() WHERE tenant_id=$1 AND user_id IS NULL AND read_at IS NULL',
      [tenantId],
    );
  }

  async activity(tenantId: string, limit = 30) {
    const result = await this.deps.db.query<{
      id: string;
      action: string;
      entity_type: string | null;
      entity_id: string | null;
      metadata: Record<string, unknown>;
      created_at: Date;
      actor_name: string | null;
    }>(
      `SELECT a.*, u.full_name AS actor_name
       FROM audit_log a LEFT JOIN users u ON u.id=a.actor_user_id
       WHERE a.tenant_id=$1 ORDER BY a.created_at DESC LIMIT $2`,
      [tenantId, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata,
      actor: row.actor_name,
      createdAt: row.created_at,
    }));
  }

  async usage(tenantId: string) {
    const tenant = await this.tenant(tenantId);
    const now = this.deps.clock.now();
    const month = monthBounds(now, tenant.timezone);
    const result = await this.deps.db.query<{ outbound: number | string; inbound: number | string }>(
      `SELECT
        count(*) FILTER (WHERE direction='outbound')::int AS outbound,
        count(*) FILTER (WHERE direction='inbound')::int AS inbound
       FROM messages WHERE tenant_id=$1 AND created_at >= $2`,
      [tenantId, month.start],
    );
    return {
      plan: tenant.plan,
      limit: planLimits[tenant.plan] ?? 400,
      outbound: Number(result.rows[0]?.outbound ?? 0),
      inbound: Number(result.rows[0]?.inbound ?? 0),
    };
  }

  async updateSettings(
    tenantId: string,
    input: {
      name?: string;
      sector?: string;
      timezone?: string;
      locale?: 'en' | 'es';
      plan?: string;
      reminderHours?: number;
      cancellationWindowHours?: number;
      recoveryOfferTtlMinutes?: number;
      recoveryLevelTolerance?: number;
      autoRecovery?: boolean;
      whatsappPhoneNumberId?: string | null;
      whatsappDisplayPhone?: string | null;
    },
  ) {
    const current = await this.tenant(tenantId);
    const fields: string[] = [];
    const values: unknown[] = [];
    const add = (column: string, value: unknown) => {
      values.push(value);
      fields.push(`${column}=$${values.length}`);
    };
    if (input.name !== undefined) add('name', input.name.trim());
    if (input.sector !== undefined) add('sector', input.sector);
    if (input.timezone !== undefined) {
      if (!DateTime.now().setZone(input.timezone).isValid) throw badRequest('Invalid timezone');
      add('timezone', input.timezone);
    }
    if (input.locale !== undefined) add('locale', input.locale);
    if (input.plan !== undefined) add('plan', input.plan);
    if (input.reminderHours !== undefined) add('reminder_hours', Math.min(72, Math.max(1, input.reminderHours)));
    if (input.cancellationWindowHours !== undefined)
      add('cancellation_window_hours', Math.min(72, Math.max(0, input.cancellationWindowHours)));
    if (input.recoveryOfferTtlMinutes !== undefined)
      add('recovery_offer_ttl_minutes', Math.min(120, Math.max(1, input.recoveryOfferTtlMinutes)));
    if (input.recoveryLevelTolerance !== undefined)
      add('recovery_level_tolerance', Math.min(3, Math.max(0.1, input.recoveryLevelTolerance)));
    if (input.autoRecovery !== undefined) add('auto_recovery', input.autoRecovery);
    if (input.whatsappPhoneNumberId !== undefined) add('whatsapp_phone_number_id', input.whatsappPhoneNumberId);
    if (input.whatsappDisplayPhone !== undefined) add('whatsapp_display_phone', input.whatsappDisplayPhone);
    if (fields.length === 0) return current;
    values.push(tenantId);
    await this.deps.db.query(
      `UPDATE tenants SET ${fields.join(', ')}, updated_at=now() WHERE id=$${values.length}`,
      values,
    );
    return this.tenant(tenantId);
  }
}
