import type { LessonRow, MessageRow, OfferRow, ParticipantRow, StudentRow, UserRow } from '../db/rows';
import { num, parseJsonArray } from '../db/rows';

export function mapParticipant(
  row: ParticipantRow,
  student?: Pick<StudentRow, 'full_name' | 'level' | 'phone_e164'> | null,
) {
  return {
    id: row.id,
    studentId: row.student_id,
    name: student?.full_name ?? 'Unknown student',
    phone: student?.phone_e164 ?? null,
    level: student ? num(student.level, 3) : null,
    status: row.status,
    creditApplied: row.credit_applied,
    reminderSentAt: row.reminder_sent_at,
    confirmedAt: row.confirmed_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
  };
}

export function mapLesson(
  row: LessonRow,
  extras: {
    coachName?: string | null;
    resource?: { id: string; name: string; indoor: boolean; surface: string | null } | null;
    participants?: ReturnType<typeof mapParticipant>[];
    openSeats?: number;
  } = {},
) {
  const participants = extras.participants ?? [];
  const active = participants.filter((participant) =>
    ['pending', 'confirmed', 'attended'].includes(participant.status),
  );
  const openSeats = extras.openSeats ?? Math.max(0, row.capacity - active.length);
  const levels = active.map((participant) => participant.level).filter((level): level is number => level !== null);
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    capacity: row.capacity,
    seatsTaken: active.length,
    openSeats,
    levelMin: num(row.level_min, 1),
    levelMax: num(row.level_max, 5),
    priceCents: row.price_cents,
    cancellationReason: row.cancellation_reason,
    notes: row.notes,
    seriesId: row.series_id,
    coach: { id: row.coach_id, name: extras.coachName ?? 'Coach' },
    resource: extras.resource ?? null,
    participants,
    averageLevel: levels.length
      ? Math.round((levels.reduce((sum, level) => sum + level, 0) / levels.length) * 100) / 100
      : null,
  };
}

export function mapMessage(row: MessageRow, studentName?: string | null) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: studentName ?? null,
    direction: row.direction,
    kind: row.kind,
    body: row.body,
    payload: row.payload ?? {},
    templateName: row.template_name,
    status: row.status,
    readAt: row.read_at,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

export function mapOffer(
  row: OfferRow,
  student?: Pick<StudentRow, 'full_name' | 'level' | 'credit_balance'> | null,
) {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    lessonId: row.lesson_id,
    studentId: row.student_id,
    studentName: student?.full_name ?? 'Candidate',
    studentLevel: student ? num(student.level, 3) : null,
    creditBalance: student?.credit_balance ?? null,
    rank: row.rank,
    status: row.status,
    token: row.token,
    expiresAt: row.expires_at,
    respondedAt: row.responded_at,
    createdAt: row.created_at,
  };
}

export function mapOfferWithStudent(
  row: OfferRow,
  student?: Pick<StudentRow, 'full_name' | 'level' | 'credit_balance' | 'phone_e164'> | null,
) {
  return { ...mapOffer(row, student), phone: student?.phone_e164 ?? null };
}

export function mapCoach(row: Pick<UserRow, 'id' | 'full_name' | 'email' | 'role'>) {
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    role: row.role,
  };
}

export function mapStudentSummary(row: StudentRow) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone_e164,
    level: num(row.level, 3),
    status: row.status,
    creditBalance: row.credit_balance,
    attendanceRate: num(row.attendance_rate, 0.9),
    preferredDays: parseJsonArray(row.preferred_days),
    optIn: Boolean(row.opt_in_at),
    initials: row.full_name
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
  };
}
