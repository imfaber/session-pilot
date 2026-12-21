import type { Database, SqlClient } from '../db/database';
import type { Clock } from '../core/clock';
import type {
  LessonRow,
  ParticipantRow,
  StudentRow,
  TenantRow,
  UserRow,
} from '../db/rows';
import { num } from '../db/rows';
import { badRequest, conflict, notFound } from '../core/errors';
import { newId } from '../core/crypto';
import { cancellationOutcome } from '../domain/cancellation';
import { levelBalance } from '../domain/levels';
import { localMeta } from '../core/time';
import { normalizeLocale, tr } from '../i18n/messages';
import { audit } from './audit';
import { applyCreditDelta } from './credits';
import { notify, notifyTx } from './notifications';
import { mapLesson, mapParticipant } from './presenters';
import type { MessageService } from './messages';
import type { RecoveryService } from './recovery';

export interface CreateLessonInput {
  title: string;
  coachId?: string;
  resourceId?: string | null;
  kind?: 'individual' | 'group' | 'clinic';
  startsAt: string;
  endsAt: string;
  capacity: number;
  levelMin?: number;
  levelMax?: number;
  priceCents?: number;
  notes?: string | null;
  repeatWeeks?: number;
  participants?: Array<{ studentId: string }>;
}

interface LessonListRow extends LessonRow {
  coach_name: string;
  resource_name: string | null;
  resource_indoor: boolean | null;
  resource_surface: string | null;
  seats_taken: number | string;
}

interface ParticipantListRow extends ParticipantRow {
  full_name: string;
  level: string | number;
  phone_e164: string;
}

export class LessonService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      messages: MessageService;
      recovery: RecoveryService;
    },
  ) {}

  async list(
    tenantId: string,
    params: { from: string; to: string; coachId?: string; status?: string },
  ) {
    const clauses = ['l.tenant_id=$1', 'l.starts_at < $3', 'l.ends_at > $2'];
    const values: unknown[] = [tenantId, params.from, params.to];
    if (params.coachId && params.coachId !== 'all') {
      values.push(params.coachId);
      clauses.push(`l.coach_id=$${values.length}`);
    }
    if (params.status && params.status !== 'all') {
      values.push(params.status);
      clauses.push(`l.status=$${values.length}`);
    }
    const lessons = await this.deps.db.query<LessonListRow>(
      `SELECT l.*, u.full_name AS coach_name,
              r.name AS resource_name, r.indoor AS resource_indoor, r.surface AS resource_surface,
              (SELECT count(*)::int FROM lesson_participants p
                WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed','attended')) AS seats_taken
       FROM lessons l
       JOIN users u ON u.id=l.coach_id
       LEFT JOIN resources r ON r.id=l.resource_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY l.starts_at ASC`,
      values,
    );
    if (lessons.rows.length === 0) return [];
    const placeholders = lessons.rows.map((_, index) => `$${index + 2}`).join(',');
    const participants = await this.deps.db.query<ParticipantListRow>(
      `SELECT lp.*, s.full_name, s.level, s.phone_e164
       FROM lesson_participants lp JOIN students s ON s.id=lp.student_id
       WHERE lp.tenant_id=$1 AND lp.lesson_id IN (${placeholders})
       ORDER BY s.full_name`,
      [tenantId, ...lessons.rows.map((lesson) => lesson.id)],
    );
    const byLesson = new Map<string, ParticipantListRow[]>();
    for (const participant of participants.rows) {
      const list = byLesson.get(participant.lesson_id) ?? [];
      list.push(participant);
      byLesson.set(participant.lesson_id, list);
    }
    return lessons.rows.map((row) => {
      const mappedParticipants = (byLesson.get(row.id) ?? []).map((participant) =>
        mapParticipant(participant, participant),
      );
      return mapLesson(row, {
        coachName: row.coach_name,
        resource: row.resource_name
          ? {
              id: row.resource_id as string,
              name: row.resource_name,
              indoor: row.resource_indoor ?? false,
              surface: row.resource_surface,
            }
          : null,
        participants: mappedParticipants,
        openSeats: Math.max(0, row.capacity - Number(row.seats_taken)),
      });
    });
  }

  async get(tenantId: string, lessonId: string) {
    const result = await this.deps.db.query<LessonListRow>(
      `SELECT l.*, u.full_name AS coach_name,
              r.name AS resource_name, r.indoor AS resource_indoor, r.surface AS resource_surface,
              (SELECT count(*)::int FROM lesson_participants p
                WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed','attended')) AS seats_taken
       FROM lessons l
       JOIN users u ON u.id=l.coach_id
       LEFT JOIN resources r ON r.id=l.resource_id
       WHERE l.tenant_id=$1 AND l.id=$2`,
      [tenantId, lessonId],
    );
    const lesson = result.rows[0];
    if (!lesson) throw notFound('Lesson not found');
    const participants = await this.deps.db.query<ParticipantListRow>(
      `SELECT lp.*, s.full_name, s.level, s.phone_e164
       FROM lesson_participants lp JOIN students s ON s.id=lp.student_id
       WHERE lp.tenant_id=$1 AND lp.lesson_id=$2
       ORDER BY s.full_name`,
      [tenantId, lessonId],
    );
    const mappedParticipants = participants.rows.map((row) => mapParticipant(row, row));
    const lessonDto = mapLesson(lesson, {
      coachName: lesson.coach_name,
      resource: lesson.resource_name
        ? {
            id: lesson.resource_id as string,
            name: lesson.resource_name,
            indoor: lesson.resource_indoor ?? false,
            surface: lesson.resource_surface,
          }
        : null,
      participants: mappedParticipants,
      openSeats: Math.max(0, lesson.capacity - Number(lesson.seats_taken)),
    });
    const activeLevels = mappedParticipants
      .filter((participant) => ['pending', 'confirmed', 'attended'].includes(participant.status))
      .map((participant) => participant.level)
      .filter((level): level is number => level !== null);
    return { ...lessonDto, balance: levelBalance(activeLevels) };
  }

  async create(tenant: TenantRow, actor: UserRow, input: CreateLessonInput) {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime())) {
      throw badRequest('Invalid lesson dates');
    }
    if (endsAt <= startsAt) throw badRequest('Lesson must end after it starts');
    if (startsAt.getTime() < this.deps.clock.now().getTime() - 60_000) {
      throw badRequest('Cannot create a lesson in the past');
    }
    if (input.capacity < 1) throw badRequest('Capacity must be at least 1');
    const coachId = input.coachId ?? actor.id;
    const repeatWeeks = Math.min(12, Math.max(1, input.repeatWeeks ?? 1));
    const seriesId = repeatWeeks > 1 ? newId() : null;

    const createdIds: string[] = [];
    await this.deps.db.transaction(async (tx) => {
      const coach = await tx.query<UserRow>('SELECT * FROM users WHERE tenant_id=$1 AND id=$2 AND active=true', [
        tenant.id,
        coachId,
      ]);
      if (!coach.rows[0]) throw notFound('Coach not found');
      if (input.resourceId) {
        const resource = await tx.query('SELECT id FROM resources WHERE tenant_id=$1 AND id=$2 AND active=true', [
          tenant.id,
          input.resourceId,
        ]);
        if (!resource.rows[0]) throw notFound('Resource not found');
      }

      for (let week = 0; week < repeatWeeks; week += 1) {
        const occurrenceStart = new Date(startsAt.getTime() + week * 7 * 86_400_000);
        const occurrenceEnd = new Date(endsAt.getTime() + week * 7 * 86_400_000);
        await this.assertNoConflict(tx, {
          tenantId: tenant.id,
          cohortId: coachId,
          resourceId: input.resourceId ?? null,
          startsAt: occurrenceStart,
          endsAt: occurrenceEnd,
        });
        const lessonId = newId();
        await tx.query(
          `INSERT INTO lessons
            (id, tenant_id, coach_id, resource_id, series_id, title, kind, starts_at, ends_at,
             capacity, level_min, level_max, price_cents, notes, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'scheduled')`,
          [
            lessonId,
            tenant.id,
            coachId,
            input.resourceId ?? null,
            seriesId,
            input.title.trim(),
            input.kind ?? 'group',
            occurrenceStart,
            occurrenceEnd,
            input.capacity,
            input.levelMin ?? 1,
            input.levelMax ?? 5,
            input.priceCents ?? 3500,
            input.notes ?? null,
          ],
        );
        if (input.participants?.length) {
          if (input.participants.length > input.capacity) {
            throw badRequest('More participants than seats');
          }
          for (const participant of input.participants) {
            await this.addParticipantTx(tx, tenant.id, lessonId, participant.studentId, {
              startsAt: occurrenceStart,
              endsAt: occurrenceEnd,
              capacity: input.capacity,
            });
          }
        }
        await this.scheduleLessonJobs(tx, tenant, lessonId, occurrenceStart, occurrenceEnd, repeatWeeks === 1);
        createdIds.push(lessonId);
      }
    });
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: actor.id,
      action: 'lesson.created',
      entityType: 'lesson',
      entityId: createdIds[0],
      metadata: { count: createdIds.length, repeatWeeks },
    });
    return repeatWeeks === 1 ? this.get(tenant.id, createdIds[0]) : { ids: createdIds, count: createdIds.length };
  }

  private async assertNoConflict(
    tx: SqlClient,
    params: {
      tenantId: string;
      cohortId: string;
      resourceId: string | null;
      startsAt: Date;
      endsAt: Date;
    },
  ): Promise<void> {
    const coachConflict = await tx.query(
      `SELECT id FROM lessons
       WHERE tenant_id=$1 AND coach_id=$2 AND status NOT IN ('cancelled','completed')
         AND starts_at < $4 AND ends_at > $3
       LIMIT 1`,
      [params.tenantId, params.cohortId, params.startsAt, params.endsAt],
    );
    if (coachConflict.rows[0]) throw conflict('The coach already has a session in this time range');
    if (params.resourceId) {
      const resourceConflict = await tx.query(
        `SELECT id FROM lessons
         WHERE tenant_id=$1 AND resource_id=$2 AND status NOT IN ('cancelled','completed')
           AND starts_at < $4 AND ends_at > $3
         LIMIT 1`,
        [params.tenantId, params.resourceId, params.startsAt, params.endsAt],
      );
      if (resourceConflict.rows[0]) throw conflict('The court/room is already booked in this time range');
    }
  }

  private async addParticipantTx(
    tx: SqlClient,
    tenantId: string,
    lessonId: string,
    studentId: string,
    lesson: { startsAt: Date; endsAt: Date; capacity: number },
  ): Promise<ParticipantRow> {
    const lessonRow = await tx.query<LessonRow>(
      'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
      [tenantId, lessonId],
    );
    const row = lessonRow.rows[0];
    if (!row) throw notFound('Lesson not found');
    if (['cancelled', 'completed'].includes(row.status)) throw conflict('This lesson is not bookable');
    if (!lessonRow) throw notFound('Lesson not found');
    const student = await tx.query<StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [tenantId, studentId],
    );
    if (!student.rows[0]) throw notFound('Student not found');
    if (student.rows[0].status === 'archived') throw conflict('Student is archived');

    const seats = await tx.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM lesson_participants
       WHERE lesson_id=$1 AND status IN ('pending','confirmed','attended')`,
      [lessonId],
    );
    if (Number(seats.rows[0]?.count ?? 0) >= row.capacity) throw conflict('This lesson is full');

    const overlap = await tx.query(
      `SELECT l.id FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.student_id=$1 AND lp.tenant_id=$2 AND lp.status IN ('pending','confirmed')
         AND l.status NOT IN ('cancelled','completed')
         AND l.starts_at < $4 AND l.ends_at > $3 AND l.id <> $5
       LIMIT 1`,
      [studentId, tenantId, lesson.startsAt, lesson.endsAt, lessonId],
    );
    if (overlap.rows[0]) throw conflict('Student already has an overlapping session');

    const existing = await tx.query(
      'SELECT id FROM lesson_participants WHERE lesson_id=$1 AND student_id=$2',
      [lessonId, studentId],
    );
    if (existing.rows[0]) throw conflict('Student is already on this lesson');

    const creditApplied = student.rows[0].credit_balance > 0;
    const participantId = newId();
    await tx.query(
      `INSERT INTO lesson_participants
        (id, tenant_id, lesson_id, student_id, status, credit_applied, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'pending',$5,now(),now())`,
      [participantId, tenantId, lessonId, studentId, creditApplied],
    );
    if (creditApplied) {
      await applyCreditDelta(tx, {
        tenantId,
        studentId,
        delta: -1,
        reason: 'lesson_booking',
        referenceType: 'lesson',
        referenceId: lessonId,
        metadata: { participantId },
      });
    }
    await tx.query(
      "UPDATE lessons SET status=CASE WHEN status='confirmed' THEN 'scheduled' ELSE status END, updated_at=now() WHERE id=$1",
      [lessonId],
    );
    return (await tx.query<ParticipantRow>('SELECT * FROM lesson_participants WHERE id=$1', [participantId])).rows[0];
  }

  async addParticipant(tenantId: string, lessonId: string, studentId: string, actor: UserRow) {
    const participant = await this.deps.db.transaction(async (tx) => {
      const lesson = await tx.query<LessonRow>('SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2', [
        tenantId,
        lessonId,
      ]);
      if (!lesson.rows[0]) throw notFound('Lesson not found');
      return this.addParticipantTx(tx, tenantId, lessonId, studentId, {
        startsAt: lesson.rows[0].starts_at,
        endsAt: lesson.rows[0].ends_at,
        capacity: lesson.rows[0].capacity,
      });
    });
    await audit(this.deps.db, {
      tenantId,
      actorUserId: actor.id,
      action: 'participant.added',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: { studentId },
    });
    return participant.id;
  }

  async cancelParticipant(
    tenant: TenantRow,
    lessonId: string,
    participantId: string,
    actor: UserRow | null,
    reason = 'cancelled_by_student',
    source: 'dashboard' | 'whatsapp' | 'manager' = 'dashboard',
  ) {
    const now = this.deps.clock.now();
    const locale = normalizeLocale(tenant.locale);
    const outcome = await this.deps.db.transaction(async (tx) => {
      const lessonResult = await tx.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, lessonId],
      );
      const lesson = lessonResult.rows[0];
      if (!lesson) throw notFound('Lesson not found');
      if (['cancelled', 'completed'].includes(lesson.status)) throw conflict('This lesson is already closed');
      if (lesson.starts_at <= now) throw conflict('This lesson has already started; mark it completed instead');
      const participantResult = await tx.query<ParticipantRow>(
        'SELECT * FROM lesson_participants WHERE tenant_id=$1 AND lesson_id=$2 AND id=$3 FOR UPDATE',
        [tenant.id, lessonId, participantId],
      );
      const participant = participantResult.rows[0];
      if (!participant) throw notFound('Participant not found');
      if (!['pending', 'confirmed'].includes(participant.status)) {
        throw conflict('This booking is no longer active');
      }
      const student = await tx.query<StudentRow>(
        'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
        [tenant.id, participant.student_id],
      );
      const studentRow = student.rows[0];
      if (!studentRow) throw notFound('Student not found');

      const policy = cancellationOutcome({
        startsAt: lesson.starts_at,
        now,
        windowHours: tenant.cancellation_window_hours,
        creditApplied: participant.credit_applied,
      });
      await tx.query(
        `UPDATE lesson_participants
         SET status='cancelled', cancelled_at=$1, cancellation_reason=$2, updated_at=now()
         WHERE id=$3`,
        [now, reason, participantId],
      );
      if (policy.creditGranted) {
        await applyCreditDelta(tx, {
          tenantId: tenant.id,
          studentId: participant.student_id,
          delta: 1,
          reason: policy.reason,
          referenceType: 'lesson',
          referenceId: lessonId,
          createdBy: actor?.id,
          metadata: { participantId },
        });
      }
      const activeSeats = await tx.query<{ count: number | string }>(
        `SELECT count(*)::int AS count FROM lesson_participants
         WHERE lesson_id=$1 AND status IN ('pending','confirmed','attended')`,
        [lessonId],
      );
      if (Number(activeSeats.rows[0]?.count ?? 0) < lesson.capacity) {
        await tx.query("UPDATE lessons SET status='vacant', updated_at=now() WHERE id=$1", [lessonId]);
      }

      const firstName = studentRow.full_name.split(' ')[0];
      const local = localMeta(lesson.starts_at, tenant.timezone, locale);
      const creditLine = policy.creditGranted
        ? tr(locale, ' Your lesson credit is back in your wallet.')
        : policy.late
          ? tr(locale, ' As this was inside the {hours}h window, the credit is not refunded.', {
              hours: tenant.cancellation_window_hours,
            })
          : '';
      const messageBody = tr(locale, 'Hi {firstName}, your spot for {title} on {date} at {time} is cancelled.{creditLine}', {
        firstName,
        title: lesson.title,
        date: local.longDate,
        time: local.time,
        creditLine,
      });
      await this.deps.messages.queueOutboundTx(tx, {
        tenantId: tenant.id,
        studentId: participant.student_id,
        body: messageBody,
      });
      await notifyTx(tx, {
        tenantId: tenant.id,
        type: 'recovery',
        title: tr(locale, '{student} cancelled {title}', {
          student: studentRow.full_name,
          title: lesson.title,
        }),
        body: tr(locale, 'Recovery engine is looking for a replacement for {date} at {time}.', {
          date: local.longDate,
          time: local.time,
        }),
        link: '/recovery',
      });
      return { policy, student: studentRow, lesson };
    });

    let campaignId: string | null = null;
    if (tenant.auto_recovery) {
      try {
        const campaign = await this.deps.recovery.startCampaign({
          tenant,
          lessonId,
          vacatedParticipantId: participantId,
          reason,
          actorUserId: actor?.id ?? null,
        });
        campaignId = campaign?.id ?? null;
      } catch {
        // The seat remains vacant and can be retried from the dashboard.
      }
    }
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: actor?.id,
      action: 'participant.cancelled',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: {
        participantId,
        reason,
        source,
        cancellation: outcome.policy.reason,
        late: outcome.policy.late,
        creditGranted: outcome.policy.creditGranted,
        campaignId,
      },
    });
    const localizedMessage = outcome.policy.late
      ? tr(locale, 'Cancelled inside the {hours}h window — the lesson credit is not refunded.', {
          hours: tenant.cancellation_window_hours,
        })
      : outcome.policy.creditGranted
        ? tr(locale, 'Cancelled on time — the lesson credit has been returned to the wallet.')
        : tr(locale, 'Cancelled on time.');
    return {
      participantId,
      campaignId,
      creditGranted: outcome.policy.creditGranted,
      late: outcome.policy.late,
      message: localizedMessage,
    };
  }

  async remove(tenantId: string, lessonId: string, actor: UserRow | null) {
    const result = await this.deps.db.transaction(async (tx) => {
      const existing = await tx.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenantId, lessonId],
      );
      const lesson = existing.rows[0];
      if (!lesson) throw notFound('Lesson not found');
      const bookings = await tx.query<ParticipantRow>(
        `SELECT * FROM lesson_participants
         WHERE tenant_id=$1 AND lesson_id=$2 AND status IN ('pending','confirmed') AND credit_applied=true
         ORDER BY created_at ASC, id ASC
         FOR UPDATE`,
        [tenantId, lessonId],
      );
      let refundedCredits = 0;
      for (const participant of bookings.rows) {
        await applyCreditDelta(tx, {
          tenantId,
          studentId: participant.student_id,
          delta: 1,
          reason: 'lesson_deleted',
          referenceType: 'lesson',
          referenceId: lessonId,
          createdBy: actor?.id ?? null,
          metadata: { participantId: participant.id },
        });
        refundedCredits += 1;
      }
      await tx.query(
        `UPDATE jobs SET status='cancelled', updated_at=now()
         WHERE tenant_id=$1 AND type IN ('lesson.reminder','lesson.complete')
           AND payload->>'lessonId'=$2 AND status IN ('pending','running')`,
        [tenantId, lessonId],
      );
      await tx.query('DELETE FROM lessons WHERE tenant_id=$1 AND id=$2', [tenantId, lessonId]);
      return { lesson, refundedCredits };
    });
    await audit(this.deps.db, {
      tenantId,
      actorUserId: actor?.id ?? null,
      action: 'lesson.deleted',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: {
        title: result.lesson.title,
        startsAt: result.lesson.starts_at,
        refundedCredits: result.refundedCredits,
      },
    });
    return { ok: true, refundedCredits: result.refundedCredits };
  }

  async sendReminders(tenant: TenantRow, lessonId: string, actor: UserRow | null, force = false) {
    const locale = normalizeLocale(tenant.locale);
    const lesson = await this.get(tenant.id, lessonId);
    if (['cancelled', 'completed'].includes(lesson.status)) {
      throw conflict('Cannot remind participants of a closed lesson');
    }
    const now = this.deps.clock.now();
    const participants = await this.deps.db.query<ParticipantRow & { full_name: string; opt_in_at: Date | null; opt_out_at: Date | null }>(
      `SELECT lp.*, s.full_name, s.opt_in_at, s.opt_out_at
       FROM lesson_participants lp JOIN students s ON s.id=lp.student_id
       WHERE lp.tenant_id=$1 AND lp.lesson_id=$2 AND lp.status IN ('pending','confirmed')
         AND s.opt_in_at IS NOT NULL AND s.opt_out_at IS NULL
         ${force ? '' : 'AND lp.reminder_sent_at IS NULL'}`,
      [tenant.id, lessonId],
    );
    const local = localMeta(lesson.startsAt, tenant.timezone, locale);
    let sent = 0;
    for (const participant of participants.rows) {
      const firstName = participant.full_name.split(' ')[0];
      const body = tr(locale, 'Hi {firstName}, quick check for your {title} on {date} at {time} with {coach}. Can you make it?', {
        firstName,
        title: lesson.title,
        date: local.longDate,
        time: local.time,
        coach: lesson.coach.name,
      });
      await this.deps.messages.sendButtons(
        tenant.id,
        participant.student_id,
        body,
        [
          { id: `confirm_${participant.id}`, title: tr(locale, 'Confirm') },
          { id: `cancel_${participant.id}`, title: tr(locale, 'Cancel') },
        ],
        {
          templateName: 'lesson_reminder',
          templateParams: [firstName, lesson.title, local.longDate, local.time],
          templateLanguage: locale,
        },
      );
      await this.deps.db.query(
        'UPDATE lesson_participants SET reminder_sent_at=$1, updated_at=now() WHERE id=$2',
        [now, participant.id],
      );
      sent += 1;
    }
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: actor?.id,
      action: 'lesson.reminders_sent',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: { sent, force },
    });
    return { sent };
  }

  async complete(tenant: TenantRow, lessonId: string, actor: UserRow | null) {
    const now = this.deps.clock.now();
    await this.deps.db.transaction(async (tx) => {
      const lesson = await tx.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, lessonId],
      );
      if (!lesson.rows[0]) throw notFound('Lesson not found');
      if (lesson.rows[0].status === 'cancelled') throw conflict('Cancelled lessons cannot be completed');
      await tx.query("UPDATE lessons SET status='completed', updated_at=now() WHERE id=$1", [lessonId]);
      await tx.query(
        `UPDATE lesson_participants
         SET status='attended', updated_at=now()
         WHERE lesson_id=$1 AND status IN ('pending','confirmed')`,
        [lessonId],
      );
      await notifyTx(tx, {
        tenantId: tenant.id,
        type: 'feedback',
        title: tr(normalizeLocale(tenant.locale), 'How did {title} go?', { title: lesson.rows[0].title }),
        body: tr(
          normalizeLocale(tenant.locale),
          'Calibrate the group with a 10-second level check for each student.',
        ),
        link: '/students',
      });
    });
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: actor?.id,
      action: 'lesson.completed',
      entityType: 'lesson',
      entityId: lessonId,
    });
    return this.get(tenant.id, lessonId);
  }

  private async scheduleLessonJobs(
    tx: SqlClient,
    tenant: TenantRow,
    lessonId: string,
    startsAt: Date,
    endsAt: Date,
    single: boolean,
  ): Promise<void> {
    const now = this.deps.clock.now();
    const reminderAt = new Date(startsAt.getTime() - tenant.reminder_hours * 3_600_000);
    const reminderRunAt = reminderAt > now ? reminderAt : new Date(now.getTime() + 5_000);
    if (startsAt > now) {
      await tx.query(
        `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
         VALUES ($1,$2,'lesson.reminder',$3,$4,$5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          newId(),
          tenant.id,
          reminderRunAt,
          JSON.stringify({ lessonId }),
          `reminder:${lessonId}`,
        ],
      );
    }
    const completeAt = new Date(endsAt.getTime() + 60 * 60 * 1000);
    if (completeAt > now) {
      await tx.query(
        `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
         VALUES ($1,$2,'lesson.complete',$3,$4,$5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [newId(), tenant.id, completeAt, JSON.stringify({ lessonId }), `complete:${lessonId}`],
      );
    }
    if (!single) {
      void tenant;
    }
  }

  async recentForCoach(tenantId: string, coachId: string, limit = 5) {
    const result = await this.deps.db.query<LessonListRow>(
      `SELECT l.*, u.full_name AS coach_name,
              r.name AS resource_name, r.indoor AS resource_indoor, r.surface AS resource_surface,
              (SELECT count(*)::int FROM lesson_participants p
                WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed','attended')) AS seats_taken
       FROM lessons l JOIN users u ON u.id=l.coach_id LEFT JOIN resources r ON r.id=l.resource_id
       WHERE l.tenant_id=$1 AND l.coach_id=$2 AND l.starts_at >= $3
       ORDER BY l.starts_at ASC LIMIT $4`,
      [tenantId, coachId, this.deps.clock.now(), limit],
    );
    return result.rows.map((row) =>
      mapLesson(row, {
        coachName: row.coach_name,
        openSeats: Math.max(0, row.capacity - Number(row.seats_taken)),
      }),
    );
  }

  async todaysSchedule(tenantId: string, from: Date, to: Date) {
    return this.list(tenantId, { from: from.toISOString(), to: to.toISOString() });
  }

  async markNoShow(tenantId: string, lessonId: string, participantId: string, actor: UserRow | null) {
    await this.deps.db.query(
      `UPDATE lesson_participants SET status='no_show', updated_at=now()
       WHERE tenant_id=$1 AND lesson_id=$2 AND id=$3 AND status IN ('pending','confirmed')`,
      [tenantId, lessonId, participantId],
    );
    await audit(this.deps.db, {
      tenantId,
      actorUserId: actor?.id,
      action: 'participant.no_show',
      entityType: 'lesson',
      entityId: lessonId,
      metadata: { participantId },
    });
    return this.get(tenantId, lessonId);
  }
}
