import type { Database } from '../db/database';
import type { Clock } from '../core/clock';
import type {
  LessonRow,
  ParticipantRow,
  StudentRow,
  TenantRow,
  UserRow,
  WeatherClosureRow,
} from '../db/rows';
import { badRequest, notFound } from '../core/errors';
import { newId } from '../core/crypto';
import { localMeta } from '../core/time';
import { audit } from './audit';
import { applyCreditDelta } from './credits';
import { notifyTx } from './notifications';
import { sectorPreset } from '../domain/sectors';
import { normalizeLocale, tr } from '../i18n/messages';
import type { MessageService } from './messages';

export interface WeatherWindowInput {
  startsAt: string;
  endsAt: string;
  resourceId?: string | null;
  reason?: string;
}

export class WeatherService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      messages: MessageService;
    },
  ) {}

  async preview(tenantId: string, input: WeatherWindowInput) {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime())) {
      throw badRequest('Invalid weather window');
    }
    if (endsAt <= startsAt) throw badRequest('The window must end after it starts');
    const values: unknown[] = [tenantId, startsAt, endsAt, this.deps.clock.now()];
    let resourceClause = '';
    if (input.resourceId) {
      values.push(input.resourceId);
      resourceClause = ` AND l.resource_id=$${values.length}`;
    }
    const lessons = await this.deps.db.query<
      LessonRow & { resource_name: string | null; participants: number | string }
    >(
      `SELECT l.*, r.name AS resource_name,
        (SELECT count(*)::int FROM lesson_participants p
          WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed')) AS participants
       FROM lessons l LEFT JOIN resources r ON r.id=l.resource_id
       WHERE l.tenant_id=$1 AND l.status NOT IN ('cancelled','completed')
         AND l.starts_at < $3 AND l.ends_at > $2 AND l.starts_at > $4
         ${resourceClause}
       ORDER BY l.starts_at ASC`,
      values,
    );
    return {
      lessons: lessons.rows.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        startsAt: lesson.starts_at,
        endsAt: lesson.ends_at,
        resource: lesson.resource_name,
        participants: Number(lesson.participants),
        priceCents: lesson.price_cents,
      })),
      lessonCount: lessons.rows.length,
      studentCount: lessons.rows.reduce((sum, lesson) => sum + Number(lesson.participants), 0),
      creditsToIssue: lessons.rows.reduce((sum, lesson) => sum + Number(lesson.participants), 0),
      valueAtRiskCents: lessons.rows.reduce(
        (sum, lesson) => sum + Number(lesson.participants) * lesson.price_cents,
        0,
      ),
    };
  }

  async create(tenant: TenantRow, actor: UserRow, input: WeatherWindowInput) {
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime())) {
      throw badRequest('Invalid weather window');
    }
    if (endsAt <= startsAt) throw badRequest('The window must end after it starts');
    if (endsAt <= now) throw badRequest('The selected window is in the past');
    const preset = sectorPreset(tenant.sector);
    const reason = input.reason?.trim() || tr(locale, preset.weatherReason);

    const result = await this.deps.db.transaction(async (tx) => {
      const values: unknown[] = [tenant.id, startsAt, endsAt, now];
      let resourceClause = '';
      if (input.resourceId) {
        values.push(input.resourceId);
        resourceClause = ` AND l.resource_id=$${values.length}`;
      }
      const lessonsResult = await tx.query<
        LessonRow & { resource_name: string | null; participants: number | string }
      >(
        `SELECT l.*, r.name AS resource_name,
          (SELECT count(*)::int FROM lesson_participants p
            WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed')) AS participants
         FROM lessons l LEFT JOIN resources r ON r.id=l.resource_id
         WHERE l.tenant_id=$1 AND l.status NOT IN ('cancelled','completed')
           AND l.starts_at < $3 AND l.ends_at > $2 AND l.starts_at > $4
           ${resourceClause}
         ORDER BY l.starts_at ASC, l.id ASC
         FOR UPDATE OF l`,
        values,
      );
      if (lessonsResult.rows.length === 0) {
        throw badRequest('No bookable sessions fall inside this window');
      }
      const closureId = newId();
      await tx.query(
        `INSERT INTO weather_closures
          (id, tenant_id, resource_id, starts_at, ends_at, reason, created_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [closureId, tenant.id, input.resourceId ?? null, startsAt, endsAt, reason, actor.id, now],
      );

      let studentsNotified = 0;
      let creditsIssued = 0;
      for (const lesson of lessonsResult.rows) {
        await tx.query(
          `UPDATE lessons SET status='cancelled', cancellation_reason=$1, weather_closure_id=$2, updated_at=now()
           WHERE id=$3`,
          [reason, closureId, lesson.id],
        );
        await tx.query(
          `UPDATE recovery_campaigns SET status='cancelled', closed_at=$1
           WHERE lesson_id=$2 AND status='active'`,
          [now, lesson.id],
        );
        await tx.query(
          `UPDATE recovery_offers SET status='superseded', responded_at=$1
           WHERE lesson_id=$2 AND status IN ('sent','queued')`,
          [now, lesson.id],
        );
        const participants = await tx.query<ParticipantRow & { full_name: string; phone_e164: string }>(
          `SELECT lp.*, s.full_name, s.phone_e164
           FROM lesson_participants lp JOIN students s ON s.id=lp.student_id
           WHERE lp.lesson_id=$1 AND lp.status IN ('pending','confirmed')`,
          [lesson.id],
        );
        const local = localMeta(lesson.starts_at, tenant.timezone, locale);
        for (const participant of participants.rows) {
          await tx.query(
            `UPDATE lesson_participants
             SET status='cancelled', cancelled_at=$1, cancellation_reason='weather', updated_at=now()
             WHERE id=$2`,
            [now, participant.id],
          );
          await applyCreditDelta(tx, {
            tenantId: tenant.id,
            studentId: participant.student_id,
            delta: 1,
            reason: 'weather_credit',
            referenceType: 'weather_closure',
            referenceId: closureId,
            createdBy: actor.id,
            metadata: { lessonId: lesson.id, participantId: participant.id },
          });
          creditsIssued += 1;
          studentsNotified += 1;
          const firstName = participant.full_name.split(' ')[0];
          const location = lesson.resource_name ?? tr(locale, preset.resourceLabel);
          const reasonLower = reason.charAt(0).toLowerCase() + reason.slice(1);
          await this.deps.messages.queueOutboundTx(tx, {
            tenantId: tenant.id,
            studentId: participant.student_id,
            body: tr(
              locale,
              'Hi {firstName}, {location} is unavailable for {reason}. Your {title} on {date} at {time} was cancelled and 1 lesson credit is now in your wallet.',
              {
                firstName,
                location,
                reason: reasonLower,
                title: lesson.title,
                date: local.longDate,
                time: local.time,
              },
            ),
            templateName: 'weather_credit',
            templateParams: [firstName, location, reason, lesson.title, local.longDate, local.time],
            templateLanguage: locale,
          });
        }
      }
      await tx.query(
        `UPDATE weather_closures
         SET lessons_cancelled=$1, students_notified=$2, credits_issued=$3
         WHERE id=$4`,
        [lessonsResult.rows.length, studentsNotified, creditsIssued, closureId],
      );
      await notifyTx(tx, {
        tenantId: tenant.id,
        type: 'weather',
        title: tr(locale, '{label}: {count} sessions cancelled', {
          label: tr(locale, preset.weatherLabel),
          count: lessonsResult.rows.length,
        }),
        body: tr(locale, '{students} students notified · {credits} credits issued automatically.', {
          students: studentsNotified,
          credits: creditsIssued,
        }),
        link: '/calendar',
      });
      await audit(tx, {
        tenantId: tenant.id,
        actorUserId: actor.id,
        action: 'weather.closure_created',
        entityType: 'weather_closure',
        entityId: closureId,
        metadata: {
          lessons: lessonsResult.rows.length,
          students: studentsNotified,
          credits: creditsIssued,
        },
      });
      return {
        id: closureId,
        reason,
        startsAt,
        endsAt,
        lessonsCancelled: lessonsResult.rows.length,
        studentsNotified,
        creditsIssued,
        valueProtectedCents: lessonsResult.rows.reduce(
          (sum, lesson) => sum + Number(lesson.participants) * lesson.price_cents,
          0,
        ),
      };
    });
    return result;
  }

  async list(tenantId: string, limit = 20) {
    const result = await this.deps.db.query<WeatherClosureRow & { resource_name: string | null; actor_name: string | null }>(
      `SELECT w.*, r.name AS resource_name, u.full_name AS actor_name
       FROM weather_closures w
       LEFT JOIN resources r ON r.id=w.resource_id
       LEFT JOIN users u ON u.id=w.created_by
       WHERE w.tenant_id=$1
       ORDER BY w.created_at DESC LIMIT $2`,
      [tenantId, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      reason: row.reason,
      resource: row.resource_name,
      lessonsCancelled: row.lessons_cancelled,
      studentsNotified: row.students_notified,
      creditsIssued: row.credits_issued,
      createdBy: row.actor_name,
      createdAt: row.created_at,
    }));
  }

  async get(tenantId: string, id: string) {
    const result = await this.deps.db.query<WeatherClosureRow>(
      'SELECT * FROM weather_closures WHERE tenant_id=$1 AND id=$2',
      [tenantId, id],
    );
    if (!result.rows[0]) throw notFound('Weather closure not found');
    return result.rows[0];
  }
}
