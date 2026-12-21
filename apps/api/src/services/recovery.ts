import type { Database, SqlClient } from '../db/database';
import type { Clock } from '../core/clock';
import type {
  CampaignRow,
  LessonRow,
  OfferRow,
  ParticipantRow,
  StudentRow,
  TenantRow,
  UserRow,
} from '../db/rows';
import { num, parseJsonArray } from '../db/rows';
import { conflict, notFound } from '../core/errors';
import { newId, newToken } from '../core/crypto';
import { eligibleCandidates, type RecoveryCandidate } from '../domain/recovery';
import { localMeta, monthBounds } from '../core/time';
import { formatMoney, normalizeLocale, tr } from '../i18n/messages';
import { audit } from './audit';
import { applyCreditDelta } from './credits';
import { notifyTx } from './notifications';
import { mapOffer, mapOfferWithStudent } from './presenters';
import type { MessageService } from './messages';

interface CandidateRow {
  student_id: string;
  full_name: string;
  level: string | number;
  credit_balance: number;
  attendance_rate: string | number;
  preferred_days: number[] | string;
  preferred_time_start: string | null;
  preferred_time_end: string | null;
  waitlisted: boolean;
  last_offered_at: Date | null;
}

export interface StartCampaignInput {
  tenant: TenantRow;
  lessonId: string;
  vacatedParticipantId?: string | null;
  reason?: string;
  actorUserId?: string | null;
}

export class RecoveryService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      messages: MessageService;
    },
  ) {}

  async startCampaign(input: StartCampaignInput): Promise<{ id: string; offerId: string | null } | null> {
    const { tenant } = input;
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const result = await this.deps.db.transaction(async (tx) => {
      const lessonResult = await tx.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, input.lessonId],
      );
      const lesson = lessonResult.rows[0];
      if (!lesson) throw notFound('Lesson not found');
      if (['cancelled', 'completed'].includes(lesson.status)) return null;
      if (lesson.starts_at <= now) return null;

      const existingCampaign = await tx.query<CampaignRow>(
        "SELECT * FROM recovery_campaigns WHERE lesson_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 1",
        [input.lessonId],
      );
      if (existingCampaign.rows[0]) {
        const existingOffer = await tx.query<OfferRow>(
          "SELECT * FROM recovery_offers WHERE campaign_id=$1 AND status='sent' ORDER BY created_at DESC LIMIT 1",
          [existingCampaign.rows[0].id],
        );
        return { id: existingCampaign.rows[0].id, offerId: existingOffer.rows[0]?.id ?? null };
      }

      const seats = await tx.query<{ count: number | string }>(
        `SELECT count(*)::int AS count FROM lesson_participants
         WHERE lesson_id=$1 AND status IN ('pending','confirmed','attended')`,
        [input.lessonId],
      );
      if (Number(seats.rows[0]?.count ?? 0) >= lesson.capacity) return null;

      const previouslyOffered = await tx.query<{ student_id: string }>(
        `SELECT DISTINCT student_id FROM recovery_offers
         WHERE tenant_id=$1 AND lesson_id=$2`,
        [tenant.id, lesson.id],
      );
      const candidates = await this.collectCandidates(
        tx,
        tenant,
        lesson,
        previouslyOffered.rows.map((row) => row.student_id),
      );
      const campaignId = newId();
      await tx.query(
        `INSERT INTO recovery_campaigns
          (id, tenant_id, lesson_id, vacated_participant_id, status, reason, candidate_count, created_at)
         VALUES ($1,$2,$3,$4,'active',$5,$6,$7)`,
        [
          campaignId,
          tenant.id,
          lesson.id,
          input.vacatedParticipantId ?? null,
          input.reason ?? 'cancellation',
          candidates.length,
          now,
        ],
      );
      const campaign = await tx.query<CampaignRow>('SELECT * FROM recovery_campaigns WHERE id=$1', [campaignId]);
      if (candidates.length === 0) {
        await tx.query(
          "UPDATE recovery_campaigns SET status='exhausted', closed_at=$1 WHERE id=$2",
          [now, campaignId],
        );
        await notifyTx(tx, {
          tenantId: tenant.id,
          type: 'recovery',
          title: tr(locale, 'No matching students for the open slot'),
          body: tr(locale, 'The waitlist has no eligible student. Add a student or retry later.'),
          link: '/recovery',
        });
        return { id: campaignId, offerId: null };
      }
      const offer = await this.createOfferTx(tx, tenant, lesson, campaign.rows[0], candidates[0], 1);
      await audit(tx, {
        tenantId: tenant.id,
        actorUserId: input.actorUserId,
        action: 'recovery.campaign_started',
        entityType: 'lesson',
        entityId: lesson.id,
        metadata: { campaignId, candidates: candidates.length, offerId: offer.id },
      });
      return { id: campaignId, offerId: offer.id };
    });
    return result;
  }

  async acceptOffer(
    tenant: TenantRow,
    offerId: string,
    actor: UserRow | null,
    source: 'whatsapp' | 'dashboard' | 'simulator' = 'dashboard',
  ) {
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const result = await this.deps.db.transaction(async (tx) => {
      const offerResult = await tx.query<OfferRow>(
        'SELECT * FROM recovery_offers WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, offerId],
      );
      const offer = offerResult.rows[0];
      if (!offer) throw notFound('Recovery offer not found');
      if (offer.status === 'accepted') throw conflict('This slot has already been claimed');
      if (offer.status !== 'sent') throw conflict('This offer is no longer active');
      if (!offer.expires_at || offer.expires_at <= now) {
        await tx.query("UPDATE recovery_offers SET status='expired', responded_at=$1 WHERE id=$2", [now, offerId]);
        // Keep the cascade moving inside the same transaction: the scheduler's
        // expireOffer() cannot advance an offer that is already marked expired.
        await this.advanceCampaignTx(tx, tenant, offer.campaign_id);
        return { expired: true as const };
      }

      const lessonResult = await tx.query<LessonRow>(
        'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, offer.lesson_id],
      );
      const lesson = lessonResult.rows[0];
      if (!lesson) throw notFound('Lesson not found');
      if (['cancelled', 'completed'].includes(lesson.status)) {
        throw conflict('The lesson has been closed');
      }
      if (lesson.starts_at <= now) throw conflict('The lesson has already started');

      const seats = await tx.query<{ count: number | string }>(
        `SELECT count(*)::int AS count FROM lesson_participants
         WHERE lesson_id=$1 AND status IN ('pending','confirmed','attended')`,
        [lesson.id],
      );
      if (Number(seats.rows[0]?.count ?? 0) >= lesson.capacity) {
        await tx.query("UPDATE recovery_offers SET status='expired', responded_at=$1 WHERE id=$2", [now, offerId]);
        return { expired: true as const };
      }

      const overlap = await tx.query(
        `SELECT l.id FROM lesson_participants lp JOIN lessons l ON l.id=lp.lesson_id
         WHERE lp.student_id=$1 AND lp.tenant_id=$2 AND lp.status IN ('pending','confirmed')
           AND l.status NOT IN ('cancelled','completed')
           AND l.starts_at < $4 AND l.ends_at > $3 AND l.id <> $5
         LIMIT 1`,
        [offer.student_id, tenant.id, lesson.starts_at, lesson.ends_at, lesson.id],
      );
      if (overlap.rows[0]) throw conflict('This student now has an overlapping session');

      const alreadyIn = await tx.query(
        'SELECT id FROM lesson_participants WHERE lesson_id=$1 AND student_id=$2',
        [lesson.id, offer.student_id],
      );
      if (alreadyIn.rows[0]) throw conflict('This student is already on the lesson');

      const studentResult = await tx.query<StudentRow>(
        'SELECT * FROM students WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, offer.student_id],
      );
      const student = studentResult.rows[0];
      if (!student) throw notFound('Student not found');
      if (student.credit_balance < 1) throw conflict('Student has no lesson credit left');

      const participantId = newId();
      await tx.query(
        `INSERT INTO lesson_participants
          (id, tenant_id, lesson_id, student_id, status, credit_applied, confirmed_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'confirmed',true,$5,$5,$5)`,
        [participantId, tenant.id, lesson.id, offer.student_id, now],
      );
      const credit = await applyCreditDelta(tx, {
        tenantId: tenant.id,
        studentId: offer.student_id,
        delta: -1,
        reason: 'recovery_booking',
        referenceType: 'recovery_offer',
        referenceId: offer.id,
        createdBy: actor?.id,
        metadata: { lessonId: lesson.id },
      });
      await tx.query(
        "UPDATE recovery_offers SET status='accepted', responded_at=$1 WHERE id=$2",
        [now, offer.id],
      );
      await tx.query(
        `UPDATE recovery_campaigns
         SET status='filled', recovered_participant_id=$1, closed_at=$2
         WHERE id=$3`,
        [participantId, now, offer.campaign_id],
      );
      await tx.query(
        `UPDATE recovery_offers SET status='superseded'
         WHERE campaign_id=$1 AND id<>$2 AND status IN ('sent','queued')`,
        [offer.campaign_id, offer.id],
      );
      await tx.query("UPDATE lessons SET status='recovered', updated_at=now() WHERE id=$1", [lesson.id]);

      const local = localMeta(lesson.starts_at, tenant.timezone, locale);
      const firstName = student.full_name.split(' ')[0];
      await this.deps.messages.queueOutboundTx(tx, {
        tenantId: tenant.id,
        studentId: student.id,
        body: tr(locale, 'You are in, {firstName}! {title} on {date} at {time} is confirmed. See you there.', {
          firstName,
          title: lesson.title,
          date: local.longDate,
          time: local.time,
        }),
        templateName: 'booking_confirmed',
        templateParams: [lesson.title, local.longDate, local.time],
        templateLanguage: locale,
      });
      await notifyTx(tx, {
        tenantId: tenant.id,
        type: 'recovery',
        title: tr(locale, 'Slot recovered: {student}', { student: student.full_name }),
        body: tr(locale, '{title} on {date} at {time} is full again. Value saved: {value}.', {
          title: lesson.title,
          date: local.longDate,
          time: local.time,
          value: formatMoney(lesson.price_cents, tenant.currency, locale),
        }),
        link: '/recovery',
      });
      await audit(tx, {
        tenantId: tenant.id,
        actorUserId: actor?.id,
        action: 'recovery.offer_accepted',
        entityType: 'lesson',
        entityId: lesson.id,
        metadata: { offerId: offer.id, studentId: student.id, source, valueCents: lesson.price_cents },
      });
      return {
        expired: false as const,
        offerId: offer.id,
        campaignId: offer.campaign_id,
        lessonId: lesson.id,
        studentId: student.id,
        studentName: student.full_name,
        creditBalance: credit.balance,
        valueCents: lesson.price_cents,
      };
    });

    if (result.expired) {
      throw conflict('Sorry, that offer just expired. The next candidate has been notified.');
    }
    return result;
  }

  async declineOffer(
    tenant: TenantRow,
    offerId: string,
    actor: UserRow | null,
    source: 'whatsapp' | 'dashboard' | 'simulator' = 'dashboard',
  ) {
    const now = this.deps.clock.now();
    const result = await this.deps.db.transaction(async (tx) => {
      const offerResult = await tx.query<OfferRow>(
        'SELECT * FROM recovery_offers WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, offerId],
      );
      const offer = offerResult.rows[0];
      if (!offer) throw notFound('Recovery offer not found');
      if (offer.status !== 'sent') throw conflict('This offer is no longer active');
      await tx.query("UPDATE recovery_offers SET status='declined', responded_at=$1 WHERE id=$2", [now, offer.id]);
      const next = await this.advanceCampaignTx(tx, tenant, offer.campaign_id);
      return { offerId: offer.id, nextOfferId: next?.id ?? null };
    });
    await audit(this.deps.db, {
      tenantId: tenant.id,
      actorUserId: actor?.id,
      action: 'recovery.offer_declined',
      entityType: 'recovery_offer',
      entityId: offerId,
      metadata: { source },
    });
    return result;
  }

  async expireOffer(tenant: TenantRow, offerId: string): Promise<{ nextOfferId: string | null }> {
    const now = this.deps.clock.now();
    return this.deps.db.transaction(async (tx) => {
      const offerResult = await tx.query<OfferRow>(
        'SELECT * FROM recovery_offers WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
        [tenant.id, offerId],
      );
      const offer = offerResult.rows[0];
      if (!offer || offer.status !== 'sent') return { nextOfferId: null };
      if (offer.expires_at && offer.expires_at > now) return { nextOfferId: null };
      await tx.query("UPDATE recovery_offers SET status='expired', responded_at=$1 WHERE id=$2", [now, offerId]);
      const next = await this.advanceCampaignTx(tx, tenant, offer.campaign_id);
      return { nextOfferId: next?.id ?? null };
    });
  }

  private async advanceCampaignTx(tx: SqlClient, tenant: TenantRow, campaignId: string): Promise<OfferRow | null> {
    const campaignResult = await tx.query<CampaignRow>(
      'SELECT * FROM recovery_campaigns WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
      [tenant.id, campaignId],
    );
    const campaign = campaignResult.rows[0];
    if (!campaign || campaign.status !== 'active') return null;
    const lessonResult = await tx.query<LessonRow>(
      'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2',
      [tenant.id, campaign.lesson_id],
    );
    const lesson = lessonResult.rows[0];
    if (!lesson || ['cancelled', 'completed'].includes(lesson.status)) {
      await tx.query("UPDATE recovery_campaigns SET status='cancelled', closed_at=now() WHERE id=$1", [campaignId]);
      return null;
    }
    const now = this.deps.clock.now();
    if (lesson.starts_at <= now) {
      await tx.query("UPDATE recovery_campaigns SET status='cancelled', closed_at=now() WHERE id=$1", [campaignId]);
      return null;
    }
    const seats = await tx.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM lesson_participants
       WHERE lesson_id=$1 AND status IN ('pending','confirmed','attended')`,
      [lesson.id],
    );
    if (Number(seats.rows[0]?.count ?? 0) >= lesson.capacity) {
      await tx.query("UPDATE recovery_campaigns SET status='filled', closed_at=now() WHERE id=$1", [campaignId]);
      return null;
    }
    const offered = await tx.query<{ student_id: string; rank: number }>(
      'SELECT student_id, rank FROM recovery_offers WHERE campaign_id=$1 ORDER BY rank ASC',
      [campaignId],
    );
    const candidates = await this.collectCandidates(
      tx,
      tenant,
      lesson,
      offered.rows.map((row) => row.student_id),
    );
    if (candidates.length === 0) {
      await tx.query("UPDATE recovery_campaigns SET status='exhausted', closed_at=$1 WHERE id=$2", [
        now,
        campaignId,
      ]);
      await tx.query("UPDATE lessons SET status='vacant', updated_at=now() WHERE id=$1 AND status<>'cancelled'", [
        lesson.id,
      ]);
      await notifyTx(tx, {
        tenantId: tenant.id,
        type: 'recovery',
        title: tr(normalizeLocale(tenant.locale), 'Recovery list exhausted'),
        body: tr(normalizeLocale(tenant.locale), 'No eligible student accepted {title}. The slot is still open.', {
          title: lesson.title,
        }),
        link: '/recovery',
      });
      return null;
    }
    const nextRank = Math.max(0, ...offered.rows.map((row) => row.rank)) + 1;
    return this.createOfferTx(tx, tenant, lesson, campaign, candidates[0], nextRank);
  }

  private async createOfferTx(
    tx: SqlClient,
    tenant: TenantRow,
    lesson: LessonRow,
    campaign: CampaignRow,
    candidate: RecoveryCandidate,
    rank: number,
  ): Promise<OfferRow> {
    const locale = normalizeLocale(tenant.locale);
    const now = this.deps.clock.now();
    const ttl = tenant.recovery_offer_ttl_minutes;
    const expiresAt = new Date(now.getTime() + ttl * 60_000);
    const offerId = newId();
    const token = newToken();
    const local = localMeta(lesson.starts_at, tenant.timezone, locale);
    const firstName = candidate.fullName.split(' ')[0];
    const body = tr(
      locale,
      'Hi {firstName}, a spot just opened for {title} on {date} at {time}. First to accept gets it — the offer expires in {ttl} minutes.',
      {
        firstName,
        title: lesson.title,
        date: local.longDate,
        time: local.time,
        ttl,
      },
    );
    const inserted = await tx.query<OfferRow>(
      `INSERT INTO recovery_offers
        (id, tenant_id, campaign_id, lesson_id, student_id, rank, status, token, expires_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'sent',$7,$8,$9)
       RETURNING *`,
      [offerId, tenant.id, campaign.id, lesson.id, candidate.studentId, rank, token, expiresAt, now],
    );
    await this.deps.messages.queueOutboundTx(tx, {
      tenantId: tenant.id,
      studentId: candidate.studentId,
      body,
      buttons: [
        { id: `accept_${token}`, title: tr(locale, 'Accept') },
        { id: `decline_${token}`, title: tr(locale, 'Decline') },
      ],
      templateName: 'slot_offer',
      templateParams: [lesson.title, local.longDate, local.time, String(ttl)],
      templateLanguage: locale,
      kind: 'template',
    });
    await tx.query(
      `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
       VALUES ($1,$2,'recovery.expire',$3,$4,$5)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [
        newId(),
        tenant.id,
        expiresAt,
        JSON.stringify({ offerId }),
        `offer.expire:${offerId}`,
      ],
    );
    await notifyTx(tx, {
      tenantId: tenant.id,
      type: 'recovery',
      title: tr(locale, 'Recovery offer sent to {name}', { name: candidate.fullName }),
      body: tr(locale, '{title} · {date} at {time} · offer #{rank}', {
        title: lesson.title,
        date: local.longDate,
        time: local.time,
        rank,
      }),
      link: '/recovery',
    });
    return inserted.rows[0];
  }

  private async collectCandidates(
    tx: SqlClient,
    tenant: TenantRow,
    lesson: LessonRow,
    alreadyOffered: string[],
  ): Promise<ReturnType<typeof eligibleCandidates>> {
    const rows = await tx.query<CandidateRow>(
      `SELECT s.id AS student_id, s.full_name, s.level, s.credit_balance, s.attendance_rate,
              s.preferred_days, s.preferred_time_start, s.preferred_time_end,
              EXISTS (SELECT 1 FROM waitlist w WHERE w.student_id=s.id AND w.active) AS waitlisted,
              (SELECT max(o.created_at) FROM recovery_offers o
                WHERE o.student_id=s.id AND o.tenant_id=s.tenant_id) AS last_offered_at
       FROM students s
       WHERE s.tenant_id=$1 AND s.status='active'
         AND s.opt_in_at IS NOT NULL AND s.opt_out_at IS NULL
         AND s.credit_balance >= 1
         AND NOT EXISTS (
           SELECT 1 FROM lesson_participants x
           WHERE x.lesson_id=$2 AND x.student_id=s.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM recovery_offers ro
           WHERE ro.tenant_id=s.tenant_id AND ro.lesson_id=$2 AND ro.student_id=s.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM lesson_participants lp
           JOIN lessons l ON l.id=lp.lesson_id
           WHERE lp.student_id=s.id AND lp.status IN ('pending','confirmed')
             AND l.status NOT IN ('cancelled','completed')
             AND l.starts_at < $4 AND l.ends_at > $3
         )`,
      [tenant.id, lesson.id, lesson.starts_at, lesson.ends_at],
    );
    const local = localMeta(lesson.starts_at, tenant.timezone);
    const candidates: RecoveryCandidate[] = rows.rows.map((row) => ({
      studentId: row.student_id,
      fullName: row.full_name,
      level: num(row.level, 3),
      creditBalance: row.credit_balance,
      attendanceRate: num(row.attendance_rate, 0.9),
      preferredDays: parseJsonArray(row.preferred_days),
      preferredTimeStart: row.preferred_time_start,
      preferredTimeEnd: row.preferred_time_end,
      waitlisted: row.waitlisted,
      lastOfferedAt: row.last_offered_at,
    }));
    return eligibleCandidates(candidates, {
      lessonStart: lesson.starts_at,
      lessonEnd: lesson.ends_at,
      localDayOfWeek: local.dayOfWeek,
      localStartMinutes: local.minutes,
      lessonLevelMin: num(lesson.level_min, 1),
      lessonLevelMax: num(lesson.level_max, 5),
      tolerance: num(tenant.recovery_level_tolerance, 0.75),
      alreadyOfferedStudentIds: alreadyOffered,
      busyStudentIds: [],
    });
  }

  async pipeline(tenantId: string) {
    const now = this.deps.clock.now();
    const campaigns = await this.deps.db.query<
      CampaignRow & {
        lesson_title: string;
        starts_at: Date;
        ends_at: Date;
        price_cents: number;
        capacity: number;
        lesson_status: string;
        resource_name: string | null;
        original_name: string | null;
        seats_taken: number | string;
      }
    >(
      `SELECT c.*, l.title AS lesson_title, l.starts_at, l.ends_at, l.price_cents, l.capacity,
              l.status AS lesson_status, r.name AS resource_name,
              s.full_name AS original_name,
              (SELECT count(*)::int FROM lesson_participants p
                WHERE p.lesson_id=l.id AND p.status IN ('pending','confirmed','attended')) AS seats_taken
       FROM recovery_campaigns c
       JOIN lessons l ON l.id=c.lesson_id
       LEFT JOIN resources r ON r.id=l.resource_id
       LEFT JOIN lesson_participants vp ON vp.id=c.vacated_participant_id
       LEFT JOIN students s ON s.id=vp.student_id
       WHERE c.tenant_id=$1 AND c.status='active'
       ORDER BY l.starts_at ASC`,
      [tenantId],
    );
    const active = [];
    for (const campaign of campaigns.rows) {
      const offers = await this.deps.db.query<OfferRow & { student_name: string; student_level: string | number; student_credits: number; phone_e164: string }>(
        `SELECT o.*, s.full_name AS student_name, s.level AS student_level,
                s.credit_balance AS student_credits, s.phone_e164
         FROM recovery_offers o JOIN students s ON s.id=o.student_id
         WHERE o.campaign_id=$1
         ORDER BY o.rank ASC`,
        [campaign.id],
      );
      const current = offers.rows.find((offer) => offer.status === 'sent') ?? null;
      const original = campaign.vacated_participant_id
        ? await this.deps.db.query<{ full_name: string; phone_e164: string }>(
            `SELECT s.full_name, s.phone_e164 FROM lesson_participants lp
             JOIN students s ON s.id=lp.student_id WHERE lp.id=$1`,
            [campaign.vacated_participant_id],
          )
        : null;
      active.push({
        id: campaign.id,
        status: campaign.status,
        reason: campaign.reason,
        createdAt: campaign.created_at,
        candidateCount: campaign.candidate_count,
        lesson: {
          id: campaign.lesson_id,
          title: campaign.lesson_title,
          startsAt: campaign.starts_at,
          endsAt: campaign.ends_at,
          priceCents: campaign.price_cents,
          capacity: campaign.capacity,
          seatsTaken: Number(campaign.seats_taken),
          status: campaign.lesson_status,
          resource: campaign.resource_name,
        },
        originalStudent: original?.rows[0]
          ? { name: original.rows[0].full_name, phone: original.rows[0].phone_e164 }
          : campaign.original_name
            ? { name: campaign.original_name, phone: null }
            : null,
        currentOffer: current
          ? mapOfferWithStudent(current, {
              full_name: current.student_name,
              level: current.student_level,
              credit_balance: current.student_credits,
              phone_e164: current.phone_e164,
            })
          : null,
        offerHistory: offers.rows.map((offer) =>
          mapOffer(offer, {
            full_name: offer.student_name,
            level: offer.student_level,
            credit_balance: offer.student_credits,
          }),
        ),
        secondsRemaining: current?.expires_at
          ? Math.max(0, Math.round((new Date(current.expires_at).getTime() - now.getTime()) / 1000))
          : null,
      });
    }
    return active;
  }

  async history(tenantId: string, limit = 30) {
    const result = await this.deps.db.query<
      CampaignRow & {
        lesson_title: string;
        starts_at: Date;
        price_cents: number;
        recovered_name: string | null;
        original_name: string | null;
      }
    >(
      `SELECT c.*, l.title AS lesson_title, l.starts_at, l.price_cents,
              rs.full_name AS recovered_name, os.full_name AS original_name
       FROM recovery_campaigns c
       JOIN lessons l ON l.id=c.lesson_id
       LEFT JOIN lesson_participants rp ON rp.id=c.recovered_participant_id
       LEFT JOIN students rs ON rs.id=rp.student_id
       LEFT JOIN lesson_participants op ON op.id=c.vacated_participant_id
       LEFT JOIN students os ON os.id=op.student_id
       WHERE c.tenant_id=$1 AND c.status IN ('filled','exhausted','cancelled')
       ORDER BY c.created_at DESC
       LIMIT $2`,
      [tenantId, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      status: row.status,
      reason: row.reason,
      createdAt: row.created_at,
      closedAt: row.closed_at,
      candidateCount: row.candidate_count,
      lessonTitle: row.lesson_title,
      startsAt: row.starts_at,
      priceCents: row.price_cents,
      recoveredStudent: row.recovered_name,
      originalStudent: row.original_name,
      minutesToFill:
        row.status === 'filled' && row.closed_at
          ? Math.max(0, Math.round((new Date(row.closed_at).getTime() - new Date(row.created_at).getTime()) / 60000))
          : null,
    }));
  }

  async metrics(tenantId: string) {
    const now = this.deps.clock.now();
    const tenantResult = await this.deps.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [tenantId]);
    const tenant = tenantResult.rows[0];
    if (!tenant) throw notFound('Tenant not found');
    const month = monthBounds(now, tenant.timezone);
    const result = await this.deps.db.query<{
      filled: number | string;
      total: number | string;
      value_cents: number | string;
      avg_minutes: number | string | null;
    }>(
      `SELECT
        count(*) FILTER (WHERE c.status='filled')::int AS filled,
        count(*)::int AS total,
        COALESCE(sum(l.price_cents) FILTER (WHERE c.status='filled'),0)::int AS value_cents,
        avg(EXTRACT(EPOCH FROM (c.closed_at-c.created_at))/60) FILTER (WHERE c.status='filled') AS avg_minutes
       FROM recovery_campaigns c JOIN lessons l ON l.id=c.lesson_id
       WHERE c.tenant_id=$1 AND c.created_at >= $2 AND c.created_at <= $3`,
      [tenantId, month.start, month.end],
    );
    const row = result.rows[0];
    const filled = Number(row?.filled ?? 0);
    const total = Number(row?.total ?? 0);
    return {
      filled,
      total,
      valueCents: Number(row?.value_cents ?? 0),
      recoveryRate: total === 0 ? 0 : Math.round((filled / total) * 100),
      avgMinutesToFill: Math.round(Number(row?.avg_minutes ?? 0)),
    };
  }

  async findActiveOfferForStudent(tenantId: string, studentId: string): Promise<OfferRow | null> {
    const result = await this.deps.db.query<OfferRow>(
      `SELECT * FROM recovery_offers
       WHERE tenant_id=$1 AND student_id=$2 AND status='sent' AND expires_at > $3
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId, studentId, this.deps.clock.now()],
    );
    return result.rows[0] ?? null;
  }

  async findOfferByToken(tenantId: string, token: string): Promise<OfferRow | null> {
    const result = await this.deps.db.query<OfferRow>(
      'SELECT * FROM recovery_offers WHERE tenant_id=$1 AND token=$2',
      [tenantId, token],
    );
    return result.rows[0] ?? null;
  }

  async getCampaign(tenantId: string, campaignId: string) {
    const pipeline = await this.pipeline(tenantId);
    return pipeline.find((campaign) => campaign.id === campaignId) ?? null;
  }
}
