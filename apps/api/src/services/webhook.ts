import type { Database } from '../db/database';
import type { Clock } from '../core/clock';
import type { Config } from '../config';
import type {
  OfferRow,
  ParticipantRow,
  StudentRow,
  TenantRow,
  WhatsappSessionRow,
} from '../db/rows';
import { badRequest, notFound } from '../core/errors';
import { newId } from '../core/crypto';
import { DateTime } from 'luxon';
import { computeOnboardingLevel } from '../domain/levels';
import {
  isActionable,
  isReadOnly,
  isStateChanging,
  type Intent,
  type IntentResult,
  type LessonRef,
} from '../domain/intent';
import { localMeta, relativeTime, zone } from '../core/time';
import { keywords, normalizeLocale, tr } from '../i18n/messages';
import { audit } from './audit';
import type { IntentClassifier, IntentContext } from './intent';
import { normalizePhone } from './students';
import type { StudentService } from './students';
import type { LessonService } from './lessons';
import type { MessageService } from './messages';
import type { RecoveryService } from './recovery';

const PENDING_ACTION_TTL_MS = 10 * 60_000;

interface IntentTarget {
  id: string;
  kind: 'participant' | 'offer';
  title: string;
  startsAt: Date;
}

interface PendingActionData {
  intent: Intent;
  targetId: string | null;
  expiresAt: string;
}

interface PendingChoiceData {
  intent: Intent;
  expiresAt: string;
  candidates: Array<{ id: string; kind: 'participant' | 'offer'; title: string; startsAt: string }>;
}

const TITLE_STOP_WORDS = new Set([
  'the', 'a', 'an', 'my', 'our', 'next', 'lesson', 'lessons', 'class', 'classes',
  'session', 'sessions', 'spot', 'for', 'on', 'at', 'of', 'to', 'and', 'with',
  'el', 'la', 'los', 'las', 'mi', 'mis', 'clase', 'clases', 'sesion', 'de',
  'del', 'para', 'en', 'con', 'y', 'un', 'una',
]);

const WEEKDAYS: Array<{ names: string[]; weekday: number }> = [
  { names: ['monday', 'mon', 'lunes', 'lun'], weekday: 1 },
  { names: ['tuesday', 'tue', 'tues', 'martes', 'mar'], weekday: 2 },
  { names: ['wednesday', 'wed', 'miercoles', 'mie'], weekday: 3 },
  { names: ['thursday', 'thu', 'thur', 'thurs', 'jueves', 'jue'], weekday: 4 },
  { names: ['friday', 'fri', 'viernes', 'vie'], weekday: 5 },
  { names: ['saturday', 'sat', 'sabado', 'sab'], weekday: 6 },
  { names: ['sunday', 'sun', 'domingo', 'dom'], weekday: 7 },
];

const MONTHS: string[][] = [
  [],
  ['january', 'jan', 'enero', 'ene'],
  ['february', 'feb', 'febrero', 'feb'],
  ['march', 'mar', 'marzo', 'mar'],
  ['april', 'apr', 'abril', 'abr'],
  ['may', 'mayo', 'may'],
  ['june', 'jun', 'junio', 'jun'],
  ['july', 'jul', 'julio', 'jul'],
  ['august', 'aug', 'agosto', 'ago'],
  ['september', 'sep', 'sept', 'septiembre', 'setiembre', 'sep'],
  ['october', 'oct', 'octubre', 'oct'],
  ['november', 'nov', 'noviembre', 'nov'],
  ['december', 'dec', 'diciembre', 'dic'],
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function titleMatches(refTitle: string, candidateTitle: string): boolean {
  const refTokens = normalizeText(refTitle)
    .split(' ')
    .filter((token) => token.length >= 3 && !TITLE_STOP_WORDS.has(token));
  if (refTokens.length === 0) return true;
  const candidate = ` ${normalizeText(candidateTitle)} `;
  return refTokens.every((token) => candidate.includes(` ${token} `) || candidate.includes(token));
}

function dateMatches(refDate: string, local: DateTime, nowLocal: DateTime): boolean {
  const ref = normalizeText(refDate);
  if (!ref) return true;
  const tokens = ref.split(' ');
  if (tokens.includes('today') || tokens.includes('hoy')) return local.hasSame(nowLocal, 'day');
  if (tokens.includes('tomorrow') || tokens.includes('manana')) {
    return local.hasSame(nowLocal.plus({ days: 1 }), 'day');
  }
  const iso = ref.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (iso) return local.toISODate() === iso;
  const dayToken = tokens.find((token) => /^\d{1,2}$/.test(token));
  const month = MONTHS.findIndex((names, index) => index > 0 && names.some((name) => tokens.includes(name)));
  if (dayToken && month > 0) return local.day === Number(dayToken) && local.month === month;
  for (const day of WEEKDAYS) {
    if (day.names.some((name) => tokens.includes(name))) return local.weekday === day.weekday;
  }
  if (dayToken) return local.day === Number(dayToken);
  if (month > 0) return local.month === month;
  return true;
}

function timeMatches(refTime: string, local: DateTime): boolean {
  const raw = refTime.trim().toLowerCase().replace(/\./g, ':');
  const match = raw.match(/(\d{1,2})(?:[:](\d{2}))?\s*(am|pm)?/);
  if (!match) return true;
  let hour = Number(match[1]);
  const minute = match[2] !== undefined ? Number(match[2]) : null;
  const meridiem = match[3];
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (hour > 23) return false;
  if (local.hour !== hour) return false;
  if (minute !== null && local.minute !== minute) return false;
  return true;
}

function confirmationTemplate(intent: Intent): string {
  switch (intent) {
    case 'confirm':
      return 'Reply YES to confirm {title} on {date} at {time}.';
    case 'cancel':
      return 'Reply YES to cancel {title} on {date} at {time}.';
    case 'accept_offer':
      return 'Reply YES to accept the spot for {title} on {date} at {time}.';
    case 'decline_offer':
      return 'Reply YES to decline the spot for {title} on {date} at {time}.';
    default:
      return 'Reply YES to start the 3-question assessment.';
  }
}

interface InboundInput {
  tenant: TenantRow;
  student: StudentRow;
  body: string;
  waMessageId: string;
  buttonId?: string | null;
  kind?: string;
  payload?: Record<string, unknown>;
  receivedAt?: Date;
}

export class WebhookService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      messages: MessageService;
      students: StudentService;
      lessons: LessonService;
      recovery: RecoveryService;
      config: Config;
      intent?: IntentClassifier | null;
    },
  ) {}

  async resolveTenantByPhoneNumberId(phoneNumberId: string): Promise<TenantRow | null> {
    const result = await this.deps.db.query<TenantRow>(
      'SELECT * FROM tenants WHERE whatsapp_phone_number_id=$1 LIMIT 1',
      [phoneNumberId],
    );
    return result.rows[0] ?? null;
  }

  async resolveTenantByVerifyToken(token: string): Promise<TenantRow | null> {
    const result = await this.deps.db.query<TenantRow>(
      'SELECT * FROM tenants WHERE whatsapp_verify_token=$1 LIMIT 1',
      [token],
    );
    return result.rows[0] ?? null;
  }

  async resolveOrCreateStudent(tenant: TenantRow, phone: string, profileName?: string): Promise<StudentRow> {
    const existing = await this.deps.messages.findStudentByPhone(tenant.id, phone);
    if (existing) return existing;
    const id = newId();
    const now = this.deps.clock.now();
    const locale = normalizeLocale(tenant.locale);
    const name = profileName?.trim() || tr(locale, 'WhatsApp lead {last4}', { last4: phone.slice(-4) });
    await this.deps.db.query(
      `INSERT INTO students
        (id, tenant_id, full_name, phone_e164, level, level_source, credit_balance,
         opt_in_at, consent_source, created_at, updated_at)
       VALUES ($1,$2,$3,$4,3,'unassessed',0,$5,'whatsapp_inbound',$6,$6)
       ON CONFLICT (tenant_id, phone_e164) DO NOTHING`,
      [id, tenant.id, name, normalizePhone(phone), now, now],
    );
    const created = await this.deps.messages.findStudentByPhone(tenant.id, phone);
    if (!created) throw badRequest('Could not create WhatsApp contact');
    return created;
  }

  async receive(input: InboundInput) {
    const isFirstInbound = !input.student.opt_in_at;
    const recorded = await this.deps.messages.recordInbound({
      tenantId: input.tenant.id,
      studentId: input.student.id,
      body: input.body,
      waMessageId: input.waMessageId,
      kind: input.kind ?? 'text',
      payload: input.payload ?? {},
      receivedAt: input.receivedAt,
    });
    if (!recorded) return { duplicate: true, action: 'ignored' as const };

    const freshResult = await this.deps.db.query<StudentRow>(
      'SELECT * FROM students WHERE tenant_id=$1 AND id=$2',
      [input.tenant.id, input.student.id],
    );
    const student = freshResult.rows[0] ?? input.student;
    const normalized = input.body.trim().toUpperCase();
    const buttonId = input.buttonId?.trim() ?? null;
    const locale = normalizeLocale(input.tenant.locale);
    const inList = (words: readonly string[], value: string) => words.includes(value);
    const mentions = (words: readonly string[]) => words.some((word) => normalized.includes(word));

    if (inList(keywords.optOut, normalized)) {
      await this.deps.db.query(
        'UPDATE students SET opt_out_at=$1, updated_at=now() WHERE id=$2',
        [this.deps.clock.now(), student.id],
      );
      await this.deps.db.query('DELETE FROM whatsapp_sessions WHERE student_id=$1', [student.id]);
      await this.deps.messages.queueOutbound({
        tenantId: input.tenant.id,
        studentId: student.id,
        body: tr(
          locale,
          'You are unsubscribed. You will not receive automated lesson messages. Reply START at any time to opt back in.',
        ),
        status: 'simulated',
      });
      return { action: 'opted_out' as const };
    }

    if (inList(keywords.optIn, normalized) && student.opt_out_at) {
      await this.deps.db.query(
        'UPDATE students SET opt_in_at=$1, opt_out_at=NULL, consent_source=$2, updated_at=now() WHERE id=$3',
        [this.deps.clock.now(), 'whatsapp_optin', student.id],
      );
      await this.sendWelcome(input.tenant, student);
      return { action: 'opted_in' as const };
    }

    if (isFirstInbound) {
      await this.sendWelcome(input.tenant, student);
      return { action: 'welcome' as const };
    }

    if (buttonId) {
      const result = await this.handleButton(input.tenant, student, buttonId);
      if (result) {
        await this.clearPendingSession(student.id);
        return result;
      }
    }

    const session = await this.getSession(input.tenant.id, student.id);
    if (session && session.state.startsWith('onboarding_')) {
      const result = await this.advanceOnboarding(input.tenant, student, session, input.body);
      if (result) return result;
    }

    if (session?.state === 'pending_action') {
      const handled = await this.handlePendingActionAnswer(input.tenant, student, session, normalized);
      if (handled) return handled;
    }
    if (session?.state === 'pending_choice') {
      const handled = await this.handlePendingChoiceAnswer(input.tenant, student, session, input.body);
      if (handled) return handled;
    }

    if (inList(keywords.confirm, normalized)) {
      await this.clearPendingSession(student.id);
      return this.confirmParticipant(input.tenant, student, null);
    }
    if (inList(keywords.cancel, normalized)) {
      await this.clearPendingSession(student.id);
      return this.cancelParticipant(input.tenant, student, null);
    }
    if (inList(keywords.accept, normalized)) {
      await this.clearPendingSession(student.id);
      return this.acceptOffer(input.tenant, student, null);
    }
    if (inList(keywords.decline, normalized)) {
      await this.clearPendingSession(student.id);
      return this.declineOffer(input.tenant, student, null);
    }

    if (inList(keywords.onboarding, normalized)) {
      await this.clearPendingSession(student.id);
      return this.startOnboarding(input.tenant, student);
    }
    if (inList(keywords.help, normalized)) {
      await this.clearPendingSession(student.id);
      await this.sendHelp(input.tenant, student);
      return { action: 'help' as const };
    }
    if (inList(keywords.upcoming, normalized)) {
      await this.clearPendingSession(student.id);
      await this.sendUpcoming(input.tenant, student);
      return { action: 'upcoming' as const };
    }
    if (inList(keywords.wallet, normalized)) {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        input.tenant.id,
        student.id,
        tr(locale, 'You have {count} lesson credit{plural} in your wallet.', {
          count: student.credit_balance,
          plural: student.credit_balance === 1 ? '' : 's',
        }),
      );
      return { action: 'wallet' as const };
    }
    if (inList(keywords.done, normalized)) {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        input.tenant.id,
        student.id,
        tr(locale, "Thanks! Your coach can log today's level feedback from the SessionPilot dashboard."),
      );
      return { action: 'feedback_hint' as const };
    }

    // Natural-language shortcuts for the dashboard's quick replies and for
    // students who type a sentence instead of a keyword.
    if (mentions(keywords.natural.wallet)) {
      await this.deps.messages.sendText(
        input.tenant.id,
        student.id,
        tr(locale, 'You have {count} lesson credit{plural} in your wallet.', {
          count: student.credit_balance,
          plural: student.credit_balance === 1 ? '' : 's',
        }),
      );
      return { action: 'wallet' as const };
    }
    if (mentions(keywords.natural.cancel)) {
      await this.sendUpcoming(input.tenant, student);
      return { action: 'cancel_hint' as const };
    }
    if (mentions(keywords.natural.upcoming)) {
      await this.sendUpcoming(input.tenant, student);
      return { action: 'upcoming' as const };
    }
    if (mentions(keywords.natural.onboarding)) {
      return this.startOnboarding(input.tenant, student);
    }

    const classified = await this.handleFreeText(input.tenant, student, input.body);
    if (classified) return classified;

    await this.sendHelp(input.tenant, student);
    return { action: 'fallback' as const };
  }

  private async handleButton(tenant: TenantRow, student: StudentRow, buttonId: string) {
    if (buttonId.startsWith('confirm_')) {
      return this.confirmParticipant(tenant, student, buttonId.slice('confirm_'.length));
    }
    if (buttonId.startsWith('cancel_')) {
      return this.cancelParticipant(tenant, student, buttonId.slice('cancel_'.length));
    }
    if (['CONFIRM', 'CONFIRM_BUTTON'].includes(buttonId.toUpperCase())) {
      return this.confirmParticipant(tenant, student, null);
    }
    if (['CANCEL', 'CANCEL_BUTTON'].includes(buttonId.toUpperCase())) {
      return this.cancelParticipant(tenant, student, null);
    }
    if (buttonId.startsWith('accept_')) {
      return this.acceptOffer(tenant, student, buttonId.slice('accept_'.length));
    }
    if (buttonId.startsWith('decline_')) {
      return this.declineOffer(tenant, student, buttonId.slice('decline_'.length));
    }
    if (['ACCEPT', 'ACCEPT_BUTTON'].includes(buttonId.toUpperCase())) {
      return this.acceptOffer(tenant, student, null);
    }
    if (['DECLINE', 'DECLINE_BUTTON'].includes(buttonId.toUpperCase())) {
      return this.declineOffer(tenant, student, null);
    }
    if (['ONBOARD_START', 'ONBOARD_START_BUTTON', 'START_ASSESSMENT'].includes(buttonId.toUpperCase())) {
      return this.startOnboarding(tenant, student);
    }
    return null;
  }

  private async confirmParticipant(tenant: TenantRow, student: StudentRow, participantId: string | null) {
    const locale = normalizeLocale(tenant.locale);
    const participant = participantId
      ? await this.findParticipant(tenant.id, student.id, participantId)
      : await this.findLatestReminderParticipant(tenant.id, student.id);
    if (!participant) {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(
          locale,
          'I could not find a pending lesson to confirm. Reply LESSONS to see your upcoming sessions.',
        ),
      );
      return { action: 'not_found' as const };
    }
    const now = this.deps.clock.now();
    await this.deps.db.query(
      `UPDATE lesson_participants SET status='confirmed', confirmed_at=$1, updated_at=now()
       WHERE id=$2 AND tenant_id=$3`,
      [now, participant.id, tenant.id],
    );
    const lesson = participant.lesson;
    const seats = await this.deps.db.query<{ active: number | string; pending: number | string }>(
      `SELECT
        count(*) FILTER (WHERE status IN ('pending','confirmed','attended'))::int AS active,
        count(*) FILTER (WHERE status='pending')::int AS pending
       FROM lesson_participants WHERE lesson_id=$1`,
      [lesson.id],
    );
    if (
      Number(seats.rows[0]?.active ?? 0) >= lesson.capacity &&
      Number(seats.rows[0]?.pending ?? 0) === 0
    ) {
      await this.deps.db.query("UPDATE lessons SET status='confirmed', updated_at=now() WHERE id=$1 AND status='scheduled'", [
        lesson.id,
      ]);
    }
    const local = localMeta(lesson.starts_at, tenant.timezone, locale);
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(locale, 'Confirmed! {title} · {date} at {time}. See you there.', {
        title: lesson.title,
        date: local.longDate,
        time: local.time,
      }),
    );
    await this.deps.db.query(
      `INSERT INTO notifications (id, tenant_id, type, title, body, link)
       VALUES ($1,$2,'confirmation',$3,$4,'/calendar')`,
      [
        newId(),
        tenant.id,
        tr(locale, '{student} confirmed', { student: student.full_name.split(' ')[0] }),
        tr(locale, '{title} · {date} at {time}', {
          title: lesson.title,
          date: local.longDate,
          time: local.time,
        }),
      ],
    );
    return {
      action: 'confirmed' as const,
      participantId: participant.id,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      startsAt: lesson.starts_at,
    };
  }

  private async cancelParticipant(tenant: TenantRow, student: StudentRow, participantId: string | null) {
    const locale = normalizeLocale(tenant.locale);
    const participant = participantId
      ? await this.findParticipant(tenant.id, student.id, participantId)
      : await this.findLatestReminderParticipant(tenant.id, student.id);
    if (!participant) {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'I could not find an active booking to cancel. Reply LESSONS to see your upcoming sessions.'),
      );
      return { action: 'not_found' as const };
    }
    const result = await this.deps.lessons.cancelParticipant(
      tenant,
      participant.lesson.id,
      participant.id,
      null,
      'cancelled_by_student',
      'whatsapp',
    );
    return {
      action: 'cancelled' as const,
      participantId: participant.id,
      lessonId: participant.lesson.id,
      campaignId: result.campaignId,
      creditGranted: result.creditGranted,
      late: result.late,
    };
  }

  private async acceptOffer(tenant: TenantRow, student: StudentRow, token: string | null) {
    const locale = normalizeLocale(tenant.locale);
    const offer: OfferRow | null = token
      ? await this.deps.recovery.findOfferByToken(tenant.id, token)
      : await this.deps.recovery.findActiveOfferForStudent(tenant.id, student.id);
    if (!offer || offer.student_id !== student.id) {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'That offer is no longer available. You will stay on the list for the next opening.'),
      );
      return { action: 'offer_unavailable' as const };
    }
    return this.applyAcceptOffer(tenant, student, offer);
  }

  private async applyAcceptOffer(tenant: TenantRow, student: StudentRow, offer: OfferRow) {
    const result = await this.deps.recovery.acceptOffer(tenant, offer.id, null, 'whatsapp');
    return {
      action: 'offer_accepted' as const,
      offerId: offer.id,
      lessonId: result.lessonId,
      creditBalance: result.creditBalance,
    };
  }

  private async declineOffer(tenant: TenantRow, student: StudentRow, token: string | null) {
    const locale = normalizeLocale(tenant.locale);
    const offer: OfferRow | null = token
      ? await this.deps.recovery.findOfferByToken(tenant.id, token)
      : await this.deps.recovery.findActiveOfferForStudent(tenant.id, student.id);
    if (!offer || offer.student_id !== student.id) {
      await this.deps.messages.sendText(tenant.id, student.id, tr(locale, 'That offer is no longer active.'));
      return { action: 'offer_unavailable' as const };
    }
    return this.applyDeclineOffer(tenant, student, offer);
  }

  private async applyDeclineOffer(tenant: TenantRow, student: StudentRow, offer: OfferRow) {
    const locale = normalizeLocale(tenant.locale);
    const result = await this.deps.recovery.declineOffer(tenant, offer.id, null, 'whatsapp');
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(locale, 'No problem — you are still on the list for the next opening.'),
    );
    return {
      action: 'offer_declined' as const,
      offerId: offer.id,
      nextOfferId: result.nextOfferId,
    };
  }

  private async findParticipant(tenantId: string, studentId: string, participantId: string) {
    const result = await this.deps.db.query<
      ParticipantRow & {
        lesson_id: string;
        lesson_title: string;
        starts_at: Date;
        ends_at: Date;
        capacity: number;
        lesson_status: string;
        price_cents: number;
      }
    >(
      `SELECT lp.*, l.id AS lesson_id, l.title AS lesson_title, l.starts_at, l.ends_at,
              l.capacity, l.status AS lesson_status, l.price_cents
       FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND lp.id=$3
         AND lp.status IN ('pending','confirmed') AND l.starts_at > $4
         AND l.status NOT IN ('cancelled','completed')`,
      [tenantId, studentId, participantId, this.deps.clock.now()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...row,
      lesson: {
        id: row.lesson_id,
        title: row.lesson_title,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        capacity: row.capacity,
        status: row.lesson_status,
        price_cents: row.price_cents,
      },
    };
  }

  private async findLatestReminderParticipant(tenantId: string, studentId: string) {
    const result = await this.deps.db.query<
      ParticipantRow & {
        lesson_id: string;
        lesson_title: string;
        starts_at: Date;
        ends_at: Date;
        capacity: number;
        lesson_status: string;
        price_cents: number;
      }
    >(
      `SELECT lp.*, l.id AS lesson_id, l.title AS lesson_title, l.starts_at, l.ends_at,
              l.capacity, l.status AS lesson_status, l.price_cents
       FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND lp.status IN ('pending','confirmed')
         AND lp.reminder_sent_at IS NOT NULL AND l.starts_at > $3
         AND l.status NOT IN ('cancelled','completed')
       ORDER BY l.starts_at ASC LIMIT 1`,
      [tenantId, studentId, this.deps.clock.now()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...row,
      lesson: {
        id: row.lesson_id,
        title: row.lesson_title,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        capacity: row.capacity,
        status: row.lesson_status,
        price_cents: row.price_cents,
      },
    };
  }

  async sendWelcome(tenant: TenantRow, student: StudentRow) {
    const locale = normalizeLocale(tenant.locale);
    const firstName =
      student.full_name.split(' ')[0] === 'WhatsApp' ? tr(locale, 'there') : student.full_name.split(' ')[0];
    await this.deps.messages.queueOutbound({
      tenantId: tenant.id,
      studentId: student.id,
      body: tr(
        locale,
        "Hi {firstName}! You're through to {name} on WhatsApp. I can confirm lessons, manage credits and assess your level in under a minute.",
        { firstName, name: tenant.name },
      ),
      buttons: [{ id: 'onboard_start', title: tr(locale, 'Start assessment') }],
      kind: 'buttons',
    });
  }

  async startOnboarding(tenant: TenantRow, student: StudentRow) {
    const locale = normalizeLocale(tenant.locale);
    await this.deps.db.query(
      `INSERT INTO whatsapp_sessions (id, tenant_id, student_id, state, data, updated_at)
       VALUES ($1,$2,$3,'onboarding_years',$4,now())
       ON CONFLICT (student_id) DO UPDATE SET state='onboarding_years', data=$4, updated_at=now()`,
      [newId(), tenant.id, student.id, JSON.stringify({ startedAt: this.deps.clock.now() })],
    );
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(
        locale,
        'Great — 3 quick questions. 1/3: How many years have you been playing? (reply with a number from 0 to 20)',
      ),
    );
    return { action: 'onboarding_started' as const };
  }

  private async advanceOnboarding(
    tenant: TenantRow,
    student: StudentRow,
    session: WhatsappSessionRow,
    rawText: string,
  ) {
    const text = rawText.trim();
    const data = { ...(session.data ?? {}) } as Record<string, unknown>;
    const locale = normalizeLocale(tenant.locale);
    if (session.state === 'onboarding_years') {
      const years = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
      if (!Number.isFinite(years) || years < 0 || years > 20) {
        await this.deps.messages.sendText(
          tenant.id,
          student.id,
          tr(locale, 'Please reply with a number between 0 and 20.'),
        );
        return { action: 'onboarding_invalid' as const };
      }
      data.years = years;
      await this.saveSession(tenant.id, student.id, 'onboarding_frequency', data);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, '2/3: How many times per week do you want to play? (1–7)'),
      );
      return { action: 'onboarding_progress' as const };
    }
    if (session.state === 'onboarding_frequency') {
      const frequency = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
      if (!Number.isFinite(frequency) || frequency < 1 || frequency > 7) {
        await this.deps.messages.sendText(
          tenant.id,
          student.id,
          tr(locale, 'Please reply with a number between 1 and 7.'),
        );
        return { action: 'onboarding_invalid' as const };
      }
      data.frequency = frequency;
      await this.saveSession(tenant.id, student.id, 'onboarding_rating', data);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, '3/3: How would you rate your current level? 1 = beginner · 3 = intermediate · 5 = advanced'),
      );
      return { action: 'onboarding_progress' as const };
    }
    if (session.state === 'onboarding_rating') {
      const rating = Number.parseFloat(text.replace(',', '.').replace(/[^\d.]/g, ''));
      if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
        await this.deps.messages.sendText(
          tenant.id,
          student.id,
          tr(locale, 'Please reply with a rating between 1 and 5.'),
        );
        return { action: 'onboarding_invalid' as const };
      }
      const level = computeOnboardingLevel({
        yearsPractice: Number(data.years ?? 0),
        weeklyFrequency: Number(data.frequency ?? 1),
        selfRating: rating,
      });
      await this.deps.db.transaction(async (tx) => {
        await tx.query(
          `UPDATE students SET level=$1, level_source='onboarding', years_practice=$2,
             weekly_frequency=$3, updated_at=now() WHERE id=$4 AND tenant_id=$5`,
          [level, data.years, data.frequency, student.id, tenant.id],
        );
        await tx.query('DELETE FROM whatsapp_sessions WHERE student_id=$1', [student.id]);
      });
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(
          locale,
          "Assessment complete — your level is {level}/5. I'll now match you with groups around that level. Reply LESSONS for your next sessions or HELP for options.",
          { level: level.toFixed(1) },
        ),
      );
      return { action: 'onboarding_completed' as const, level };
    }
    return null;
  }

  private async saveSession(tenantId: string, studentId: string, state: string, data: Record<string, unknown>) {
    await this.deps.db.query(
      `INSERT INTO whatsapp_sessions (id, tenant_id, student_id, state, data, updated_at)
       VALUES ($1,$2,$3,$4,$5,now())
       ON CONFLICT (student_id) DO UPDATE SET state=$4, data=$5, updated_at=now()`,
      [newId(), tenantId, studentId, state, JSON.stringify(data)],
    );
  }

  private async getSession(tenantId: string, studentId: string) {
    const result = await this.deps.db.query<WhatsappSessionRow>(
      'SELECT * FROM whatsapp_sessions WHERE tenant_id=$1 AND student_id=$2',
      [tenantId, studentId],
    );
    return result.rows[0] ?? null;
  }

  private async clearPendingSession(studentId: string) {
    await this.deps.db.query(
      "DELETE FROM whatsapp_sessions WHERE student_id=$1 AND state IN ('pending_action','pending_choice')",
      [studentId],
    );
  }

  private async handlePendingActionAnswer(
    tenant: TenantRow,
    student: StudentRow,
    session: WhatsappSessionRow,
    normalized: string,
  ) {
    if (normalized !== 'YES' && normalized !== 'NO') return null;
    const locale = normalizeLocale(tenant.locale);
    const data = (session.data ?? {}) as Partial<PendingActionData>;
    const expiresAt = typeof data.expiresAt === 'string' ? new Date(data.expiresAt) : null;
    const expired =
      !expiresAt ||
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt.getTime() <= this.deps.clock.now().getTime();
    if (expired) {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'That request has timed out. Nothing was changed.'),
      );
      return { action: 'confirmation_expired' as const };
    }
    if (normalized === 'NO') {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'Okay — I did not make any changes.'),
      );
      return { action: 'confirmation_declined' as const };
    }
    const intent = data.intent;
    if (!intent || !isStateChanging(intent)) {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'That request has timed out. Nothing was changed.'),
      );
      return { action: 'confirmation_expired' as const };
    }
    const targetId = typeof data.targetId === 'string' ? data.targetId : null;
    return this.executePendingAction(tenant, student, intent, targetId);
  }

  private async handlePendingChoiceAnswer(
    tenant: TenantRow,
    student: StudentRow,
    session: WhatsappSessionRow,
    rawBody: string,
  ) {
    const match = rawBody.trim().match(/^(\d{1,2})[.)]?$/);
    if (!match) return null;
    const locale = normalizeLocale(tenant.locale);
    const data = (session.data ?? {}) as Partial<PendingChoiceData>;
    const expiresAt = typeof data.expiresAt === 'string' ? new Date(data.expiresAt) : null;
    const expired =
      !expiresAt ||
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt.getTime() <= this.deps.clock.now().getTime();
    const candidates = Array.isArray(data.candidates)
      ? data.candidates.filter(
          (item): item is PendingChoiceData['candidates'][number] =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            (item.kind === 'participant' || item.kind === 'offer') &&
            typeof item.title === 'string' &&
            typeof item.startsAt === 'string',
        )
      : [];
    const intent = data.intent;
    if (expired || !intent || !isStateChanging(intent) || candidates.length === 0) {
      await this.clearPendingSession(student.id);
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'That request has timed out. Nothing was changed.'),
      );
      return { action: 'confirmation_expired' as const };
    }
    const index = Number(match[1]) - 1;
    if (index < 0 || index >= candidates.length) {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'Please reply with a number between 1 and {count}.', { count: candidates.length }),
      );
      return { action: 'choice_invalid' as const };
    }
    const chosen = candidates[index]!;
    return this.createPendingAction(tenant, student, intent, {
      id: chosen.id,
      kind: chosen.kind,
      title: chosen.title,
      startsAt: new Date(chosen.startsAt),
    });
  }

  private async executePendingAction(
    tenant: TenantRow,
    student: StudentRow,
    intent: Intent,
    targetId: string | null,
  ) {
    await this.clearPendingSession(student.id);
    if (intent === 'onboarding') {
      return this.startOnboarding(tenant, student);
    }
    if (intent === 'confirm') {
      if (!targetId) return this.sendIntentNotFound(tenant, student, intent);
      return this.confirmParticipant(tenant, student, targetId);
    }
    if (intent === 'cancel') {
      if (!targetId) return this.sendIntentNotFound(tenant, student, intent);
      return this.cancelParticipant(tenant, student, targetId);
    }
    if (intent === 'accept_offer') {
      if (!targetId) return this.sendIntentNotFound(tenant, student, intent);
      const offer = await this.findActionableOffer(tenant.id, student.id, targetId, true);
      if (!offer) return this.sendIntentNotFound(tenant, student, intent);
      return this.applyAcceptOffer(tenant, student, offer);
    }
    if (intent === 'decline_offer') {
      if (!targetId) return this.sendIntentNotFound(tenant, student, intent);
      const offer = await this.findActionableOffer(tenant.id, student.id, targetId, false);
      if (!offer) return this.sendIntentNotFound(tenant, student, intent);
      return this.applyDeclineOffer(tenant, student, offer);
    }
    return this.sendIntentNotFound(tenant, student, intent);
  }

  private async findActionableOffer(
    tenantId: string,
    studentId: string,
    offerId: string,
    requireOpenLesson: boolean,
  ): Promise<OfferRow | null> {
    const result = await this.deps.db.query<OfferRow>(
      `SELECT o.* FROM recovery_offers o
       JOIN lessons l ON l.id=o.lesson_id AND l.tenant_id=o.tenant_id
       WHERE o.tenant_id=$1 AND o.student_id=$2 AND o.id=$3
         AND o.status='sent' AND o.expires_at IS NOT NULL AND o.expires_at > $4
         ${requireOpenLesson ? "AND l.status NOT IN ('cancelled','completed') AND l.starts_at > $4" : ''}`,
      [tenantId, studentId, offerId, this.deps.clock.now()],
    );
    return result.rows[0] ?? null;
  }

  private async sendIntentNotFound(tenant: TenantRow, student: StudentRow, intent: Intent) {
    const locale = normalizeLocale(tenant.locale);
    if (intent === 'confirm') {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'I could not find a pending lesson to confirm. Reply LESSONS to see your upcoming sessions.'),
      );
      return { action: 'not_found' as const };
    }
    if (intent === 'cancel') {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'I could not find an active booking to cancel. Reply LESSONS to see your upcoming sessions.'),
      );
      return { action: 'not_found' as const };
    }
    if (intent === 'accept_offer') {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'That offer is no longer available. You will stay on the list for the next opening.'),
      );
      return { action: 'offer_unavailable' as const };
    }
    await this.deps.messages.sendText(tenant.id, student.id, tr(locale, 'That offer is no longer active.'));
    return { action: 'offer_unavailable' as const };
  }

  private async createPendingAction(
    tenant: TenantRow,
    student: StudentRow,
    intent: Intent,
    target: IntentTarget,
  ) {
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const expiresAt = new Date(now.getTime() + PENDING_ACTION_TTL_MS).toISOString();
    await this.saveSession(tenant.id, student.id, 'pending_action', {
      intent,
      targetId: target.id,
      expiresAt,
    });
    const local = localMeta(target.startsAt, tenant.timezone, locale);
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(locale, confirmationTemplate(intent), {
        title: target.title,
        date: local.longDate,
        time: local.time,
      }),
    );
    return { action: 'confirmation_requested' as const, intent };
  }

  private async handleFreeText(tenant: TenantRow, student: StudentRow, body: string) {
    const { config, intent: classifier } = this.deps;
    if (!config.aiIntentEnabled || !classifier) return null;
    const ctx = await this.buildIntentContext(tenant, student, body);
    const started = Date.now();
    let result: IntentResult | null = null;
    try {
      result = await classifier.classify(ctx);
    } catch {
      result = null;
    }
    const latencyMs = Math.max(0, Date.now() - started);
    const actionable = result ? isActionable(result, config.aiMinConfidence) : false;
    const shadow = config.aiIntentShadow;
    await audit(this.deps.db, {
      tenantId: tenant.id,
      action: shadow ? 'webhook.intent_shadow' : 'webhook.intent_classified',
      entityType: 'student',
      entityId: student.id,
      metadata: {
        intent: result?.intent ?? null,
        confidence: result?.confidence ?? null,
        actionable,
        shadow,
        provider: config.aiProvider,
        model: config.aiModel,
        latencyMs,
      },
    });
    if (!result || !actionable) return null;
    if (shadow) return null;
    if (isReadOnly(result.intent)) {
      if (result.intent === 'wallet') {
        await this.deps.messages.sendText(
          tenant.id,
          student.id,
          tr(normalizeLocale(tenant.locale), 'You have {count} lesson credit{plural} in your wallet.', {
            count: student.credit_balance,
            plural: student.credit_balance === 1 ? '' : 's',
          }),
        );
        return { action: 'wallet' as const };
      }
      if (result.intent === 'upcoming') {
        await this.sendUpcoming(tenant, student);
        return { action: 'upcoming' as const };
      }
      await this.sendHelp(tenant, student);
      return { action: 'help' as const };
    }
    if (isStateChanging(result.intent)) {
      return this.requestConfirmation(tenant, student, result);
    }
    return null;
  }

  private async buildIntentContext(
    tenant: TenantRow,
    student: StudentRow,
    body: string,
  ): Promise<IntentContext> {
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const upcomingResult = await this.deps.db.query<{ title: string; starts_at: Date }>(
      `SELECT l.title, l.starts_at
       FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND lp.status IN ('pending','confirmed')
         AND l.starts_at > $3 AND l.status NOT IN ('cancelled','completed')
       ORDER BY l.starts_at ASC LIMIT 5`,
      [tenant.id, student.id, now],
    );
    const upcoming = upcomingResult.rows.map((row) => {
      const local = localMeta(row.starts_at, tenant.timezone, locale);
      return { title: row.title, date: local.longDate, time: local.time };
    });
    let offer: IntentContext['offer'] = null;
    const activeOffer = await this.deps.recovery.findActiveOfferForStudent(tenant.id, student.id);
    if (activeOffer) {
      const lessonResult = await this.deps.db.query<{ title: string; starts_at: Date }>(
        'SELECT title, starts_at FROM lessons WHERE tenant_id=$1 AND id=$2',
        [tenant.id, activeOffer.lesson_id],
      );
      const lesson = lessonResult.rows[0];
      if (lesson) {
        const local = localMeta(lesson.starts_at, tenant.timezone, locale);
        const expiresInMinutes = activeOffer.expires_at
          ? Math.max(0, Math.round((new Date(activeOffer.expires_at).getTime() - now.getTime()) / 60_000))
          : 0;
        offer = { title: lesson.title, date: local.longDate, time: local.time, expiresInMinutes };
      }
    }
    return {
      locale,
      studentFirstName: student.full_name.split(' ')[0] ?? '',
      upcoming,
      offer,
      message: body.slice(0, this.deps.config.aiMaxInputChars),
    };
  }

  private async requestConfirmation(tenant: TenantRow, student: StudentRow, result: IntentResult) {
    const intent = result.intent;
    const locale = normalizeLocale(tenant.locale);
    if (intent === 'onboarding') {
      const expiresAt = new Date(this.deps.clock.now().getTime() + PENDING_ACTION_TTL_MS).toISOString();
      await this.saveSession(tenant.id, student.id, 'pending_action', {
        intent,
        targetId: null,
        expiresAt,
      });
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'Reply YES to start the 3-question assessment.'),
      );
      return { action: 'confirmation_requested' as const, intent };
    }
    const targets = await this.loadIntentTargets(tenant, student, intent);
    if (targets.length === 0) return this.sendIntentNotFound(tenant, student, intent);
    const matched = this.matchTargets(targets, result.lessonRef, tenant.timezone);
    const candidates = matched.length > 0 ? matched : targets;
    if (candidates.length === 1) {
      return this.createPendingAction(tenant, student, intent, candidates[0]!);
    }
    const now = this.deps.clock.now();
    const expiresAt = new Date(now.getTime() + PENDING_ACTION_TTL_MS).toISOString();
    await this.saveSession(tenant.id, student.id, 'pending_choice', {
      intent,
      expiresAt,
      candidates: candidates.map((target) => ({
        id: target.id,
        kind: target.kind,
        title: target.title,
        startsAt: target.startsAt.toISOString(),
      })),
    });
    const options = candidates
      .map((target, index) => {
        const local = localMeta(target.startsAt, tenant.timezone, locale);
        const label = tr(locale, '{title} · {date} at {time}', {
          title: target.title,
          date: local.longDate,
          time: local.time,
        });
        return `${index + 1}. ${label}`;
      })
      .join('\n');
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(locale, 'Which session do you mean? Reply with a number:\n{options}', { options }),
    );
    return { action: 'choice_requested' as const, intent };
  }

  private async loadIntentTargets(
    tenant: TenantRow,
    student: StudentRow,
    intent: Intent,
  ): Promise<IntentTarget[]> {
    const now = this.deps.clock.now();
    if (intent === 'accept_offer' || intent === 'decline_offer') {
      const result = await this.deps.db.query<{ id: string; title: string; starts_at: Date }>(
        `SELECT o.id, l.title, l.starts_at
         FROM recovery_offers o
         JOIN lessons l ON l.id=o.lesson_id AND l.tenant_id=o.tenant_id
         WHERE o.tenant_id=$1 AND o.student_id=$2
           AND o.status='sent' AND o.expires_at IS NOT NULL AND o.expires_at > $3
           AND l.status NOT IN ('cancelled','completed')
         ORDER BY l.starts_at ASC LIMIT 10`,
        [tenant.id, student.id, now],
      );
      return result.rows.map((row) => ({
        id: row.id,
        kind: 'offer' as const,
        title: row.title,
        startsAt: new Date(row.starts_at),
      }));
    }
    const result = await this.deps.db.query<{ id: string; title: string; starts_at: Date }>(
      `SELECT lp.id, l.title, l.starts_at
       FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2
         AND lp.status IN ('pending','confirmed')
         AND l.starts_at > $3 AND l.status NOT IN ('cancelled','completed')
       ORDER BY l.starts_at ASC LIMIT 10`,
      [tenant.id, student.id, now],
    );
    return result.rows.map((row) => ({
      id: row.id,
      kind: 'participant' as const,
      title: row.title,
      startsAt: new Date(row.starts_at),
    }));
  }

  private matchTargets(
    targets: IntentTarget[],
    ref: LessonRef | undefined,
    timezone: string,
  ): IntentTarget[] {
    if (!ref) return targets;
    const title = ref.title?.trim();
    const date = ref.date?.trim();
    const time = ref.time?.trim();
    if (!title && !date && !time) return targets;
    const nowLocal = DateTime.fromJSDate(this.deps.clock.now(), { zone: zone(timezone) });
    return targets.filter((target) => {
      const local = DateTime.fromJSDate(target.startsAt, { zone: zone(timezone) });
      if (title && !titleMatches(title, target.title)) return false;
      if (date && !dateMatches(date, local, nowLocal)) return false;
      if (time && !timeMatches(time, local)) return false;
      return true;
    });
  }

  private async sendHelp(tenant: TenantRow, student: StudentRow) {
    const locale = normalizeLocale(tenant.locale);
    await this.deps.messages.queueOutbound({
      tenantId: tenant.id,
      studentId: student.id,
      body: tr(
        locale,
        'I can help with: confirm or cancel a lesson, claim a last-minute opening, check your credit wallet, or run a 3-question level assessment. What would you like to do?',
      ),
      buttons: [
        { id: 'onboard_start', title: tr(locale, 'Assess level') },
        { id: 'upcoming', title: tr(locale, 'Next lessons') },
      ],
      kind: 'buttons',
    });
  }

  private async sendUpcoming(tenant: TenantRow, student: StudentRow) {
    const locale = normalizeLocale(tenant.locale);
    const result = await this.deps.db.query<{
      title: string;
      starts_at: Date;
      status: string;
      participant_status: string;
    }>(
      `SELECT l.title, l.starts_at, l.status, lp.status AS participant_status
       FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND lp.status IN ('pending','confirmed')
         AND l.starts_at > $3 AND l.status NOT IN ('cancelled','completed')
       ORDER BY l.starts_at ASC LIMIT 5`,
      [tenant.id, student.id, this.deps.clock.now()],
    );
    if (result.rows.length === 0) {
      await this.deps.messages.sendText(
        tenant.id,
        student.id,
        tr(locale, 'You have no upcoming sessions right now.'),
      );
      return;
    }
    const lines = result.rows.map((row) => {
      const local = localMeta(row.starts_at, tenant.timezone, locale);
      return tr(locale, '• {title} — {date} at {time} ({status})', {
        title: row.title,
        date: local.longDate,
        time: local.time,
        status: tr(locale, `status.${row.participant_status}`),
      });
    });
    await this.deps.messages.sendText(
      tenant.id,
      student.id,
      tr(locale, 'Your next sessions:\n{lines}\n\nReply to a reminder with Confirm or Cancel.', {
        lines: lines.join('\n'),
      }),
    );
  }

  async sendRecoveryOfferReminder(tenant: TenantRow, offer: OfferRow) {
    const locale = normalizeLocale(tenant.locale);
    const lesson = await this.deps.db.query<{ title: string; starts_at: Date }>(
      'SELECT title, starts_at FROM lessons WHERE id=$1',
      [offer.lesson_id],
    );
    const row = lesson.rows[0];
    if (!row) return;
    const local = localMeta(row.starts_at, tenant.timezone, locale);
    await this.deps.messages.sendText(
      tenant.id,
      offer.student_id,
      tr(
        locale,
        'Reminder: your spot for {title} on {date} at {time} is still open. It expires {expires}.',
        {
          title: row.title,
          date: local.longDate,
          time: local.time,
          expires: relativeTime(offer.expires_at ?? new Date(), this.deps.clock.now(), locale),
        },
      ),
    );
  }
}
