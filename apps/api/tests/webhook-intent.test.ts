import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSecondTenant,
  createTestContext,
  studentById,
  type TestContext,
} from './helpers';
import { WebhookService } from '../src/services/webhook';
import type { IntentClassifier, IntentContext } from '../src/services/intent';
import type { IntentResult } from '../src/domain/intent';
import type { Config } from '../src/config';
import type { OfferRow, StudentRow, WhatsappSessionRow } from '../src/db/rows';
import { newId } from '../src/core/crypto';

interface SoleParticipant {
  participant_id: string;
  student_id: string;
  lesson_id: string;
  title: string;
  starts_at: Date;
}

interface AuditRow {
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
}

function makeWebhook(
  ctx: TestContext,
  classify: (context: IntentContext) => Promise<IntentResult | null>,
  overrides: Partial<Config> = {},
) {
  const config: Config = {
    ...ctx.deps.config,
    aiIntentEnabled: true,
    aiIntentShadow: false,
    aiApiKey: 'test-secret-key',
    aiProvider: 'gemini',
    aiModel: 'gemini-2.5-flash-lite',
    aiTimeoutMs: 2000,
    aiMinConfidence: 0.75,
    aiMaxInputChars: 500,
    ...overrides,
  };
  const intent: IntentClassifier = { classify };
  return new WebhookService({
    db: ctx.db,
    clock: ctx.clock,
    messages: ctx.deps.services.messages,
    students: ctx.deps.services.students,
    lessons: ctx.deps.services.lessons,
    recovery: ctx.deps.services.recovery,
    config,
    intent,
  });
}

function stub(result: IntentResult | null) {
  const calls: IntentContext[] = [];
  const classify = async (context: IntentContext) => {
    calls.push(context);
    return result;
  };
  return { classify, calls };
}

async function solePendingParticipant(ctx: TestContext): Promise<SoleParticipant> {
  const result = await ctx.db.query<SoleParticipant>(
    `SELECT lp.id AS participant_id, lp.student_id, lp.lesson_id, l.title, l.starts_at
     FROM lesson_participants lp
     JOIN lessons l ON l.id=lp.lesson_id
     JOIN students s ON s.id=lp.student_id
     WHERE lp.tenant_id=$1 AND lp.status='pending' AND l.starts_at > $2
       AND l.status NOT IN ('cancelled','completed')
       AND s.opt_in_at IS NOT NULL AND s.opt_out_at IS NULL
       AND (
         SELECT count(*) FROM lesson_participants lp2
         JOIN lessons l2 ON l2.id=lp2.lesson_id
         WHERE lp2.tenant_id=lp.tenant_id AND lp2.student_id=lp.student_id
           AND lp2.status IN ('pending','confirmed') AND l2.starts_at > $2
           AND l2.status NOT IN ('cancelled','completed')
       ) = 1
     ORDER BY l.starts_at ASC LIMIT 1`,
    [ctx.tenant.id, ctx.clock.now()],
  );
  const row = result.rows[0];
  if (!row) throw new Error('No sole pending participant found in fixture');
  return row;
}

async function activeOfferForLorenzo(ctx: TestContext): Promise<OfferRow & { title: string }> {
  const result = await ctx.db.query<OfferRow & { title: string }>(
    `SELECT o.*, l.title FROM recovery_offers o
     JOIN lessons l ON l.id=o.lesson_id
     JOIN students s ON s.id=o.student_id
     WHERE o.tenant_id=$1 AND s.full_name='Lorenzo Bruno' AND o.status='sent'
       AND o.expires_at > $2
     ORDER BY o.created_at DESC LIMIT 1`,
    [ctx.tenant.id, ctx.clock.now()],
  );
  const row = result.rows[0];
  if (!row) throw new Error('No active offer for Lorenzo Bruno in fixture');
  return row;
}

async function getSession(ctx: TestContext, studentId: string): Promise<WhatsappSessionRow | null> {
  const result = await ctx.db.query<WhatsappSessionRow>(
    'SELECT * FROM whatsapp_sessions WHERE tenant_id=$1 AND student_id=$2',
    [ctx.tenant.id, studentId],
  );
  return result.rows[0] ?? null;
}

async function auditRows(ctx: TestContext, action?: string): Promise<AuditRow[]> {
  const result = await ctx.db.query<AuditRow>(
    action
      ? 'SELECT action, entity_type, entity_id, metadata FROM audit_log WHERE tenant_id=$1 AND action=$2 ORDER BY created_at ASC'
      : "SELECT action, entity_type, entity_id, metadata FROM audit_log WHERE tenant_id=$1 AND action LIKE 'webhook.intent_%' ORDER BY created_at ASC",
    action ? [ctx.tenant.id, action] : [ctx.tenant.id],
  );
  return result.rows;
}

async function participantStatus(ctx: TestContext, participantId: string) {
  const result = await ctx.db.query<{ status: string; confirmed_at: Date | null }>(
    'SELECT status, confirmed_at FROM lesson_participants WHERE id=$1',
    [participantId],
  );
  return result.rows[0]!;
}

async function outboundBodies(ctx: TestContext, studentId: string): Promise<string[]> {
  const result = await ctx.db.query<{ body: string }>(
    "SELECT body FROM messages WHERE tenant_id=$1 AND student_id=$2 AND direction='outbound' ORDER BY created_at ASC",
    [ctx.tenant.id, studentId],
  );
  return result.rows.map((row) => row.body);
}

describe('WhatsApp natural-language intents', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  async function send(
    webhook: WebhookService,
    student: StudentRow,
    body: string,
    waMessageId: string,
    extra: { buttonId?: string; kind?: string } = {},
  ) {
    return webhook.receive({ tenant: ctx.tenant, student, body, waMessageId, ...extra });
  }

  it('AC3/AC4: confirms after YES with no state change before confirmation', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const stubClassifier = stub({ intent: 'confirm', confidence: 0.95 });
    const webhook = makeWebhook(ctx, stubClassifier.classify);

    const pending = await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.confirm.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'confirm' });
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    expect((await participantStatus(ctx, participant.participant_id)).confirmed_at).toBeNull();

    const session = await getSession(ctx, student.id);
    expect(session?.state).toBe('pending_action');
    expect(session?.data).toMatchObject({ intent: 'confirm', targetId: participant.participant_id });
    expect(typeof (session?.data as { expiresAt?: unknown }).expiresAt).toBe('string');

    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.some((body) => body.startsWith('Reply YES to confirm '))).toBe(true);

    const confirmed = await send(webhook, student, 'YES', 'wamid.intent.confirm.2');
    expect(confirmed).toMatchObject({ action: 'confirmed', participantId: participant.participant_id });
    expect(Object.keys(confirmed).sort()).toEqual(
      ['action', 'lessonId', 'lessonTitle', 'participantId', 'startsAt'].sort(),
    );
    const updated = await participantStatus(ctx, participant.participant_id);
    expect(updated.status).toBe('confirmed');
    expect(updated.confirmed_at).toBeTruthy();
    expect(await getSession(ctx, student.id)).toBeNull();
    // YES is handled from the session; the classifier is not called again.
    expect(stubClassifier.calls).toHaveLength(1);

    const audits = await auditRows(ctx, 'webhook.intent_classified');
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ entity_type: 'student', entity_id: student.id });
    expect(audits[0]!.metadata).toMatchObject({
      intent: 'confirm',
      confidence: 0.95,
      actionable: true,
      shadow: false,
      provider: 'gemini',
      model: 'gemini-2.5-flash-lite',
    });
    expect(typeof audits[0]!.metadata.latencyMs).toBe('number');
  });

  it('AC3/AC4: cancels after YES and opens the recovery campaign', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'cancel', confidence: 0.93 }).classify);

    const pending = await send(webhook, student, "I won't be able to make it, sorry", 'wamid.intent.cancel.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'cancel' });
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.some((body) => body.startsWith('Reply YES to cancel '))).toBe(true);

    const cancelled = await send(webhook, student, 'yes', 'wamid.intent.cancel.2');
    expect(cancelled).toMatchObject({ action: 'cancelled', participantId: participant.participant_id });
    if (cancelled.action !== 'cancelled') return;
    expect(cancelled.campaignId).toBeTruthy();
    expect(Object.keys(cancelled).sort()).toEqual(
      ['action', 'campaignId', 'creditGranted', 'late', 'lessonId', 'participantId'].sort(),
    );
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('cancelled');
    expect(await getSession(ctx, student.id)).toBeNull();
  });

  it('AC3/AC4: accepts a recovery offer only after YES and charges one credit', async () => {
    const offer = await activeOfferForLorenzo(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, offer.student_id);
    const creditBefore = student.credit_balance;
    const webhook = makeWebhook(ctx, stub({ intent: 'accept_offer', confidence: 0.94 }).classify);

    const pending = await send(webhook, student, "I'll take the spot", 'wamid.intent.accept.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'accept_offer' });
    const unchanged = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      offer.id,
    ]);
    expect(unchanged.rows[0]?.status).toBe('sent');
    const afterAsk = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(afterAsk.credit_balance).toBe(creditBefore);
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.some((body) => body.startsWith('Reply YES to accept the spot for '))).toBe(true);

    const accepted = await send(webhook, student, 'YES', 'wamid.intent.accept.2');
    expect(accepted).toMatchObject({ action: 'offer_accepted', offerId: offer.id });
    if (accepted.action !== 'offer_accepted') return;
    expect(accepted.creditBalance).toBe(creditBefore - 1);
    expect(Object.keys(accepted).sort()).toEqual(
      ['action', 'creditBalance', 'lessonId', 'offerId'].sort(),
    );
    const offerRow = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      offer.id,
    ]);
    expect(offerRow.rows[0]?.status).toBe('accepted');
    const after = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(after.credit_balance).toBe(creditBefore - 1);
    expect(await getSession(ctx, student.id)).toBeNull();
  });

  it('AC3/AC4: declines a recovery offer only after YES', async () => {
    const offer = await activeOfferForLorenzo(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, offer.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'decline_offer', confidence: 0.91 }).classify);

    const pending = await send(webhook, student, "No thanks, I'll pass", 'wamid.intent.decline.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'decline_offer' });
    const unchanged = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      offer.id,
    ]);
    expect(unchanged.rows[0]?.status).toBe('sent');

    const declined = await send(webhook, student, 'YES', 'wamid.intent.decline.2');
    expect(declined).toMatchObject({ action: 'offer_declined', offerId: offer.id });
    if (declined.action !== 'offer_declined') return;
    expect(declined.nextOfferId).toBeTruthy();
    expect(Object.keys(declined).sort()).toEqual(['action', 'nextOfferId', 'offerId'].sort());
    const offerRow = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      offer.id,
    ]);
    expect(offerRow.rows[0]?.status).toBe('declined');
    expect(await getSession(ctx, student.id)).toBeNull();
  });

  it('AC3/AC4: starts onboarding only after YES', async () => {
    const student = await ctx.deps.db.query<StudentRow>(
      "SELECT * FROM students WHERE tenant_id=$1 AND full_name='Sofia Rossi'",
      [ctx.tenant.id],
    );
    const sofia = student.rows[0]!;
    const webhook = makeWebhook(ctx, stub({ intent: 'onboarding', confidence: 0.92 }).classify);

    const pending = await send(webhook, sofia, 'I would like to get started', 'wamid.intent.onboard.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'onboarding' });
    const session = await getSession(ctx, sofia.id);
    expect(session?.state).toBe('pending_action');
    expect(session?.data).toMatchObject({ intent: 'onboarding', targetId: null });
    const bodies = await outboundBodies(ctx, sofia.id);
    expect(bodies).toContain('Reply YES to start the 3-question assessment.');

    const started = await send(webhook, sofia, 'YES', 'wamid.intent.onboard.2');
    expect(started).toEqual({ action: 'onboarding_started' });
    const onboarding = await getSession(ctx, sofia.id);
    expect(onboarding?.state).toBe('onboarding_years');
  });

  it('AC4: re-validation rejects a cancelled lesson on YES without state change', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.95 }).classify);

    await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.reval.1');
    await ctx.db.query("UPDATE lessons SET status='cancelled' WHERE id=$1", [participant.lesson_id]);

    const result = await send(webhook, student, 'YES', 'wamid.intent.reval.2');
    expect(result).toEqual({ action: 'not_found' });
    const status = await participantStatus(ctx, participant.participant_id);
    expect(status.status).toBe('pending');
    expect(status.confirmed_at).toBeNull();
    expect(await getSession(ctx, student.id)).toBeNull();
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.some((body) => body.includes('could not find a pending lesson to confirm'))).toBe(true);
  });

  it('AC4: re-validation rejects an expired offer on YES without state change', async () => {
    const offer = await activeOfferForLorenzo(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, offer.student_id);
    const expiring = new Date(ctx.clock.now().getTime() + 5 * 60_000);
    await ctx.db.query('UPDATE recovery_offers SET expires_at=$1 WHERE id=$2', [expiring, offer.id]);
    const webhook = makeWebhook(ctx, stub({ intent: 'accept_offer', confidence: 0.94 }).classify);

    await send(webhook, student, "I'll take the spot", 'wamid.intent.reval.offer.1');
    expect((await getSession(ctx, student.id))?.state).toBe('pending_action');

    ctx.clock.advance(6 * 60_000);
    const result = await send(webhook, student, 'YES', 'wamid.intent.reval.offer.2');
    expect(result).toEqual({ action: 'offer_unavailable' });
    const offerRow = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      offer.id,
    ]);
    expect(offerRow.rows[0]?.status).toBe('sent');
    expect(await getSession(ctx, student.id)).toBeNull();
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.some((body) => body.includes('no longer available'))).toBe(true);
  });

  it('AC4: re-validation rejects another student and cross-tenant targets', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.95 }).classify);

    // Another student's participant in the same tenant.
    const other = await ctx.db.query<{ id: string; student_id: string }>(
      `SELECT lp.id, lp.student_id FROM lesson_participants lp
       JOIN students s ON s.id=lp.student_id
       WHERE lp.tenant_id=$1 AND lp.status='pending' AND lp.student_id<>$2
       LIMIT 1`,
      [ctx.tenant.id, student.id],
    );
    const otherParticipant = other.rows[0]!;

    await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.scope.1');
    await ctx.db.query(
      "UPDATE whatsapp_sessions SET data = jsonb_set(data, '{targetId}', to_jsonb($2::text)) WHERE student_id=$1",
      [student.id, otherParticipant.id],
    );
    const otherResult = await send(webhook, student, 'YES', 'wamid.intent.scope.2');
    expect(otherResult).toEqual({ action: 'not_found' });
    expect((await participantStatus(ctx, otherParticipant.id)).status).toBe('pending');
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');

    // A participant belonging to a second tenant.
    const tenant2 = await createSecondTenant(ctx.db);
    const otherStudentId = newId();
    await ctx.db.query(
      `INSERT INTO students (id, tenant_id, full_name, phone_e164, opt_in_at)
       VALUES ($1,$2,'Other Tenant Student','+34999000111',now())`,
      [otherStudentId, tenant2.id],
    );
    const otherLessonId = newId();
    const startsAt = new Date(ctx.clock.now().getTime() + 86_400_000);
    await ctx.db.query(
      `INSERT INTO lessons (id, tenant_id, coach_id, title, starts_at, ends_at, capacity, status)
       VALUES ($1,$2,$3,'Other tenant lesson',$4,$5,4,'scheduled')`,
      [otherLessonId, tenant2.id, ctx.owner.id, startsAt, new Date(startsAt.getTime() + 3_600_000)],
    );
    const tenant2ParticipantId = newId();
    await ctx.db.query(
      `INSERT INTO lesson_participants (id, tenant_id, lesson_id, student_id, status)
       VALUES ($1,$2,$3,$4,'pending')`,
      [tenant2ParticipantId, tenant2.id, otherLessonId, otherStudentId],
    );

    await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.scope.3');
    await ctx.db.query(
      "UPDATE whatsapp_sessions SET data = jsonb_set(data, '{targetId}', to_jsonb($2::text)) WHERE student_id=$1",
      [student.id, tenant2ParticipantId],
    );
    const tenantResult = await send(webhook, student, 'YES', 'wamid.intent.scope.4');
    expect(tenantResult).toEqual({ action: 'not_found' });
    const tenant2Row = await ctx.db.query<{ status: string }>(
      'SELECT status FROM lesson_participants WHERE id=$1',
      [tenant2ParticipantId],
    );
    expect(tenant2Row.rows[0]?.status).toBe('pending');
    expect(await getSession(ctx, student.id)).toBeNull();
  });

  it('AC5: NO clears the pending action without changing state', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.95 }).classify);

    await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.no.1');
    const result = await send(webhook, student, 'no', 'wamid.intent.no.2');
    expect(result).toEqual({ action: 'confirmation_declined' });
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    expect(await getSession(ctx, student.id)).toBeNull();
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies).toContain('Okay — I did not make any changes.');
  });

  it('AC5: an expired pending action times out without changing state', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.95 }).classify);

    await send(webhook, student, "I'll be there, see you on court", 'wamid.intent.expired.1');
    ctx.clock.advance(11 * 60_000);
    const result = await send(webhook, student, 'YES', 'wamid.intent.expired.2');
    expect(result).toEqual({ action: 'confirmation_expired' });
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    expect(await getSession(ctx, student.id)).toBeNull();
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies).toContain('That request has timed out. Nothing was changed.');
  });

  it('AC5: low confidence, unknown, null and failing classifiers fall back without state change', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);

    const low = await send(
      makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.5 }).classify),
      student,
      'Sounds good, thanks',
      'wamid.intent.fallback.1',
    );
    expect(low).toEqual({ action: 'fallback' });

    const unknown = await send(
      makeWebhook(ctx, stub({ intent: 'unknown', confidence: 0.99 }).classify),
      student,
      'Sounds good, thanks',
      'wamid.intent.fallback.2',
    );
    expect(unknown).toEqual({ action: 'fallback' });

    const nulled = await send(
      makeWebhook(ctx, stub(null).classify),
      student,
      'Sounds good, thanks',
      'wamid.intent.fallback.3',
    );
    expect(nulled).toEqual({ action: 'fallback' });

    const throwing = makeWebhook(ctx, async () => {
      throw new Error('timeout or 429');
    });
    const failed = await send(throwing, student, 'Sounds good, thanks', 'wamid.intent.fallback.4');
    expect(failed).toEqual({ action: 'fallback' });

    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    expect(await getSession(ctx, student.id)).toBeNull();
    const audits = await auditRows(ctx, 'webhook.intent_classified');
    expect(audits).toHaveLength(4);
    expect(audits.find((row) => row.metadata.confidence === 0.5)?.metadata).toMatchObject({
      intent: 'confirm',
      confidence: 0.5,
      actionable: false,
    });
    expect(audits.find((row) => row.metadata.intent === 'unknown')?.metadata).toMatchObject({
      intent: 'unknown',
      confidence: 0.99,
      actionable: false,
    });
    expect(audits.filter((row) => row.metadata.intent === null)).toHaveLength(2);
    const bodies = await outboundBodies(ctx, student.id);
    expect(bodies.filter((body) => body.startsWith('I can help with:')).length).toBe(4);
  });

  it('AC6: read-only intents reply immediately without a pending session', async () => {
    const result = await ctx.db.query<StudentRow>(
      "SELECT * FROM students WHERE tenant_id=$1 AND full_name='Sofia Rossi'",
      [ctx.tenant.id],
    );
    const sofia = result.rows[0]!;

    const wallet = await send(
      makeWebhook(ctx, stub({ intent: 'wallet', confidence: 0.96 }).classify),
      sofia,
      "What's my balance?",
      'wamid.intent.ro.wallet',
    );
    expect(wallet).toEqual({ action: 'wallet' });
    expect(await getSession(ctx, sofia.id)).toBeNull();
    let bodies = await outboundBodies(ctx, sofia.id);
    expect(bodies.some((body) => body.includes(`${sofia.credit_balance} lesson credit`))).toBe(true);

    const upcoming = await send(
      makeWebhook(ctx, stub({ intent: 'upcoming', confidence: 0.96 }).classify),
      sofia,
      "What's coming up?",
      'wamid.intent.ro.upcoming',
    );
    expect(upcoming).toEqual({ action: 'upcoming' });
    expect(await getSession(ctx, sofia.id)).toBeNull();
    bodies = await outboundBodies(ctx, sofia.id);
    expect(bodies.some((body) => body.startsWith('Your next sessions:'))).toBe(true);

    const help = await send(
      makeWebhook(ctx, stub({ intent: 'help', confidence: 0.96 }).classify),
      sofia,
      'What can you do?',
      'wamid.intent.ro.help',
    );
    expect(help).toEqual({ action: 'help' });
    expect(await getSession(ctx, sofia.id)).toBeNull();
    bodies = await outboundBodies(ctx, sofia.id);
    expect(bodies.some((body) => body.startsWith('I can help with:'))).toBe(true);
  });

  it('AC7: STOP still opts out and deletes sessions even when the classifier fails', async () => {
    const student = await studentById(ctx.db, ctx.tenant.id, (await solePendingParticipant(ctx)).student_id);
    await ctx.db.query(
      `INSERT INTO whatsapp_sessions (id, tenant_id, student_id, state, data, updated_at)
       VALUES ($1,$2,$3,'pending_action',$4,now())`,
      [newId(), ctx.tenant.id, student.id, JSON.stringify({ intent: 'confirm', targetId: null })],
    );
    const calls: IntentContext[] = [];
    const webhook = makeWebhook(ctx, async (context) => {
      calls.push(context);
      throw new Error('classifier down');
    });

    const result = await send(webhook, student, 'STOP', 'wamid.intent.stop');
    expect(result).toEqual({ action: 'opted_out' });
    const updated = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(updated.opt_out_at).toBeTruthy();
    expect(await getSession(ctx, student.id)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('AC7: duplicate waMessageId short-circuits before classification', async () => {
    const student = await studentById(ctx.db, ctx.tenant.id, (await solePendingParticipant(ctx)).student_id);
    const stubClassifier = stub({ intent: 'wallet', confidence: 0.96 });
    const webhook = makeWebhook(ctx, stubClassifier.classify);

    const first = await send(webhook, student, "What's my balance?", 'wamid.intent.dup');
    expect(first).toEqual({ action: 'wallet' });
    const duplicate = await send(webhook, student, "What's my balance?", 'wamid.intent.dup');
    expect(duplicate).toMatchObject({ duplicate: true, action: 'ignored' });
    expect(stubClassifier.calls).toHaveLength(1);
    expect(await auditRows(ctx, 'webhook.intent_classified')).toHaveLength(1);
  });

  it('AC7: explicit keywords act immediately and clear any pending action', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    await ctx.deps.services.lessons.sendReminders(ctx.tenant, participant.lesson_id, ctx.owner, true);
    const stubClassifier = stub({ intent: 'cancel', confidence: 0.95 });
    const webhook = makeWebhook(ctx, stubClassifier.classify);

    const pending = await send(webhook, student, "I won't be able to make it, sorry", 'wamid.intent.keyword.1');
    expect(pending).toMatchObject({ action: 'confirmation_requested', intent: 'cancel' });
    expect((await getSession(ctx, student.id))?.state).toBe('pending_action');

    const result = await send(webhook, student, 'CONFIRM', 'wamid.intent.keyword.2');
    expect(result).toMatchObject({ action: 'confirmed', participantId: participant.participant_id });
    expect(await getSession(ctx, student.id)).toBeNull();
    expect(stubClassifier.calls).toHaveLength(1);
  });

  it('AC7: button replies act immediately and clear any pending action', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const webhook = makeWebhook(ctx, stub({ intent: 'cancel', confidence: 0.95 }).classify);

    await send(webhook, student, "I won't be able to make it, sorry", 'wamid.intent.button.1');
    expect((await getSession(ctx, student.id))?.state).toBe('pending_action');

    const result = await send(webhook, student, 'Confirm', 'wamid.intent.button.2', {
      buttonId: `confirm_${participant.participant_id}`,
      kind: 'button',
    });
    expect(result).toMatchObject({ action: 'confirmed', participantId: participant.participant_id });
    expect(await getSession(ctx, student.id)).toBeNull();
  });

  it('AC8: shadow mode audits the classification and returns fallback without acting', async () => {
    const participant = await solePendingParticipant(ctx);
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);
    const messageBody = "I'll be there, see you on court";
    const webhook = makeWebhook(ctx, stub({ intent: 'confirm', confidence: 0.95 }).classify, {
      aiIntentShadow: true,
    });

    const result = await send(webhook, student, messageBody, 'wamid.intent.shadow');
    expect(result).toEqual({ action: 'fallback' });
    expect((await participantStatus(ctx, participant.participant_id)).status).toBe('pending');
    expect(await getSession(ctx, student.id)).toBeNull();

    const audits = await auditRows(ctx, 'webhook.intent_shadow');
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ entity_type: 'student', entity_id: student.id });
    expect(audits[0]!.metadata).toMatchObject({
      intent: 'confirm',
      confidence: 0.95,
      actionable: true,
      shadow: true,
      provider: 'gemini',
      model: 'gemini-2.5-flash-lite',
    });
    expect(typeof audits[0]!.metadata.latencyMs).toBe('number');
    const serialized = JSON.stringify(audits[0]!.metadata);
    expect(serialized).not.toContain(messageBody);
    expect(serialized).not.toContain('test-secret-key');
    const allAudits = await ctx.db.query<{ metadata: unknown }>('SELECT metadata FROM audit_log WHERE tenant_id=$1', [
      ctx.tenant.id,
    ]);
    expect(JSON.stringify(allAudits.rows)).not.toContain('test-secret-key');
    expect(JSON.stringify(allAudits.rows)).not.toContain(messageBody);
    expect(await auditRows(ctx, 'webhook.intent_classified')).toHaveLength(0);
  });

  it('asks the student to pick when multiple targets match and resolves from stored candidates', async () => {
    const lucaResult = await ctx.db.query<StudentRow>(
      "SELECT * FROM students WHERE tenant_id=$1 AND full_name='Luca Ferrari'",
      [ctx.tenant.id],
    );
    const luca = lucaResult.rows[0]!;
    const webhook = makeWebhook(ctx, stub({ intent: 'cancel', confidence: 0.95 }).classify);

    const pending = await send(webhook, luca, "I won't be able to make it, sorry", 'wamid.intent.choice.1');
    expect(pending).toEqual({ action: 'choice_requested', intent: 'cancel' });
    const session = await getSession(ctx, luca.id);
    expect(session?.state).toBe('pending_choice');
    const candidates = (session?.data as { candidates?: Array<{ id: string }> }).candidates ?? [];
    expect(candidates.length).toBeGreaterThan(1);
    const bodies = await outboundBodies(ctx, luca.id);
    expect(bodies.some((body) => body.startsWith('Which session do you mean? Reply with a number:'))).toBe(true);

    const invalid = await send(webhook, luca, '99', 'wamid.intent.choice.2');
    expect(invalid).toEqual({ action: 'choice_invalid' });
    expect((await getSession(ctx, luca.id))?.state).toBe('pending_choice');
    const invalidReply = await outboundBodies(ctx, luca.id);
    expect(
      invalidReply.some((body) => body.includes(`between 1 and ${candidates.length}`)),
    ).toBe(true);

    const chosen = await send(webhook, luca, '1', 'wamid.intent.choice.3');
    expect(chosen).toEqual({ action: 'confirmation_requested', intent: 'cancel' });
    const actionSession = await getSession(ctx, luca.id);
    expect(actionSession?.state).toBe('pending_action');
    expect(actionSession?.data).toMatchObject({ intent: 'cancel', targetId: candidates[0]!.id });

    const cancelled = await send(webhook, luca, 'YES', 'wamid.intent.choice.4');
    expect(cancelled).toMatchObject({ action: 'cancelled', participantId: candidates[0]!.id });
  });

  it('uses lessonRef to pick a single target among several upcoming lessons', async () => {
    const aliceResult = await ctx.db.query<StudentRow>(
      "SELECT * FROM students WHERE tenant_id=$1 AND full_name='Alice Ricci'",
      [ctx.tenant.id],
    );
    const alice = aliceResult.rows[0]!;
    const expected = await ctx.db.query<{ id: string }>(
      `SELECT lp.id FROM lesson_participants lp
       JOIN lessons l ON l.id=lp.lesson_id
       WHERE lp.tenant_id=$1 AND lp.student_id=$2 AND l.title='Weekend drill lab'
       LIMIT 1`,
      [ctx.tenant.id, alice.id],
    );
    const targetId = expected.rows[0]!.id;
    const webhook = makeWebhook(
      ctx,
      stub({ intent: 'confirm', confidence: 0.95, lessonRef: { title: 'Weekend drill lab' } }).classify,
    );

    const result = await send(webhook, alice, "I'll be there, see you on court", 'wamid.intent.ref.1');
    expect(result).toEqual({ action: 'confirmation_requested', intent: 'confirm' });
    const session = await getSession(ctx, alice.id);
    expect(session?.state).toBe('pending_action');
    expect(session?.data).toMatchObject({ intent: 'confirm', targetId });
  });

  it('replies with not-found when there is no relevant target', async () => {
    const sofiaResult = await ctx.db.query<StudentRow>(
      "SELECT * FROM students WHERE tenant_id=$1 AND full_name='Sofia Rossi'",
      [ctx.tenant.id],
    );
    const sofia = sofiaResult.rows[0]!;
    const webhook = makeWebhook(ctx, stub({ intent: 'accept_offer', confidence: 0.95 }).classify);

    const result = await send(webhook, sofia, "I'll take the spot", 'wamid.intent.notfound');
    expect(result).toEqual({ action: 'offer_unavailable' });
    expect(await getSession(ctx, sofia.id)).toBeNull();
    const bodies = await outboundBodies(ctx, sofia.id);
    expect(bodies.some((body) => body.includes('no longer available'))).toBe(true);
  });
});
