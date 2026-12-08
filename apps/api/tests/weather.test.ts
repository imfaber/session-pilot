import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, lessonByTitle, type TestContext } from './helpers';

describe('weather closures', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('previews the blast radius without mutating sessions', async () => {
    const lesson = await lessonByTitle(ctx.db, ctx.tenant.id, 'Evening doubles · intermediate');
    const preview = await ctx.deps.services.weather.preview(ctx.tenant.id, {
      startsAt: lesson.starts_at.toISOString(),
      endsAt: lesson.ends_at.toISOString(),
    });

    expect(preview.lessonCount).toBe(1);
    expect(preview.studentCount).toBe(3);
    expect(preview.creditsToIssue).toBe(3);
    expect(preview.valueAtRiskCents).toBe(3 * lesson.price_cents);

    const after = await ctx.db.query<{ status: string }>('SELECT status FROM lessons WHERE id=$1', [
      lesson.id,
    ]);
    expect(after.rows[0]?.status).toBe(lesson.status);
  });

  it('cancels sessions, refunds credits and notifies every student', async () => {
    const lesson = await lessonByTitle(ctx.db, ctx.tenant.id, 'Evening doubles · intermediate');
    const participants = await ctx.db.query<{
      id: string;
      student_id: string;
      credit_balance: number;
    }>(
      `SELECT lp.id, lp.student_id, s.credit_balance
       FROM lesson_participants lp JOIN students s ON s.id=lp.student_id
       WHERE lp.lesson_id=$1 AND lp.status IN ('pending','confirmed')`,
      [lesson.id],
    );
    expect(participants.rows).toHaveLength(3);

    const result = await ctx.deps.services.weather.create(ctx.tenant, ctx.owner, {
      startsAt: lesson.starts_at.toISOString(),
      endsAt: lesson.ends_at.toISOString(),
      reason: 'Heavy rain — courts unplayable',
    });

    expect(result.lessonsCancelled).toBe(1);
    expect(result.studentsNotified).toBe(3);
    expect(result.creditsIssued).toBe(3);
    expect(result.reason).toContain('Heavy rain');

    const cancelled = await ctx.db.query<{ status: string; cancellation_reason: string | null }>(
      'SELECT status, cancellation_reason FROM lessons WHERE id=$1',
      [lesson.id],
    );
    expect(cancelled.rows[0]?.status).toBe('cancelled');
    expect(cancelled.rows[0]?.cancellation_reason).toContain('Heavy rain');

    for (const participant of participants.rows) {
      const student = await ctx.db.query<{ credit_balance: number }>(
        'SELECT credit_balance FROM students WHERE id=$1',
        [participant.student_id],
      );
      expect(student.rows[0]?.credit_balance).toBe(participant.credit_balance + 1);

      const booking = await ctx.db.query<{ status: string; cancellation_reason: string }>(
        'SELECT status, cancellation_reason FROM lesson_participants WHERE id=$1',
        [participant.id],
      );
      expect(booking.rows[0]?.status).toBe('cancelled');
      expect(booking.rows[0]?.cancellation_reason).toBe('weather');

      const ledger = await ctx.db.query<{ delta: number; reason: string; reference_id: string }>(
        `SELECT delta, reason, reference_id FROM credit_ledger
         WHERE student_id=$1 AND reason='weather_credit' ORDER BY created_at DESC LIMIT 1`,
        [participant.student_id],
      );
      expect(ledger.rows[0]).toMatchObject({ delta: 1, reason: 'weather_credit', reference_id: result.id });

      const message = await ctx.db.query<{ body: string }>(
        `SELECT body FROM messages
         WHERE student_id=$1 AND template_name='weather_credit' ORDER BY created_at DESC LIMIT 1`,
        [participant.student_id],
      );
      expect(message.rows[0]?.body).toContain('cancelled');
    }

    const campaign = await ctx.db.query<{ status: string }>(
      "SELECT status FROM recovery_campaigns WHERE lesson_id=$1 ORDER BY created_at DESC LIMIT 1",
      [lesson.id],
    );
    expect(campaign.rows[0]?.status).toBe('cancelled');

    const closure = await ctx.deps.services.weather.get(ctx.tenant.id, result.id);
    expect(Number(closure.lessons_cancelled)).toBe(1);
    expect(Number(closure.credits_issued)).toBe(3);
  });

  it('rejects empty or inverted windows', async () => {
    const lesson = await lessonByTitle(ctx.db, ctx.tenant.id, 'Evening doubles · intermediate');

    await expect(
      ctx.deps.services.weather.preview(ctx.tenant.id, {
        startsAt: lesson.ends_at.toISOString(),
        endsAt: lesson.starts_at.toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await expect(
      ctx.deps.services.weather.create(ctx.tenant, ctx.owner, {
        startsAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 41 * 86_400_000).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
