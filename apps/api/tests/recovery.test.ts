import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, lessonByTitle, studentById, type TestContext } from './helpers';

describe('recovery cascade', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  async function currentCampaign() {
    const campaigns = await ctx.deps.services.recovery.pipeline(ctx.tenant.id);
    expect(campaigns.length).toBeGreaterThan(0);
    return campaigns[0];
  }

  it('accepting an offer fills the seat, charges one credit and closes the campaign', async () => {
    const campaign = await currentCampaign();
    const offer = campaign.currentOffer;
    expect(offer).not.toBeNull();
    const studentBefore = await studentById(ctx.db, ctx.tenant.id, offer!.studentId);

    const result = await ctx.deps.services.recovery.acceptOffer(
      ctx.tenant,
      offer!.id,
      ctx.owner,
      'dashboard',
    );

    expect(result.expired).toBe(false);
    if (result.expired) return;
    expect(result.studentId).toBe(offer!.studentId);
    expect(result.creditBalance).toBe(studentBefore.credit_balance - 1);
    expect(result.valueCents).toBe(campaign.lesson.priceCents);

    const participant = await ctx.db.query<{ status: string }>(
      'SELECT status FROM lesson_participants WHERE lesson_id=$1 AND student_id=$2',
      [campaign.lesson.id, offer!.studentId],
    );
    expect(participant.rows[0]?.status).toBe('confirmed');

    const lesson = await ctx.db.query<{ status: string }>('SELECT status FROM lessons WHERE id=$1', [
      campaign.lesson.id,
    ]);
    expect(lesson.rows[0]?.status).toBe('recovered');

    const closed = await ctx.db.query<{ status: string; recovered_participant_id: string | null }>(
      'SELECT status, recovered_participant_id FROM recovery_campaigns WHERE id=$1',
      [campaign.id],
    );
    expect(closed.rows[0]?.status).toBe('filled');
    expect(closed.rows[0]?.recovered_participant_id).toBeTruthy();

    await expect(
      ctx.deps.services.recovery.acceptOffer(ctx.tenant, offer!.id, ctx.owner, 'dashboard'),
    ).rejects.toMatchObject({ code: 'CONFLICT', statusCode: 409 });

    const remaining = await ctx.deps.services.recovery.pipeline(ctx.tenant.id);
    expect(remaining.find((item) => item.id === campaign.id)).toBeUndefined();
  });

  it('declining cascades the seat to the next ranked candidate', async () => {
    const campaign = await currentCampaign();
    const firstOffer = campaign.currentOffer!;

    const result = await ctx.deps.services.recovery.declineOffer(
      ctx.tenant,
      firstOffer.id,
      ctx.owner,
      'dashboard',
    );

    expect(result.nextOfferId).toBeTruthy();
    expect(result.nextOfferId).not.toBe(firstOffer.id);

    const first = await ctx.db.query<{ status: string }>('SELECT status FROM recovery_offers WHERE id=$1', [
      firstOffer.id,
    ]);
    expect(first.rows[0]?.status).toBe('declined');

    const next = await ctx.db.query<{ status: string; rank: number; student_id: string }>(
      'SELECT status, rank, student_id FROM recovery_offers WHERE id=$1',
      [result.nextOfferId],
    );
    expect(next.rows[0]?.status).toBe('sent');
    expect(next.rows[0]?.rank).toBe(2);
    expect(next.rows[0]?.student_id).not.toBe(firstOffer.studentId);

    const refreshed = await currentCampaign();
    expect(refreshed.currentOffer?.id).toBe(result.nextOfferId);
    expect(refreshed.offerHistory.map((offer) => offer.status)).toEqual(['declined', 'sent']);
  });

  it('does not re-offer a new campaign to a student who already declined the lesson', async () => {
    const lesson = await lessonByTitle(ctx.db, ctx.tenant.id, 'Adult intermediate · day');
    const started = await ctx.deps.services.recovery.startCampaign({
      tenant: ctx.tenant,
      lessonId: lesson.id,
      reason: 'manual_retry',
    });
    expect(started?.offerId).toBeTruthy();
    const firstOffer = await ctx.db.query<{ student_id: string }>(
      'SELECT student_id FROM recovery_offers WHERE id=$1',
      [started!.offerId],
    );
    const declinedStudentId = firstOffer.rows[0]!.student_id;

    await ctx.deps.services.recovery.declineOffer(ctx.tenant, started!.offerId!, ctx.owner, 'dashboard');
    await ctx.db.query("UPDATE recovery_campaigns SET status='exhausted', closed_at=now() WHERE id=$1", [
      started!.id,
    ]);

    const restarted = await ctx.deps.services.recovery.startCampaign({
      tenant: ctx.tenant,
      lessonId: lesson.id,
      reason: 'manual_retry',
    });
    expect(restarted?.offerId).toBeTruthy();
    expect(restarted!.offerId).not.toBe(started!.offerId);
    const secondOffer = await ctx.db.query<{ student_id: string }>(
      'SELECT student_id FROM recovery_offers WHERE id=$1',
      [restarted!.offerId],
    );
    const secondStudentId = secondOffer.rows[0]!.student_id;
    expect(secondStudentId).not.toBe(declinedStudentId);

    const cascade = await ctx.deps.services.recovery.declineOffer(
      ctx.tenant,
      restarted!.offerId!,
      ctx.owner,
      'dashboard',
    );
    expect(cascade.nextOfferId).toBeTruthy();
    const thirdOffer = await ctx.db.query<{ student_id: string }>(
      'SELECT student_id FROM recovery_offers WHERE id=$1',
      [cascade.nextOfferId],
    );
    expect(thirdOffer.rows[0]?.student_id).not.toBe(declinedStudentId);
    expect(thirdOffer.rows[0]?.student_id).not.toBe(secondStudentId);
  });

  it('expired offers are superseded and the cascade continues', async () => {
    const campaign = await currentCampaign();
    const firstOffer = campaign.currentOffer!;
    ctx.clock.advance(46 * 60_000);

    await expect(
      ctx.deps.services.recovery.acceptOffer(ctx.tenant, firstOffer.id, null, 'whatsapp'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const expired = await ctx.db.query<{ status: string }>(
      'SELECT status FROM recovery_offers WHERE id=$1',
      [firstOffer.id],
    );
    expect(expired.rows[0]?.status).toBe('expired');

    const refreshed = await currentCampaign();
    expect(refreshed.currentOffer).toBeTruthy();
    expect(refreshed.currentOffer?.id).not.toBe(firstOffer.id);
    expect(refreshed.currentOffer?.status).toBe('sent');
  });
});
