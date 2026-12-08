import type { Database } from '../db/database';
import type { Clock } from '../core/clock';
import type {
  CreditLedgerRow,
  LevelFeedbackRow,
  LessonRow,
  ParticipantRow,
  StudentRow,
  WaitlistRow,
} from '../db/rows';
import { num, parseJsonArray } from '../db/rows';
import { applyLevelFeedback, levelBalance, type LevelSignal } from '../domain/levels';
import { conflict, notFound } from '../core/errors';
import { newId } from '../core/crypto';
import { applyCreditDelta, mapLedger, mapStudent } from './credits';
import { audit } from './audit';
import { mapLesson, mapParticipant } from './presenters';

interface WaitlistRowLocal extends WaitlistRow {}

export interface CreateStudentInput {
  fullName: string;
  phone: string;
  email?: string | null;
  level?: number;
  yearsPractice?: number | null;
  weeklyFrequency?: number | null;
  preferredDays?: number[];
  preferredTimeStart?: string | null;
  preferredTimeEnd?: string | null;
  objectives?: string | null;
  notes?: string | null;
  creditBalance?: number;
  optIn?: boolean;
}

export class StudentService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
    },
  ) {}

  async list(
    tenantId: string,
    params: { search?: string; status?: string; levelMin?: number; levelMax?: number } = {},
  ) {
    const clauses = ['s.tenant_id=$1'];
    const values: unknown[] = [tenantId];
    if (params.status && params.status !== 'all') {
      values.push(params.status);
      clauses.push(`s.status=$${values.length}`);
    }
    if (params.search) {
      values.push(`%${params.search.toLowerCase()}%`);
      clauses.push(`(lower(s.full_name) LIKE $${values.length} OR s.phone_e164 LIKE $${values.length})`);
    }
    if (params.levelMin !== undefined) {
      values.push(params.levelMin);
      clauses.push(`s.level >= $${values.length}`);
    }
    if (params.levelMax !== undefined) {
      values.push(params.levelMax);
      clauses.push(`s.level <= $${values.length}`);
    }
    const now = this.deps.clock.now();
    values.push(now);
    const nowIndex = values.length;

    const rows = await this.deps.db.query<
      StudentRow & {
        next_lesson_at: Date | null;
        upcoming_count: number | string;
        waitlisted: boolean;
      }
    >(
      `SELECT s.*,
        (SELECT l.starts_at FROM lesson_participants lp
          JOIN lessons l ON l.id=lp.lesson_id
          WHERE lp.student_id=s.id AND lp.tenant_id=s.tenant_id
            AND lp.status IN ('pending','confirmed') AND l.starts_at > $${nowIndex}
          ORDER BY l.starts_at ASC LIMIT 1) AS next_lesson_at,
        (SELECT count(*)::int FROM lesson_participants lp
          JOIN lessons l ON l.id=lp.lesson_id
          WHERE lp.student_id=s.id AND lp.tenant_id=s.tenant_id
            AND lp.status IN ('pending','confirmed') AND l.starts_at > $${nowIndex}) AS upcoming_count,
        EXISTS (SELECT 1 FROM waitlist w WHERE w.student_id=s.id AND w.active) AS waitlisted
       FROM students s
       WHERE ${clauses.join(' AND ')}
       ORDER BY s.status ASC, s.full_name ASC`,
      values,
    );
    return rows.rows.map((row) => ({
      ...mapStudent(row),
      nextLessonAt: row.next_lesson_at,
      upcomingCount: Number(row.upcoming_count),
      waitlisted: row.waitlisted,
    }));
  }

  async get(tenantId: string, studentId: string) {
    const studentResult = await this.deps.db.query<StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [tenantId, studentId],
    );
    const student = studentResult.rows[0];
    if (!student) throw notFound('Student not found');

    const [ledger, feedback, upcoming, past, waitlist, offers] = await Promise.all([
      this.deps.db.query<CreditLedgerRow>(
        'SELECT * FROM credit_ledger WHERE tenant_id=$1 AND student_id=$2 ORDER BY created_at DESC LIMIT 25',
        [tenantId, studentId],
      ),
      this.deps.db.query<LevelFeedbackRow>(
        'SELECT * FROM level_feedback WHERE tenant_id=$1 AND student_id=$2 ORDER BY created_at DESC LIMIT 20',
        [tenantId, studentId],
      ),
      this.deps.db.query<ParticipantRow & LessonRow & { participant_id: string; participant_status: string; participant_credit: boolean }>(
        `SELECT l.*, lp.id AS participant_id, lp.status AS participant_status, lp.credit_applied AS participant_credit
         FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
         WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND l.starts_at >= $3
           AND lp.status IN ('pending','confirmed')
         ORDER BY l.starts_at ASC LIMIT 12`,
        [tenantId, studentId, this.deps.clock.now()],
      ),
      this.deps.db.query<LessonRow & { participant_status: string }>(
        `SELECT l.*, lp.status AS participant_status
         FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
         WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND l.starts_at < $3
         ORDER BY l.starts_at DESC LIMIT 12`,
        [tenantId, studentId, this.deps.clock.now()],
      ),
      this.deps.db.query<WaitlistRow>(
        'SELECT * FROM waitlist WHERE tenant_id=$1 AND student_id=$2 AND active=true LIMIT 1',
        [tenantId, studentId],
      ),
      this.deps.db.query<{
        id: string;
        status: string;
        created_at: Date;
        closed_at: Date | null;
        lesson_title: string;
        starts_at: Date;
      }>(
        `SELECT c.id, c.status, c.created_at, c.closed_at, l.title AS lesson_title, l.starts_at
         FROM recovery_offers o
         JOIN recovery_campaigns c ON c.id=o.campaign_id
         JOIN lessons l ON l.id=c.lesson_id
         WHERE o.tenant_id=$1 AND o.student_id=$2
         ORDER BY o.created_at DESC LIMIT 10`,
        [tenantId, studentId],
      ),
    ]);

    const attended = past.rows.filter((row) => row.participant_status === 'attended').length;
    const cancelled = past.rows.filter((row) => row.participant_status === 'cancelled').length;
    const levels = past.rows
      .filter((row) => ['attended', 'confirmed'].includes(row.participant_status))
      .map((row) => num(row.level_min, 1));

    return {
      ...mapStudent(student),
      analytics: {
        attendedLast12: attended,
        cancelledLast12: cancelled,
        balanceSample: levelBalance(levels),
        creditsOutstanding: student.credit_balance,
      },
      ledger: ledger.rows.map(mapLedger),
      feedback: feedback.rows.map((row) => ({
        id: row.id,
        signal: row.signal,
        scoreBefore: num(row.score_before),
        scoreAfter: num(row.score_after),
        source: row.source,
        lessonId: row.lesson_id,
        createdAt: row.created_at,
      })),
      upcoming: upcoming.rows.map((row) =>
        mapLesson(row, {
          participants: [
            mapParticipant(
              {
                ...(row as unknown as ParticipantRow),
                id: row.participant_id,
                status: row.participant_status,
                credit_applied: row.participant_credit,
              },
              student,
            ),
          ],
        }),
      ),
      past: past.rows.map((row) =>
        mapLesson(row, {
          participants: [mapParticipant({ ...(row as unknown as ParticipantRow), status: row.participant_status }, student)],
        }),
      ),
      waitlist: waitlist.rows[0]
        ? {
            id: waitlist.rows[0].id,
            preferredDays: parseJsonArray(waitlist.rows[0].preferred_days),
            preferredTimeStart: waitlist.rows[0].preferred_time_start,
            preferredTimeEnd: waitlist.rows[0].preferred_time_end,
            levelMin: num(waitlist.rows[0].level_min),
            levelMax: num(waitlist.rows[0].level_max),
            notes: waitlist.rows[0].notes,
          }
        : null,
      offers: offers.rows.map((row) => ({
        id: row.id,
        status: row.status,
        createdAt: row.created_at,
        closedAt: row.closed_at,
        lessonTitle: row.lesson_title,
        startsAt: row.starts_at,
      })),
    };
  }

  async create(tenantId: string, input: CreateStudentInput, actorUserId?: string) {
    const phone = normalizePhone(input.phone);
    const now = this.deps.clock.now();
    const id = newId();
    const creditBalance = Math.max(0, input.creditBalance ?? 0);
    try {
      await this.deps.db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO students
            (id, tenant_id, full_name, phone_e164, email, level, level_source, years_practice,
             weekly_frequency, preferred_days, preferred_time_start, preferred_time_end,
             objectives, notes, credit_balance, opt_in_at, consent_source, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,'manual',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17)`,
          [
            id,
            tenantId,
            input.fullName.trim(),
            phone,
            input.email ?? null,
            input.level ?? 3,
            input.yearsPractice ?? null,
            input.weeklyFrequency ?? null,
            JSON.stringify(input.preferredDays ?? []),
            input.preferredTimeStart ?? null,
            input.preferredTimeEnd ?? null,
            input.objectives ?? null,
            input.notes ?? null,
            0,
            input.optIn === false ? null : now,
            input.optIn === false ? null : 'dashboard',
            now,
          ],
        );
        if (creditBalance > 0) {
          await applyCreditDelta(tx, {
            tenantId,
            studentId: id,
            delta: creditBalance,
            reason: 'opening_balance',
            createdBy: actorUserId,
          });
        }
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw conflict('A student with this phone number already exists');
      }
      throw error;
    }
    await audit(this.deps.db, {
      tenantId,
      actorUserId,
      action: 'student.created',
      entityType: 'student',
      entityId: id,
    });
    return this.get(tenantId, id);
  }

  async update(
    tenantId: string,
    studentId: string,
    input: Partial<CreateStudentInput> & { status?: string; levelSource?: string },
    actorUserId?: string,
  ) {
    const fields: string[] = [];
    const values: unknown[] = [];
    const add = (column: string, value: unknown) => {
      values.push(value);
      fields.push(`${column}=$${values.length}`);
    };
    if (input.fullName !== undefined) add('full_name', input.fullName.trim());
    if (input.phone !== undefined) add('phone_e164', normalizePhone(input.phone));
    if (input.email !== undefined) add('email', input.email);
    if (input.level !== undefined) add('level', Math.min(5, Math.max(1, input.level)));
    if (input.levelSource !== undefined) add('level_source', input.levelSource);
    if (input.yearsPractice !== undefined) add('years_practice', input.yearsPractice);
    if (input.weeklyFrequency !== undefined) add('weekly_frequency', input.weeklyFrequency);
    if (input.preferredDays !== undefined) add('preferred_days', JSON.stringify(input.preferredDays));
    if (input.preferredTimeStart !== undefined) add('preferred_time_start', input.preferredTimeStart);
    if (input.preferredTimeEnd !== undefined) add('preferred_time_end', input.preferredTimeEnd);
    if (input.objectives !== undefined) add('objectives', input.objectives);
    if (input.notes !== undefined) add('notes', input.notes);
    if (input.status !== undefined) add('status', input.status);
    if (input.optIn !== undefined) {
      add('opt_in_at', input.optIn ? this.deps.clock.now() : null);
      add('consent_source', input.optIn ? 'dashboard' : null);
    }
    if (fields.length === 0) return this.get(tenantId, studentId);
    values.push(studentId, tenantId);
    const result = await this.deps.db.query(
      `UPDATE students SET ${fields.join(', ')}, updated_at=now()
       WHERE id=$${values.length - 1} AND tenant_id=$${values.length}
       RETURNING id`,
      values,
    );
    if (result.rowCount === 0) throw notFound('Student not found');
    await audit(this.deps.db, {
      tenantId,
      actorUserId,
      action: 'student.updated',
      entityType: 'student',
      entityId: studentId,
      metadata: { fields: Object.keys(input) },
    });
    return this.get(tenantId, studentId);
  }

  async adjustCredits(
    tenantId: string,
    studentId: string,
    input: { delta: number; reason?: string; createdBy?: string },
  ) {
    if (!Number.isInteger(input.delta) || input.delta === 0) {
      throw conflict('Credit adjustment must be a non-zero integer');
    }
    const result = await this.deps.db.transaction((tx) =>
      applyCreditDelta(tx, {
        tenantId,
        studentId,
        delta: input.delta,
        reason: input.reason ?? 'manual_adjustment',
        createdBy: input.createdBy,
      }),
    );
    await audit(this.deps.db, {
      tenantId,
      actorUserId: input.createdBy,
      action: 'credits.adjusted',
      entityType: 'student',
      entityId: studentId,
      metadata: { delta: input.delta, reason: input.reason },
    });
    return { balance: result.balance, ledger: mapLedger(result.ledger) };
  }

  async recordFeedback(
    tenantId: string,
    studentId: string,
    input: { signal: LevelSignal; lessonId?: string; coachId?: string; source?: string },
  ) {
    const studentResult = await this.deps.db.query<StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [tenantId, studentId],
    );
    const student = studentResult.rows[0];
    if (!student) throw notFound('Student not found');

    let target: number | undefined;
    if (input.lessonId) {
      const lessonResult = await this.deps.db.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2',
        [tenantId, input.lessonId],
      );
      const lesson = lessonResult.rows[0];
      if (!lesson) throw notFound('Lesson not found');
      target = (num(lesson.level_min, 1) + num(lesson.level_max, 5)) / 2;
    }
    const before = num(student.level, 3);
    const after = applyLevelFeedback({ current: before, signal: input.signal, lessonTarget: target });
    const feedbackId = newId();
    await this.deps.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO level_feedback
          (id, tenant_id, student_id, lesson_id, coach_id, signal, score_before, score_after, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          feedbackId,
          tenantId,
          studentId,
          input.lessonId ?? null,
          input.coachId ?? null,
          input.signal,
          before,
          after,
          input.source ?? 'dashboard',
        ],
      );
      await tx.query(
        `UPDATE students SET level=$1, level_source='calibration', updated_at=now()
         WHERE id=$2 AND tenant_id=$3`,
        [after, studentId, tenantId],
      );
    });
    return { id: feedbackId, signal: input.signal, scoreBefore: before, scoreAfter: after };
  }

  async remove(tenantId: string, studentId: string, actorUserId?: string) {
    const result = await this.deps.db.query(
      "UPDATE students SET status='archived', updated_at=now() WHERE tenant_id=$1 AND id=$2 RETURNING id",
      [tenantId, studentId],
    );
    if (result.rowCount === 0) throw notFound('Student not found');
    await audit(this.deps.db, {
      tenantId,
      actorUserId,
      action: 'student.archived',
      entityType: 'student',
      entityId: studentId,
    });
  }

  async setWaitlist(
    tenantId: string,
    studentId: string,
    input: {
      active?: boolean;
      preferredDays?: number[];
      preferredTimeStart?: string | null;
      preferredTimeEnd?: string | null;
      levelMin?: number;
      levelMax?: number;
      notes?: string | null;
    },
  ) {
    const student = await this.deps.db.query<StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [tenantId, studentId],
    );
    if (!student.rows[0]) throw notFound('Student not found');
    const existing = await this.deps.db.query<WaitlistRow>(
      'SELECT * FROM waitlist WHERE student_id=$1',
      [studentId],
    );
    if (existing.rows[0]) {
      await this.deps.db.query(
        `UPDATE waitlist SET active=$1, preferred_days=$2, preferred_time_start=$3,
           preferred_time_end=$4, level_min=$5, level_max=$6, notes=$7
         WHERE student_id=$8`,
        [
          input.active ?? true,
          JSON.stringify(input.preferredDays ?? parseJsonArray(existing.rows[0].preferred_days)),
          input.preferredTimeStart ?? existing.rows[0].preferred_time_start,
          input.preferredTimeEnd ?? existing.rows[0].preferred_time_end,
          input.levelMin ?? num(existing.rows[0].level_min),
          input.levelMax ?? num(existing.rows[0].level_max),
          input.notes ?? existing.rows[0].notes,
          studentId,
        ],
      );
    } else {
      await this.deps.db.query(
        `INSERT INTO waitlist (id, tenant_id, student_id, preferred_days, preferred_time_start,
           preferred_time_end, level_min, level_max, notes, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          newId(),
          tenantId,
          studentId,
          JSON.stringify(input.preferredDays ?? []),
          input.preferredTimeStart ?? null,
          input.preferredTimeEnd ?? null,
          input.levelMin ?? Math.max(1, num(student.rows[0].level) - 0.5),
          input.levelMax ?? Math.min(5, num(student.rows[0].level) + 0.5),
          input.notes ?? null,
          input.active ?? true,
        ],
      );
    }
    return { ok: true };
  }
}

export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  return `+${cleaned.replace(/\D/g, '')}`;
}
