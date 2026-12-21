import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  pendingParticipant,
  studentByName,
  studentById,
  type TestContext,
} from './helpers';
import type { MessageRow } from '../src/db/rows';

describe('WhatsApp webhook flows', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  async function reminderButton(studentId: string, title: 'Confirm' | 'Cancel') {
    const message = await ctx.db.query<MessageRow>(
      `SELECT * FROM messages
       WHERE tenant_id=$1 AND student_id=$2 AND template_name='lesson_reminder'
       ORDER BY created_at DESC LIMIT 1`,
      [ctx.tenant.id, studentId],
    );
    const buttons = (message.rows[0]?.payload as { buttons?: Array<{ id: string; title: string }> })?.buttons ?? [];
    const button = buttons.find((item) => item.title === title);
    if (!button) throw new Error(`Reminder button not found: ${title}`);
    return button.id;
  }

  it('sends T-24h style reminders and confirms a booking from a button reply', async () => {
    const participant = await pendingParticipant(ctx.db, ctx.tenant.id);

    const reminders = await ctx.deps.services.lessons.sendReminders(
      ctx.tenant,
      participant.lesson_id,
      ctx.owner,
      true,
    );
    expect(reminders.sent).toBeGreaterThan(0);

    const buttonId = await reminderButton(participant.student_id, 'Confirm');
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);

    const result = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'Confirm',
      buttonId,
      kind: 'button',
      waMessageId: `wamid.confirm.${participant.participant_id}`,
    });

    expect(result).toMatchObject({ action: 'confirmed', participantId: participant.participant_id });

    const updated = await ctx.db.query<{ status: string; confirmed_at: Date | null; reminder_sent_at: Date | null }>(
      'SELECT status, confirmed_at, reminder_sent_at FROM lesson_participants WHERE id=$1',
      [participant.participant_id],
    );
    expect(updated.rows[0]?.status).toBe('confirmed');
    expect(updated.rows[0]?.confirmed_at).toBeTruthy();
    expect(updated.rows[0]?.reminder_sent_at).toBeTruthy();

    const ack = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages
       WHERE student_id=$1 AND direction='outbound' AND body LIKE 'Confirmed!%'
       ORDER BY created_at DESC LIMIT 1`,
      [participant.student_id],
    );
    expect(ack.rows[0]?.body).toContain('Confirmed!');

    const duplicate = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'Confirm',
      buttonId,
      kind: 'button',
      waMessageId: `wamid.confirm.${participant.participant_id}`,
    });
    expect(duplicate).toMatchObject({ duplicate: true, action: 'ignored' });

    const inboundCount = await ctx.db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM messages
       WHERE student_id=$1 AND direction='inbound' AND wa_message_id=$2`,
      [participant.student_id, `wamid.confirm.${participant.participant_id}`],
    );
    expect(inboundCount.rows[0]?.count).toBe(1);
  });

  it('cancels from WhatsApp and opens a recovery campaign', async () => {
    const confirmedParticipant = await pendingParticipant(ctx.db, ctx.tenant.id);
    await ctx.deps.services.lessons.sendReminders(ctx.tenant, confirmedParticipant.lesson_id, ctx.owner, true);

    const participant = await pendingParticipant(ctx.db, ctx.tenant.id, [confirmedParticipant.student_id]);
    await ctx.deps.services.lessons.sendReminders(ctx.tenant, participant.lesson_id, ctx.owner, true);
    const buttonId = await reminderButton(participant.student_id, 'Cancel');
    const student = await studentById(ctx.db, ctx.tenant.id, participant.student_id);

    const result = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'Cancel',
      buttonId,
      kind: 'button',
      waMessageId: `wamid.cancel.${participant.participant_id}`,
    });

    expect(result).toMatchObject({ action: 'cancelled', participantId: participant.participant_id });
    if (result.action !== 'cancelled') return;
    expect(result.campaignId).toBeTruthy();

    const booking = await ctx.db.query<{ status: string; cancellation_reason: string }>(
      'SELECT status, cancellation_reason FROM lesson_participants WHERE id=$1',
      [participant.participant_id],
    );
    expect(booking.rows[0]?.status).toBe('cancelled');
    expect(booking.rows[0]?.cancellation_reason).toBe('cancelled_by_student');

    const campaign = await ctx.db.query<{ status: string }>(
      'SELECT status FROM recovery_campaigns WHERE id=$1',
      [result.campaignId],
    );
    expect(campaign.rows[0]?.status).toBe('active');
  });

  it('runs the three-question level calibration and stores the resulting level', async () => {
    let student = await studentByName(ctx.db, ctx.tenant.id, 'Noah Villa');
    // Simulate a brand-new lead: the seed conversation already opted Noah in.
    await ctx.db.query('UPDATE students SET opt_in_at=NULL, consent_source=NULL WHERE id=$1', [student.id]);
    student = await studentByName(ctx.db, ctx.tenant.id, 'Noah Villa');
    expect(student.opt_in_at).toBeNull();

    const welcome = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'Hi, I am new here',
      waMessageId: 'wamid.onboarding.1',
    });
    expect(welcome.action).toBe('welcome');

    student = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(student.opt_in_at).toBeTruthy();

    const started = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'ASSESSMENT',
      waMessageId: 'wamid.onboarding.2',
    });
    expect(started.action).toBe('onboarding_started');

    const step1 = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: '8',
      waMessageId: 'wamid.onboarding.3',
    });
    expect(step1.action).toBe('onboarding_progress');

    const step2 = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: '3',
      waMessageId: 'wamid.onboarding.4',
    });
    expect(step2.action).toBe('onboarding_progress');

    const completed = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: '4',
      waMessageId: 'wamid.onboarding.5',
    });
    expect(completed.action).toBe('onboarding_completed');
    if (completed.action !== 'onboarding_completed') return;
    expect(completed.level).toBeGreaterThanOrEqual(1);
    expect(completed.level).toBeLessThanOrEqual(5);

    const updated = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(updated.level_source).toBe('onboarding');
    expect(Number(updated.level)).toBeCloseTo(completed.level, 2);
    expect(updated.years_practice).toBe(8);
    expect(updated.weekly_frequency).toBe(3);

    const session = await ctx.db.query('SELECT * FROM whatsapp_sessions WHERE student_id=$1', [student.id]);
    expect(session.rows).toHaveLength(0);
  });

  it('understands the dashboard natural-language quick replies', async () => {
    const student = await studentByName(ctx.db, ctx.tenant.id, 'Sofia Rossi');

    const wallet = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'How many credits do I have left?',
      waMessageId: 'wamid.quick.wallet',
    });
    expect(wallet.action).toBe('wallet');
    const walletReply = await ctx.db.query<{ body: string }>(
      `SELECT body FROM messages WHERE student_id=$1 AND direction='outbound'
       AND body LIKE 'You have %' ORDER BY created_at DESC LIMIT 1`,
      [student.id],
    );
    expect(walletReply.rows[0]?.body).toContain(`${student.credit_balance} lesson credit`);

    const cancel = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'I need to cancel my next lesson',
      waMessageId: 'wamid.quick.cancel',
    });
    expect(cancel.action).toBe('cancel_hint');

    const upcoming = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'What time is my lesson tomorrow?',
      waMessageId: 'wamid.quick.upcoming',
    });
    expect(upcoming.action).toBe('upcoming');

    const onboard = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'Hi, I am new here. Can you place me in a group?',
      waMessageId: 'wamid.quick.onboard',
    });
    expect(onboard.action).toBe('onboarding_started');
  });

  it('honours STOP and START opt-in preferences', async () => {
    let student = await studentByName(ctx.db, ctx.tenant.id, 'Sofia Rossi');

    const stop = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'STOP',
      waMessageId: 'wamid.stop.1',
    });
    expect(stop.action).toBe('opted_out');
    student = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(student.opt_out_at).toBeTruthy();

    const start = await ctx.deps.services.webhook.receive({
      tenant: ctx.tenant,
      student,
      body: 'START',
      waMessageId: 'wamid.start.1',
    });
    expect(start.action).toBe('opted_in');
    student = await studentById(ctx.db, ctx.tenant.id, student.id);
    expect(student.opt_in_at).toBeTruthy();
    expect(student.opt_out_at).toBeNull();
  });
});
