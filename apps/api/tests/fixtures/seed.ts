import { DateTime } from 'luxon';
import type { Database } from '../../src/db/database';
import { newId, newToken, hashPassword } from '../../src/core/crypto';
import { applyCreditDelta } from '../../src/services/credits';

interface SeedStudent {
  name: string;
  level: number;
  credits: number;
  attendance: number;
  days: number[];
  start?: string;
  end?: string;
  optIn?: boolean;
  lead?: boolean;
  phoneIndex: number;
}

const students: SeedStudent[] = [
  { name: 'Sofia Rossi', level: 3.4, credits: 14, attendance: 0.96, days: [2, 4], start: '17:30', end: '20:00', phoneIndex: 1 },
  { name: 'Luca Ferrari', level: 2.8, credits: 9, attendance: 0.88, days: [1, 3], start: '18:00', end: '21:00', phoneIndex: 2 },
  { name: 'Giulia Esposito', level: 4.1, credits: 18, attendance: 0.97, days: [2, 5], start: '17:00', end: '20:00', phoneIndex: 3 },
  { name: 'Matteo Romano', level: 2.2, credits: 7, attendance: 0.82, days: [1, 4], start: '17:00', end: '20:00', phoneIndex: 4 },
  { name: 'Alice Ricci', level: 3.8, credits: 12, attendance: 0.93, days: [3, 5], start: '18:00', end: '21:00', phoneIndex: 5 },
  { name: 'Davide Marino', level: 1.8, credits: 6, attendance: 0.78, days: [1, 3], start: '17:00', end: '19:30', phoneIndex: 6 },
  { name: 'Chiara Greco', level: 4.4, credits: 20, attendance: 0.99, days: [2, 4], start: '17:00', end: '20:00', phoneIndex: 7 },
  { name: 'Lorenzo Bruno', level: 3.0, credits: 9, attendance: 0.9, days: [1, 2, 3, 4], start: '18:00', end: '21:00', phoneIndex: 8 },
  { name: 'Elena Gallo', level: 2.6, credits: 11, attendance: 0.87, days: [2, 4], start: '17:00', end: '20:00', phoneIndex: 9 },
  { name: 'Marco De Luca', level: 3.7, credits: 8, attendance: 0.94, days: [3, 5], start: '18:00', end: '21:00', phoneIndex: 10 },
  { name: 'Sara Fontana', level: 1.5, credits: 10, attendance: 0.8, days: [1, 3], start: '17:00', end: '19:30', phoneIndex: 11 },
  { name: 'Andrea Moretti', level: 4.0, credits: 7, attendance: 0.95, days: [2, 5], start: '17:00', end: '20:00', phoneIndex: 12 },
  { name: 'Martina Barbieri', level: 3.2, credits: 15, attendance: 0.91, days: [1, 4], start: '18:00', end: '21:00', phoneIndex: 13 },
  { name: 'Paolo Santoro', level: 2.0, credits: 9, attendance: 0.75, days: [3, 5], start: '17:00', end: '20:00', phoneIndex: 14 },
  { name: 'Federica Rinaldi', level: 3.9, credits: 13, attendance: 0.96, days: [2, 4], start: '17:00', end: '20:00', phoneIndex: 15 },
  { name: 'Simone Caruso', level: 2.9, credits: 6, attendance: 0.84, days: [1, 3], start: '18:00', end: '21:00', phoneIndex: 16 },
  { name: 'Noemi Vitale', level: 1.9, credits: 11, attendance: 0.79, days: [2, 5], start: '17:00', end: '19:30', phoneIndex: 17 },
  { name: 'Tommaso Lombardi', level: 3.5, credits: 4, attendance: 0.92, days: [1, 4], start: '18:00', end: '21:00', phoneIndex: 18 },
  { name: 'Beatrice Serra', level: 4.2, credits: 4, attendance: 0.98, days: [3, 5], start: '17:00', end: '20:00', phoneIndex: 19 },
  { name: 'Riccardo Greco', level: 2.4, credits: 16, attendance: 0.81, days: [1, 2], start: '18:00', end: '21:00', phoneIndex: 20 },
  { name: 'Emma Colombo', level: 3.1, credits: 13, attendance: 0.9, days: [2, 4], start: '17:00', end: '20:00', phoneIndex: 21 },
  { name: 'Noah Villa', level: 3.0, credits: 0, attendance: 0.9, days: [], lead: true, phoneIndex: 22 },
  { name: 'Adele Fontana', level: 2.7, credits: 5, attendance: 0.88, days: [3], start: '17:00', end: '20:00', lead: true, phoneIndex: 23 },
  { name: 'Pietro Sala', level: 3.6, credits: 8, attendance: 0.89, days: [1, 5], start: '18:00', end: '21:00', phoneIndex: 24 },
];

interface SeedLesson {
  title: string;
  day: number;
  hour: number;
  minute?: number;
  duration: number;
  coach: 'giulia' | 'luca' | 'marco';
  resource: string;
  capacity: number;
  levelMin: number;
  levelMax: number;
  price: number;
  status: string;
  participants: Array<{ name: string; status: string; credit?: boolean }>;
  kind?: string;
}

function localDay(dayOffset: number, hour: number, minute = 0): Date {
  return DateTime.now()
    .setZone('Europe/Rome')
    .startOf('day')
    .plus({ days: dayOffset })
    .set({ hour, minute, second: 0, millisecond: 0 })
    .toUTC()
    .toJSDate();
}

function minuteLater(ms: number): Date {
  return new Date(Date.now() + ms);
}

export async function seedFixture(db: Database, password = 'demo1234'): Promise<{ seeded: boolean }> {
  const existing = await db.query<{ count: number | string }>('SELECT count(*)::int AS count FROM tenants');
  if (Number(existing.rows[0]?.count ?? 0) > 0) return { seeded: false };

  const tenantId = newId();
  const userIds = {
    marco: newId(),
    giulia: newId(),
    luca: newId(),
    sara: newId(),
  };
  const resourceIds = {
    clay1: newId(),
    clay2: newId(),
    indoor: newId(),
    padel: newId(),
    studio: newId(),
  };
  const studentIds = new Map<string, string>();
  const studentRows = new Map<string, SeedStudent>();
  const participantIds = new Map<string, string>();
  const campaignIds: string[] = [];

  for (const student of students) {
    studentIds.set(student.name, newId());
    studentRows.set(student.name, student);
  }

  const phone = (index: number) => `+39340000${String(1000 + index).slice(-4)}`;
  const passwordHash = hashPassword(password);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO tenants
        (id, name, slug, sector, timezone, currency, plan, reminder_hours, cancellation_window_hours,
         recovery_offer_ttl_minutes, recovery_level_tolerance, auto_recovery, whatsapp_phone_number_id,
         whatsapp_display_phone, whatsapp_verify_token, onboarded_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12,$13,$14,$15,$16,$16)`,
      [
        tenantId,
        'Northside Tennis & Padel',
        'northside',
        'tennis',
        'Europe/Rome',
        'EUR',
        'club',
        24,
        12,
        15,
        0.75,
        'demo-tenant-phone-id',
        '+39 02 5550 1200',
        'session-pilot-verify',
        new Date(Date.now() - 90 * 86_400_000),
        now,
      ],
    );

    for (const user of [
      { id: userIds.marco, name: 'Marco Bianchi', email: 'owner@northside.test', role: 'owner', phone: '+393401110001' },
      { id: userIds.giulia, name: 'Giulia Conti', email: 'coach@northside.test', role: 'coach', phone: '+393401110002' },
      { id: userIds.luca, name: 'Luca Ferri', email: 'luca@northside.test', role: 'coach', phone: '+393401110003' },
      { id: userIds.sara, name: 'Sara De Angelis', email: 'frontdesk@northside.test', role: 'staff', phone: '+393401110004' },
    ]) {
      await tx.query(
        `INSERT INTO users (id, tenant_id, email, full_name, phone_e164, role, password_hash, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
        [user.id, tenantId, user.email, user.name, user.phone, user.role, passwordHash],
      );
    }

    for (const resource of [
      { id: resourceIds.clay1, name: 'Court 1 · Clay', kind: 'court', surface: 'Clay', indoor: false, capacity: 4 },
      { id: resourceIds.clay2, name: 'Court 2 · Clay', kind: 'court', surface: 'Clay', indoor: false, capacity: 4 },
      { id: resourceIds.indoor, name: 'Court 3 · Indoor', kind: 'court', surface: 'Hard', indoor: true, capacity: 4 },
      { id: resourceIds.padel, name: 'Padel 1 · Glass', kind: 'court', surface: 'Glass', indoor: true, capacity: 4 },
      { id: resourceIds.studio, name: 'Studio 1', kind: 'studio', surface: 'Wood', indoor: true, capacity: 8 },
    ]) {
      await tx.query(
        `INSERT INTO resources (id, tenant_id, name, kind, surface, indoor, capacity, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
        [resource.id, tenantId, resource.name, resource.kind, resource.surface, resource.indoor, resource.capacity],
      );
    }

    for (const student of students) {
      const id = studentIds.get(student.name)!;
      const optedIn = student.optIn === false || student.lead ? null : new Date(Date.now() - 30 * 86_400_000);
      await tx.query(
        `INSERT INTO students
          (id, tenant_id, full_name, phone_e164, email, level, level_source, preferred_days,
           preferred_time_start, preferred_time_end, status, credit_balance, attendance_rate,
           opt_in_at, consent_source, last_inbound_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',0,$11,$12,$13,$14,$15,$15)`,
        [
          id,
          tenantId,
          student.name,
          phone(student.phoneIndex),
          `${student.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
          student.level,
          student.lead ? 'unassessed' : student.credits > 12 ? 'onboarding' : 'manual',
          JSON.stringify(student.days),
          student.start ?? null,
          student.end ?? null,
          student.attendance,
          optedIn,
          optedIn ? 'whatsapp_inbound' : null,
          optedIn ? new Date(Date.now() - 20 * 86_400_000) : null,
          new Date(Date.now() - (40 + student.phoneIndex) * 86_400_000),
        ],
      );
      if (student.credits > 0) {
        await applyCreditDelta(tx, {
          tenantId,
          studentId: id,
          delta: student.credits,
          reason: 'package_purchase',
          metadata: { package: student.credits >= 12 ? '10+2 bundle' : '5-lesson pack' },
        });
      }
    }

    for (const name of ['Lorenzo Bruno', 'Simone Caruso', 'Riccardo Greco', 'Martina Barbieri', 'Paolo Santoro']) {
      const student = studentRows.get(name)!;
      await tx.query(
        `INSERT INTO waitlist
          (id, tenant_id, student_id, preferred_days, preferred_time_start, preferred_time_end,
           level_min, level_max, notes, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`,
        [
          newId(),
          tenantId,
          studentIds.get(name),
          JSON.stringify(student.days),
          student.start ?? '17:00',
          student.end ?? '21:00',
          Math.max(1, student.level - 0.5),
          Math.min(5, student.level + 0.5),
          name === 'Lorenzo Bruno' ? 'Flexible on short notice' : 'Prefers weekday evenings',
        ],
      );
    }

    const coachIds = { giulia: userIds.giulia, luca: userIds.luca, marco: userIds.marco };
    const resourceMap: Record<string, string> = {
      clay1: resourceIds.clay1,
      clay2: resourceIds.clay2,
      indoor: resourceIds.indoor,
      padel: resourceIds.padel,
      studio: resourceIds.studio,
    };

    const createLesson = async (lesson: SeedLesson): Promise<{ id: string; participantIds: string[] }> => {
      const id = newId();
      const startsAt = localDay(lesson.day, lesson.hour, lesson.minute ?? 0);
      const endsAt = new Date(startsAt.getTime() + lesson.duration * 60_000);
      await tx.query(
        `INSERT INTO lessons
          (id, tenant_id, coach_id, resource_id, title, kind, starts_at, ends_at, capacity,
           level_min, level_max, price_cents, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14)`,
        [
          id,
          tenantId,
          coachIds[lesson.coach],
          resourceMap[lesson.resource],
          lesson.title,
          lesson.kind ?? (lesson.capacity === 1 ? 'individual' : 'group'),
          startsAt,
          endsAt,
          lesson.capacity,
          lesson.levelMin,
          lesson.levelMax,
          lesson.price,
          lesson.status,
          new Date(),
        ],
      );
      const ids: string[] = [];
      for (const participant of lesson.participants) {
        const studentId = studentIds.get(participant.name);
        if (!studentId) throw new Error(`Unknown seed student ${participant.name}`);
        const participantId = newId();
        const creditApplied = participant.credit !== false && participant.status !== 'cancelled';
        await tx.query(
          `INSERT INTO lesson_participants
            (id, tenant_id, lesson_id, student_id, status, credit_applied, confirmed_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
          [
            participantId,
            tenantId,
            id,
            studentId,
            participant.status,
            creditApplied,
            ['confirmed', 'attended'].includes(participant.status) ? new Date() : null,
            new Date(),
          ],
        );
        if (creditApplied) {
          const balance = await tx.query<{ credit_balance: number }>(
            'SELECT credit_balance FROM students WHERE id=$1',
            [studentId],
          );
          if ((balance.rows[0]?.credit_balance ?? 0) > 0) {
            await applyCreditDelta(tx, {
              tenantId,
              studentId,
              delta: -1,
              reason: 'lesson_booking',
              referenceType: 'lesson',
              referenceId: id,
              metadata: { participantId },
            });
          }
        }
        participantIds.set(`${lesson.title}:${participant.name}`, participantId);
        ids.push(participantId);
      }
      return { id, participantIds: ids };
    };

    const upcoming: SeedLesson[] = [
      {
        title: 'Serve mechanics — Sofia',
        day: 0,
        hour: 9,
        duration: 60,
        coach: 'giulia',
        resource: 'clay1',
        capacity: 1,
        levelMin: 3,
        levelMax: 3.8,
        price: 4500,
        status: 'completed',
        participants: [{ name: 'Sofia Rossi', status: 'attended' }],
      },
      {
        title: 'Adult intermediate clinic',
        day: 0,
        hour: 11,
        duration: 60,
        coach: 'luca',
        resource: 'indoor',
        capacity: 4,
        levelMin: 2.2,
        levelMax: 3.4,
        price: 3000,
        status: 'confirmed',
        participants: [
          { name: 'Luca Ferrari', status: 'confirmed' },
          { name: 'Matteo Romano', status: 'confirmed' },
          { name: 'Elena Gallo', status: 'confirmed' },
        ],
      },
      {
        title: 'Junior academy · orange',
        day: 0,
        hour: 17,
        minute: 30,
        duration: 60,
        coach: 'giulia',
        resource: 'clay2',
        capacity: 4,
        levelMin: 1.5,
        levelMax: 2.5,
        price: 2800,
        status: 'scheduled',
        participants: [
          { name: 'Sara Fontana', status: 'confirmed' },
          { name: 'Davide Marino', status: 'pending' },
          { name: 'Noemi Vitale', status: 'pending' },
        ],
      },
      {
        title: 'Adult advanced · doubles',
        day: 0,
        hour: 19,
        duration: 90,
        coach: 'giulia',
        resource: 'clay1',
        capacity: 4,
        levelMin: 3.5,
        levelMax: 4.5,
        price: 3800,
        status: 'confirmed',
        participants: [
          { name: 'Giulia Esposito', status: 'confirmed' },
          { name: 'Chiara Greco', status: 'confirmed' },
          { name: 'Andrea Moretti', status: 'confirmed' },
          { name: 'Federica Rinaldi', status: 'confirmed' },
        ],
      },
      {
        title: 'Adult intermediate · day',
        day: 1,
        hour: 10,
        duration: 60,
        coach: 'luca',
        resource: 'clay2',
        capacity: 4,
        levelMin: 2.5,
        levelMax: 3.5,
        price: 3200,
        status: 'vacant',
        participants: [
          { name: 'Luca Ferrari', status: 'confirmed' },
          { name: 'Matteo Romano', status: 'pending' },
          { name: 'Elena Gallo', status: 'confirmed' },
        ],
      },
      {
        title: 'Evening doubles · intermediate',
        day: 1,
        hour: 18,
        duration: 90,
        coach: 'giulia',
        resource: 'clay1',
        capacity: 4,
        levelMin: 3,
        levelMax: 4,
        price: 3600,
        status: 'vacant',
        participants: [
          { name: 'Alice Ricci', status: 'confirmed' },
          { name: 'Marco De Luca', status: 'confirmed' },
          { name: 'Martina Barbieri', status: 'confirmed' },
          { name: 'Riccardo Greco', status: 'cancelled', credit: false },
        ],
      },
      {
        title: 'Padel fundamentals',
        day: 1,
        hour: 20,
        duration: 60,
        coach: 'luca',
        resource: 'padel',
        capacity: 1,
        levelMin: 1.8,
        levelMax: 2.8,
        price: 4200,
        status: 'confirmed',
        participants: [{ name: 'Paolo Santoro', status: 'confirmed' }],
      },
      {
        title: 'Cardio tennis',
        day: 2,
        hour: 9,
        minute: 30,
        duration: 60,
        coach: 'luca',
        resource: 'clay1',
        capacity: 4,
        levelMin: 1.5,
        levelMax: 3,
        price: 2600,
        status: 'confirmed',
        participants: [
          { name: 'Sara Fontana', status: 'confirmed' },
          { name: 'Noemi Vitale', status: 'confirmed' },
        ],
      },
      {
        title: 'Adult intermediate · evening',
        day: 2,
        hour: 17,
        duration: 60,
        coach: 'giulia',
        resource: 'indoor',
        capacity: 4,
        levelMin: 2.4,
        levelMax: 3.6,
        price: 3400,
        status: 'confirmed',
        participants: [
          { name: 'Luca Ferrari', status: 'confirmed' },
          { name: 'Matteo Romano', status: 'confirmed' },
          { name: 'Elena Gallo', status: 'confirmed' },
          { name: 'Riccardo Greco', status: 'confirmed' },
        ],
      },
      {
        title: 'Forehand reshape — Sofia',
        day: 2,
        hour: 18,
        minute: 30,
        duration: 60,
        coach: 'giulia',
        resource: 'clay2',
        capacity: 1,
        levelMin: 3,
        levelMax: 3.8,
        price: 4500,
        status: 'confirmed',
        participants: [{ name: 'Sofia Rossi', status: 'confirmed' }],
      },
      {
        title: 'Junior academy · green',
        day: 3,
        hour: 18,
        duration: 60,
        coach: 'luca',
        resource: 'clay2',
        capacity: 4,
        levelMin: 2,
        levelMax: 3,
        price: 2800,
        status: 'scheduled',
        participants: [
          { name: 'Davide Marino', status: 'pending' },
          { name: 'Noemi Vitale', status: 'pending' },
          { name: 'Sara Fontana', status: 'pending' },
          { name: 'Emma Colombo', status: 'pending' },
        ],
      },
      {
        title: 'Adult advanced · tactics',
        day: 4,
        hour: 17,
        minute: 30,
        duration: 60,
        coach: 'giulia',
        resource: 'indoor',
        capacity: 4,
        levelMin: 3.6,
        levelMax: 4.6,
        price: 3900,
        status: 'confirmed',
        participants: [
          { name: 'Giulia Esposito', status: 'confirmed' },
          { name: 'Chiara Greco', status: 'confirmed' },
          { name: 'Andrea Moretti', status: 'confirmed' },
          { name: 'Federica Rinaldi', status: 'confirmed' },
        ],
      },
      {
        title: 'Weekend drill lab',
        day: 5,
        hour: 10,
        duration: 90,
        coach: 'luca',
        resource: 'clay1',
        capacity: 4,
        levelMin: 2.8,
        levelMax: 4,
        price: 3200,
        status: 'scheduled',
        participants: [
          { name: 'Alice Ricci', status: 'pending' },
          { name: 'Marco De Luca', status: 'pending' },
          { name: 'Martina Barbieri', status: 'pending' },
          { name: 'Tommaso Lombardi', status: 'pending' },
        ],
      },
      {
        title: 'Adult intermediate · next week',
        day: 7,
        hour: 18,
        duration: 60,
        coach: 'giulia',
        resource: 'clay1',
        capacity: 4,
        levelMin: 2.4,
        levelMax: 3.6,
        price: 3400,
        status: 'confirmed',
        participants: [
          { name: 'Luca Ferrari', status: 'confirmed' },
          { name: 'Elena Gallo', status: 'confirmed' },
          { name: 'Riccardo Greco', status: 'confirmed' },
          { name: 'Paolo Santoro', status: 'confirmed' },
        ],
      },
      {
        title: 'Junior academy · orange',
        day: 8,
        hour: 17,
        minute: 30,
        duration: 60,
        coach: 'luca',
        resource: 'clay2',
        capacity: 4,
        levelMin: 1.5,
        levelMax: 2.5,
        price: 2800,
        status: 'confirmed',
        participants: [
          { name: 'Sara Fontana', status: 'confirmed' },
          { name: 'Davide Marino', status: 'confirmed' },
          { name: 'Noemi Vitale', status: 'confirmed' },
          { name: 'Emma Colombo', status: 'confirmed' },
        ],
      },
    ];

    for (const lesson of upcoming) {
      const created = await createLesson(lesson);
      if (lesson.title === 'Evening doubles · intermediate') {
        const originalId = participantIds.get(`${lesson.title}:Riccardo Greco`)!;
        const candidateToken = newToken();
        const campaignId = newId();
        const offerId = newId();
        const offerExpires = minuteLater(45 * 60_000);
        campaignIds.push(campaignId);
        await tx.query(
          `INSERT INTO recovery_campaigns
            (id, tenant_id, lesson_id, vacated_participant_id, status, reason, candidate_count, created_at)
           VALUES ($1,$2,$3,$4,'active','late_cancellation',3,$5)`,
          [campaignId, tenantId, created.id, originalId, new Date(Date.now() - 12 * 60_000)],
        );
        await tx.query(
          `INSERT INTO recovery_offers
            (id, tenant_id, campaign_id, lesson_id, student_id, rank, status, token, expires_at, created_at)
           VALUES ($1,$2,$3,$4,$5,1,'sent',$6,$7,$8)`,
          [
            offerId,
            tenantId,
            campaignId,
            created.id,
            studentIds.get('Lorenzo Bruno'),
            candidateToken,
            offerExpires,
            new Date(Date.now() - 12 * 60_000),
          ],
        );
        const local = DateTime.fromJSDate(localDay(lesson.day, lesson.hour, lesson.minute ?? 0), {
          zone: 'Europe/Rome',
        });
        const offerMessageId = newId();
        await tx.query(
          `INSERT INTO messages
            (id, tenant_id, student_id, direction, kind, body, payload, template_name, status, sent_at, created_at)
           VALUES ($1,$2,$3,'outbound','template',$4,$5,'slot_offer','simulated',$6,$6)`,
          [
            offerMessageId,
            tenantId,
            studentIds.get('Lorenzo Bruno'),
            `Hi Lorenzo, a spot just opened for ${lesson.title} on ${local.toFormat('ccc d LLL')} at ${local.toFormat('HH:mm')}. First to accept gets it — the offer expires in 15 minutes.`,
            JSON.stringify({
              buttons: [
                { id: `accept_${candidateToken}`, title: 'Accept' },
                { id: `decline_${candidateToken}`, title: 'Decline' },
              ],
              templateParams: [lesson.title, local.toFormat('ccc d LLL'), local.toFormat('HH:mm'), '15'],
            }),
            new Date(Date.now() - 12 * 60_000),
          ],
        );
        await tx.query(
          `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
           VALUES ($1,$2,'recovery.expire',$3,$4,$5)
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            newId(),
            tenantId,
            offerExpires,
            JSON.stringify({ offerId }),
            `offer.expire:${offerId}`,
          ],
        );
      }

      if (lesson.title === 'Junior academy · orange' && lesson.day === 0) {
        const local = DateTime.fromJSDate(localDay(lesson.day, lesson.hour, lesson.minute ?? 0), {
          zone: 'Europe/Rome',
        });
        for (const name of ['Sara Fontana', 'Davide Marino', 'Noemi Vitale']) {
          const participantId = participantIds.get(`${lesson.title}:${name}`)!;
          const studentId = studentIds.get(name)!;
          const messageId = newId();
          await tx.query(
            `INSERT INTO messages
              (id, tenant_id, student_id, direction, kind, body, payload, template_name, status, sent_at, created_at)
             VALUES ($1,$2,$3,'outbound','template',$4,$5,'lesson_reminder','simulated',$6,$6)`,
            [
              messageId,
              tenantId,
              studentId,
              `Hi ${name.split(' ')[0]}, quick check for your ${lesson.title} on ${local.toFormat('ccc d LLL')} at ${local.toFormat('HH:mm')} with Giulia Conti. Can you make it?`,
              JSON.stringify({
                buttons: [
                  { id: `confirm_${participantId}`, title: 'Confirm' },
                  { id: `cancel_${participantId}`, title: 'Cancel' },
                ],
                templateParams: [name.split(' ')[0], lesson.title, local.toFormat('ccc d LLL'), local.toFormat('HH:mm')],
              }),
              new Date(Date.now() - 2 * 3_600_000),
            ],
          );
          await tx.query(
            'UPDATE lesson_participants SET reminder_sent_at=$1 WHERE id=$2',
            [new Date(Date.now() - 2 * 3_600_000), participantId],
          );
          await tx.query(
            `INSERT INTO notifications (id, tenant_id, type, title, body, link, created_at)
             VALUES ($1,$2,'confirmation',$3,$4,'/calendar',$5)`,
            [
              newId(),
              tenantId,
              name === 'Sara Fontana' ? 'Sara confirmed' : `Reminder sent to ${name.split(' ')[0]}`,
              `${lesson.title} · ${local.toFormat('ccc d LLL')} at ${local.toFormat('HH:mm')}`,
              new Date(Date.now() - 2 * 3_600_000 + (name === 'Sara Fontana' ? 600_000 : 0)),
            ],
          );
        }
        const saraParticipant = participantIds.get(`${lesson.title}:Sara Fontana`)!;
        await tx.query(
          `INSERT INTO messages
            (id, tenant_id, student_id, direction, body, wa_message_id, status, read_at, created_at)
           VALUES ($1,$2,$3,'inbound','Confirm',$4,'received',$5,$5)`,
          [newId(), tenantId, studentIds.get('Sara Fontana'), `wamid.seed.confirm.${newId()}`, new Date(Date.now() - 90 * 60_000)],
        );
        await tx.query(
          `INSERT INTO messages
            (id, tenant_id, student_id, direction, body, status, sent_at, created_at)
           VALUES ($1,$2,$3,'outbound','Confirmed! Junior academy · orange is locked in. See you on court.','simulated',$4,$4)`,
          [newId(), tenantId, studentIds.get('Sara Fontana'), new Date(Date.now() - 89 * 60_000)],
        );
        await tx.query(
          `UPDATE lesson_participants SET confirmed_at=$1 WHERE id=$2`,
          [new Date(Date.now() - 90 * 60_000), saraParticipant],
        );
      }
    }

    // Historical slots recovered over the last week.
    const history = [
      { day: -7, original: 'Tommaso Lombardi', replacement: 'Lorenzo Bruno', title: 'Doubles clinic · recovered', minutes: 11 },
      { day: -6, original: 'Beatrice Serra', replacement: 'Emma Colombo', title: 'Advanced drill · recovered', minutes: 18 },
      { day: -5, original: 'Paolo Santoro', replacement: 'Simone Caruso', title: 'Intermediate clinic · recovered', minutes: 7 },
      { day: -4, original: 'Noemi Vitale', replacement: 'Adele Fontana', title: 'Junior orange · recovered', minutes: 24 },
      { day: -3, original: 'Matteo Romano', replacement: 'Pietro Sala', title: 'Evening doubles · recovered', minutes: 14 },
    ];
    for (const entry of history) {
      const lessonId = newId();
      const startsAt = localDay(entry.day, 18, 0);
      const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
      const originalParticipantId = newId();
      const replacementParticipantId = newId();
      await tx.query(
        `INSERT INTO lessons
          (id, tenant_id, coach_id, resource_id, title, kind, starts_at, ends_at, capacity,
           level_min, level_max, price_cents, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'group',$6,$7,4,2.5,4.2,3600,'recovered',$8,$8)`,
        [lessonId, tenantId, userIds.giulia, resourceIds.clay1, entry.title, startsAt, endsAt, new Date()],
      );
      await tx.query(
        `INSERT INTO lesson_participants
          (id, tenant_id, lesson_id, student_id, status, credit_applied, cancelled_at, cancellation_reason, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'cancelled',true,$5,'cancelled_by_student',$6,$6)`,
        [originalParticipantId, tenantId, lessonId, studentIds.get(entry.original), new Date(startsAt.getTime() - 26 * 3_600_000), new Date()],
      );
      await tx.query(
        `INSERT INTO lesson_participants
          (id, tenant_id, lesson_id, student_id, status, credit_applied, confirmed_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'attended',true,$5,$5,$5)`,
        [replacementParticipantId, tenantId, lessonId, studentIds.get(entry.replacement), new Date(startsAt.getTime() - 25 * 3_600_000)],
      );
      for (const other of ['Chiara Greco', 'Andrea Moretti']) {
        await tx.query(
          `INSERT INTO lesson_participants
            (id, tenant_id, lesson_id, student_id, status, credit_applied, confirmed_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,'attended',true,$5,$5,$5)`,
          [newId(), tenantId, lessonId, studentIds.get(other), new Date(startsAt.getTime() - 30 * 3_600_000)],
        );
      }
      const campaignId = newId();
      const offerId = newId();
      campaignIds.push(campaignId);
      const createdAt = new Date(startsAt.getTime() - 26 * 3_600_000);
      const closedAt = new Date(createdAt.getTime() + entry.minutes * 60_000);
      await tx.query(
        `INSERT INTO recovery_campaigns
          (id, tenant_id, lesson_id, vacated_participant_id, recovered_participant_id, status, reason,
           candidate_count, created_at, closed_at)
         VALUES ($1,$2,$3,$4,$5,'filled','cancellation',4,$6,$7)`,
        [campaignId, tenantId, lessonId, originalParticipantId, replacementParticipantId, createdAt, closedAt],
      );
      await tx.query(
        `INSERT INTO recovery_offers
          (id, tenant_id, campaign_id, lesson_id, student_id, rank, status, token, expires_at, responded_at, created_at)
         VALUES ($1,$2,$3,$4,$5,1,'accepted',$6,$7,$7,$8)`,
        [offerId, tenantId, campaignId, lessonId, studentIds.get(entry.replacement), newToken(12), closedAt, createdAt],
      );
      await tx.query(
        `INSERT INTO credit_ledger
          (id, tenant_id, student_id, delta, balance_after, reason, reference_type, reference_id, created_at)
         SELECT $1,$2,$3,-1,credit_balance,'recovery_booking','recovery_offer',$4,$5
         FROM students WHERE id=$3`,
        [newId(), tenantId, studentIds.get(entry.replacement), offerId, closedAt],
      );
    }

    // One exhausted campaign for a realistic recovery rate.
    {
      const lessonId = newId();
      const startsAt = localDay(-2, 18, 0);
      const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
      await tx.query(
        `INSERT INTO lessons
          (id, tenant_id, coach_id, resource_id, title, kind, starts_at, ends_at, capacity,
           level_min, level_max, price_cents, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'Friday social · open seat','group',$5,$6,4,3.2,4.4,3400,'completed',$7,$7)`,
        [lessonId, tenantId, userIds.luca, resourceIds.clay2, startsAt, endsAt, new Date()],
      );
      const originalId = newId();
      await tx.query(
        `INSERT INTO lesson_participants
          (id, tenant_id, lesson_id, student_id, status, credit_applied, cancelled_at, cancellation_reason, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'cancelled',true,$5,'cancelled_by_student',$6,$6)`,
        [originalId, tenantId, lessonId, studentIds.get('Beatrice Serra'), new Date(startsAt.getTime() - 20 * 3_600_000), new Date()],
      );
      for (const name of ['Giulia Esposito', 'Chiara Greco', 'Federica Rinaldi']) {
        await tx.query(
          `INSERT INTO lesson_participants
            (id, tenant_id, lesson_id, student_id, status, credit_applied, confirmed_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,'attended',true,$5,$5,$5)`,
          [newId(), tenantId, lessonId, studentIds.get(name), new Date(startsAt.getTime() - 30 * 3_600_000)],
        );
      }
      await tx.query(
        `INSERT INTO recovery_campaigns
          (id, tenant_id, lesson_id, vacated_participant_id, status, reason, candidate_count, created_at, closed_at)
         VALUES ($1,$2,$3,$4,'exhausted','cancellation',2,$5,$6)`,
        [newId(), tenantId, lessonId, originalId, new Date(startsAt.getTime() - 20 * 3_600_000), new Date(startsAt.getTime() - 19 * 3_600_000)],
      );
    }

    // Bad-weather closure from last week.
    {
      const closureId = newId();
      const startsAt = localDay(-8, 15, 0);
      const endsAt = localDay(-8, 19, 0);
      const weatherLessons = [
        { hour: 16, title: 'Junior clinic · rain', participants: ['Sara Fontana', 'Davide Marino'] },
        { hour: 18, title: 'Adult clinic · rain', participants: ['Elena Gallo', 'Paolo Santoro'] },
      ];
      await tx.query(
        `INSERT INTO weather_closures
          (id, tenant_id, starts_at, ends_at, reason, lessons_cancelled, students_notified, credits_issued, created_by, created_at)
         VALUES ($1,$2,$3,$4,'Rain — courts unplayable',2,4,4,$5,$6)`,
        [closureId, tenantId, startsAt, endsAt, userIds.marco, new Date(startsAt.getTime() - 3 * 3_600_000)],
      );
      let messageCount = 0;
      for (const lesson of weatherLessons) {
        const lessonId = newId();
        const lessonStart = localDay(-8, lesson.hour, 0);
        const lessonEnd = new Date(lessonStart.getTime() + 60 * 60_000);
        await tx.query(
          `INSERT INTO lessons
            (id, tenant_id, coach_id, resource_id, weather_closure_id, title, kind, starts_at, ends_at,
             capacity, level_min, level_max, price_cents, status, cancellation_reason, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,'group',$7,$8,4,1.5,3.2,2800,'cancelled','Rain — courts unplayable',$9,$9)`,
          [lessonId, tenantId, userIds.luca, resourceIds.clay1, closureId, lesson.title, lessonStart, lessonEnd, new Date()],
        );
        for (const name of lesson.participants) {
          const participantId = newId();
          await tx.query(
            `INSERT INTO lesson_participants
              (id, tenant_id, lesson_id, student_id, status, credit_applied, cancelled_at, cancellation_reason, created_at, updated_at)
             VALUES ($1,$2,$3,$4,'cancelled',true,$5,'weather',$5,$5)`,
            [participantId, tenantId, lessonId, studentIds.get(name), new Date(lessonStart.getTime() - 3 * 3_600_000)],
          );
          await tx.query(
            `INSERT INTO credit_ledger
              (id, tenant_id, student_id, delta, balance_after, reason, reference_type, reference_id, created_by, created_at)
             SELECT $1,$2,$3,1,credit_balance,'weather_credit','weather_closure',$4,$5,$6
             FROM students WHERE id=$3`,
            [newId(), tenantId, studentIds.get(name), closureId, userIds.marco, new Date(lessonStart.getTime() - 3 * 3_600_000)],
          );
          const local = DateTime.fromJSDate(lessonStart, { zone: 'Europe/Rome' });
          await tx.query(
            `INSERT INTO messages
              (id, tenant_id, student_id, direction, body, status, sent_at, created_at)
             VALUES ($1,$2,$3,'outbound',$4,'simulated',$5,$5)`,
            [
              newId(),
              tenantId,
              studentIds.get(name),
              `Hi ${name.split(' ')[0]}, Court 1 is unavailable for rain. Your ${lesson.title} on ${local.toFormat('ccc d LLL')} at ${local.toFormat('HH:mm')} was cancelled and 1 lesson credit is now in your wallet.`,
              new Date(lessonStart.getTime() - 3 * 3_600_000),
            ],
          );
          messageCount += 1;
        }
      }
      if (messageCount !== 4) throw new Error('Weather seed message mismatch');
    }

    // A live onboarding conversation and a few realistic support messages.
    {
      const noahId = studentIds.get('Noah Villa')!;
      await tx.query('UPDATE students SET opt_in_at=$1, consent_source=$2 WHERE id=$3', [
        new Date(Date.now() - 25 * 60_000),
        'whatsapp_inbound',
        noahId,
      ]);
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, body, wa_message_id, status, created_at)
         VALUES ($1,$2,$3,'inbound','Hi, I am new here. Can you place me in a group?',$4,'received',$5)`,
        [newId(), tenantId, noahId, `wamid.seed.lead.${newId()}`, new Date(Date.now() - 25 * 60_000)],
      );
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, kind, body, payload, status, sent_at, created_at)
         VALUES ($1,$2,$3,'outbound','buttons',$4,$5,'simulated',$6,$6)`,
        [
          newId(),
          tenantId,
          noahId,
          "Hi there! You're through to Northside Tennis & Padel on WhatsApp. I can confirm lessons, manage credits and assess your level in under a minute.",
          JSON.stringify({ buttons: [{ id: 'onboard_start', title: 'Start assessment' }] }),
          new Date(Date.now() - 24 * 60_000),
        ],
      );

      const sofiaId = studentIds.get('Sofia Rossi')!;
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, body, wa_message_id, status, read_at, created_at)
         VALUES ($1,$2,$3,'inbound','Confirm',$4,'received',$5,$5)`,
        [newId(), tenantId, sofiaId, `wamid.seed.sofia.${newId()}`, new Date(Date.now() - 18 * 3_600_000)],
      );
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, body, status, sent_at, created_at)
         VALUES ($1,$2,$3,'outbound','Confirmed! See you at 09:00 for serve mechanics.','simulated',$4,$4)`,
        [newId(), tenantId, sofiaId, new Date(Date.now() - 18 * 3_600_000 + 60_000)],
      );
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, body, wa_message_id, status, created_at)
         VALUES ($1,$2,$3,'inbound','How many credits do I have left?',$4,'received',$5)`,
        [newId(), tenantId, sofiaId, `wamid.seed.sofia.wallet.${newId()}`, new Date(Date.now() - 55 * 60_000)],
      );

      const chiaraId = studentIds.get('Chiara Greco')!;
      await tx.query(
        `INSERT INTO messages
          (id, tenant_id, student_id, direction, body, wa_message_id, status, read_at, created_at)
         VALUES ($1,$2,$3,'inbound','Great session tonight 👏',$4,'received',$5,$5)`,
        [newId(), tenantId, chiaraId, `wamid.seed.chiara.${newId()}`, new Date(Date.now() - 14 * 60 * 60_000)],
      );
    }

    // Level calibration history.
    const feedback = [
      { name: 'Sofia Rossi', before: 3.2, signal: 'too_easy', after: 3.4 },
      { name: 'Luca Ferrari', before: 2.9, signal: 'too_advanced', after: 2.8 },
      { name: 'Giulia Esposito', before: 4, signal: 'too_easy', after: 4.1 },
      { name: 'Matteo Romano', before: 2.2, signal: 'appropriate', after: 2.2 },
      { name: 'Elena Gallo', before: 2.7, signal: 'too_advanced', after: 2.6 },
      { name: 'Sara Fontana', before: 1.4, signal: 'too_easy', after: 1.5 },
      { name: 'Chiara Greco', before: 4.3, signal: 'too_easy', after: 4.4 },
    ];
    for (const row of feedback) {
      await tx.query(
        `INSERT INTO level_feedback
          (id, tenant_id, student_id, coach_id, signal, score_before, score_after, source, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'whatsapp',$8)`,
        [
          newId(),
          tenantId,
          studentIds.get(row.name),
          userIds.giulia,
          row.signal,
          row.before,
          row.after,
          new Date(Date.now() - 6 * 86_400_000),
        ],
      );
    }

    await tx.query(
      `INSERT INTO notifications (id, tenant_id, type, title, body, link, created_at)
       VALUES ($1,$2,'recovery','5 slots recovered this week','Recovery engine saved €180 in lesson revenue.','/recovery',$3)`,
      [newId(), tenantId, new Date(Date.now() - 3 * 3_600_000)],
    );
    await tx.query(
      `INSERT INTO notifications (id, tenant_id, type, title, body, link, created_at)
       VALUES ($1,$2,'weather','Weather closure handled','2 sessions cancelled · 4 credits issued automatically.','/calendar',$3)`,
      [newId(), tenantId, new Date(Date.now() - 8 * 86_400_000)],
    );
    await tx.query(
      `INSERT INTO notifications (id, tenant_id, type, title, body, link, created_at)
       VALUES ($1,$2,'recovery','Evening doubles needs a replacement','Offer sent to Lorenzo Bruno · 3 active players waiting.','/recovery',$3)`,
      [newId(), tenantId, new Date(Date.now() - 12 * 60_000)],
    );

    // Scheduler jobs for upcoming lessons and the live offer.
    const upcomingLessons = await tx.query<{
      id: string;
      starts_at: Date;
      ends_at: Date;
      status: string;
    }>('SELECT id, starts_at, ends_at, status FROM lessons WHERE tenant_id=$1 AND starts_at > $2', [
      tenantId,
      new Date(),
    ]);
    for (const lesson of upcomingLessons.rows) {
      if (['cancelled', 'completed'].includes(lesson.status)) continue;
      const reminderAt = new Date(new Date(lesson.starts_at).getTime() - 24 * 3_600_000);
      const runAt = reminderAt > new Date() ? reminderAt : minuteLater(25_000);
      await tx.query(
        `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
         VALUES ($1,$2,'lesson.reminder',$3,$4,$5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [newId(), tenantId, runAt, JSON.stringify({ lessonId: lesson.id }), `reminder:${lesson.id}`],
      );
      const completeAt = new Date(new Date(lesson.ends_at).getTime() + 60 * 60_000);
      await tx.query(
        `INSERT INTO jobs (id, tenant_id, type, run_at, payload, dedupe_key)
         VALUES ($1,$2,'lesson.complete',$3,$4,$5)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [newId(), tenantId, completeAt, JSON.stringify({ lessonId: lesson.id }), `complete:${lesson.id}`],
      );
    }
  });

  return { seeded: true };
}

export const seedStudentNames = students.map((student) => student.name);
