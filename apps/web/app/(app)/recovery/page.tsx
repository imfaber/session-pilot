'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  RefreshCcw,
  Sparkles,
  TimerReset,
  TrendingUp,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { RecoveryHistoryItem, RecoveryMetrics, RecoveryPipelineItem } from '@/lib/types';
import { api } from '@/lib/api';
import { dateLong, money, percent, relative, timeRange, titleCase } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { useI18n } from '@/components/locale';
import { LessonDrawer } from '@/components/lesson-drawer';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Skeleton,
  Spinner,
  statusLabel,
  statusTone,
} from '@/components/ui';
import { useToast } from '@/components/toast';

export default function RecoveryPage() {
  const { me } = useSession();
  const { locale, t } = useI18n();
  const toast = useToast();
  const timezone = me.tenant.timezone;
  const currency = me.tenant.currency;
  const [busy, setBusy] = useState<string | null>(null);
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [refreshing, setRefreshing] = useState(false);

  const pipeline = useSWR<RecoveryPipelineItem[]>('/recovery/pipeline', { refreshInterval: 10_000 });
  const history = useSWR<RecoveryHistoryItem[]>('/recovery/history?limit=40');
  const metrics = useSWR<RecoveryMetrics>('/recovery/metrics');

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([pipeline.mutate(), history.mutate(), metrics.mutate()]);
    } finally {
      setRefreshing(false);
    }
  };

  const respond = async (offerId: string, action: 'accept' | 'decline') => {
    setBusy(offerId);
    try {
      await api.post(`/recovery/offers/${offerId}/${action}`);
      toast.success(
        action === 'accept' ? t('Candidate accepted') : t('Candidate declined'),
        action === 'decline'
          ? t('The next ranked student is being offered the seat.')
          : t('The seat is filled and the booking is confirmed.'),
      );
      await refresh();
    } catch (error) {
      toast.error(t('Offer update failed'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const retry = async (campaignId: string) => {
    setBusy(campaignId);
    try {
      const result = (await api.post(`/recovery/campaigns/${campaignId}/retry`)) as { id?: string } | null;
      toast.success(
        result ? t('New cascade started') : t('No vacancy left'),
        result ? t('Fresh offers are going out.') : t('This lesson may already be full.'),
      );
      await refresh();
    } catch (error) {
      toast.error(t('Retry failed'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const m = metrics.data;
  const campaigns = pipeline.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('Revenue protection')}
        title={t('Slot recovery desk')}
        description={t(
          'When a seat is cancelled, the Pilot ranks waitlisted students by level fit, availability and reliability, then offers it to one student at a time with a countdown.',
        )}
        actions={
          <Button variant="secondary" size="md" loading={refreshing} onClick={refresh}>
            <RefreshCcw size={15} /> {t('Refresh')}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<CheckCircle2 size={15} />} label={t('Slots recovered')} value={`${m?.filled ?? 0}`} detail={t('this month')} tone="lime" />
        <Metric
          icon={<TrendingUp size={15} />}
          label={t('Recovery rate')}
          value={m ? percent(m.recoveryRate) : '—'}
          detail={t('{count} campaigns', { count: m?.total ?? 0 })}
          tone="mint"
        />
        <Metric
          icon={<Sparkles size={15} />}
          label={t('Revenue protected')}
          value={m ? money(m.valueCents, currency, false, locale) : '—'}
          detail={t('recovered seat value')}
          tone="sand"
        />
        <Metric
          icon={<TimerReset size={15} />}
          label={t('Average fill time')}
          value={m ? `${m.avgMinutesToFill} min` : '—'}
          detail={t('first acceptance')}
          tone="paper"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow flex items-center gap-1.5 text-amber-700/70">
                <span className="size-1.5 animate-pulse rounded-full bg-amber-500" /> {t('Live cascade')}
              </p>
              <h2 className="mt-1 text-[18px] font-extrabold tracking-[-0.03em]">{t('Active campaigns')}</h2>
            </div>
            <Badge tone={campaigns.length > 0 ? 'amber' : 'green'}>
              {t('{count} campaigns open', { count: campaigns.length })}
            </Badge>
          </div>

          {pipeline.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-52" />
              <Skeleton className="h-40" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Zap size={20} />}
                title={t('No seats need recovery')}
                description={t(
                  'When a booking is cancelled inside the cancellation window, the cascade ranks candidates and sends the first WhatsApp offer automatically.',
                )}
              />
            </div>
          ) : (
            campaigns.map((campaign) => {
              const seconds = campaign.currentOffer?.expiresAt
                ? Math.max(0, Math.round((new Date(campaign.currentOffer.expiresAt).getTime() - now) / 1000))
                : 0;
              return (
                <div key={campaign.id} className="card overflow-hidden">
                  <div className="flex flex-col gap-3 border-b border-line bg-moss-50/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="amber">{titleCase(campaign.reason, locale)}</Badge>
                        <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-600/50">
                          {t('opened {time}', { time: relative(campaign.createdAt, locale) })}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[14px] font-extrabold tracking-[-0.015em]">{campaign.lesson.title}</p>
                      <p className="text-[11px] font-semibold text-ink-600/65">
                        {dateLong(campaign.lesson.startsAt, timezone, locale)} ·{' '}
                        {timeRange(campaign.lesson.startsAt, campaign.lesson.endsAt, timezone)} ·{' '}
                        {campaign.lesson.resource ?? t('Court TBC')} ·{' '}
                        {money(campaign.lesson.priceCents, currency, false, locale)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-center">
                        <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">
                          {t('Offer expires')}
                        </p>
                        <p className="text-[14px] font-extrabold tabular-nums text-ink-950">
                          {campaign.currentOffer ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOpenLessonId(campaign.lesson.id)}
                        className="grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-700 transition hover:bg-moss-50"
                        aria-label={t('Open lesson')}
                      >
                        <ArrowUpRight size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2">
                        <span className="grid size-6 place-items-center rounded-full bg-red-50 text-[9px] font-extrabold text-red-600">
                          <XCircle size={12} />
                        </span>
                        <div>
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">
                            {t('Vacated by')}
                          </p>
                          <p className="text-[11.5px] font-extrabold">{campaign.originalStudent?.name ?? t('Unknown')}</p>
                        </div>
                      </div>
                      <ArrowRight size={16} className="text-ink-600/30" />
                      <div className="flex items-center gap-2 rounded-xl border border-lime-500/30 bg-lime-400/[0.12] px-3 py-2">
                        <span className="grid size-6 place-items-center rounded-full bg-lime-400 text-[9px] font-extrabold text-ink-950">
                          <ArrowUpRight size={12} />
                        </span>
                        <div>
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">
                            {t('Current offer')}
                          </p>
                          <p className="text-[11.5px] font-extrabold">
                            {campaign.currentOffer?.studentName ?? t('Ranking candidates')}
                            {campaign.currentOffer ? (
                              <span className="ml-1 font-semibold text-ink-600/60">
                                · L{campaign.currentOffer.studentLevel?.toFixed(1)} ·{' '}
                                {t(
                                  (campaign.currentOffer.creditBalance ?? 0) === 1
                                    ? '{count} credit'
                                    : '{count} credits',
                                  { count: campaign.currentOffer.creditBalance ?? 0 },
                                )}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      <div className="ml-auto flex items-center gap-1.5">
                        {campaign.currentOffer ? (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={busy === campaign.currentOffer.id}
                              onClick={() => respond(campaign.currentOffer!.id, 'decline')}
                            >
                              <XCircle size={13} /> {t('Decline')}
                            </Button>
                            <Button
                              variant="lime"
                              size="sm"
                              loading={busy === campaign.currentOffer.id}
                              onClick={() => respond(campaign.currentOffer!.id, 'accept')}
                            >
                              <CheckCircle2 size={13} /> {t('Accept')}
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={busy === campaign.id}
                            onClick={() => retry(campaign.id)}
                          >
                            <RefreshCcw size={13} /> {t('Retry cascade')}
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3">
                      <p className="mb-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-600/50">
                        {t('Candidate queue · {count} ranked', { count: campaign.candidateCount })}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {campaign.offerHistory.length === 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-600/60">
                            <Spinner className="size-3" /> {t('No offer out yet')}
                          </span>
                        ) : (
                          campaign.offerHistory.map((offer) => (
                            <span
                              key={offer.id}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold',
                                offer.status === 'sent'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : offer.status === 'accepted'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-line bg-white text-ink-600/60',
                              )}
                            >
                              <span className="tabular-nums opacity-50">#{offer.rank}</span>
                              {offer.studentName}
                              <span className="uppercase tracking-[0.06em] opacity-60">
                                {statusLabel(offer.status, locale)}
                              </span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[10px] font-bold text-ink-600/50">
                      <span className="inline-flex items-center gap-1.5">
                        <Users size={11} />{' '}
                        {t('{taken}/{capacity} seats filled', {
                          taken: campaign.lesson.seatsTaken,
                          capacity: campaign.lesson.capacity,
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 size={11} /> {t('Auto-expiry handled by the worker')}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-4 sm:p-5">
            <p className="eyebrow">{t('How the cascade works')}</p>
            <h2 className="mt-1 text-[17px] font-extrabold tracking-[-0.025em]">{t('First to accept wins')}</h2>
            <ol className="mt-3 space-y-3">
              {[
                {
                  title: t('Seat opens'),
                  body: t('A cancellation inside the window creates a campaign and unlocks the seat atomically.'),
                },
                {
                  title: t('Candidates ranked'),
                  body: t('Level fit first, then preferred days, attendance and credit balance.'),
                },
                {
                  title: t('One offer at a time'),
                  body: t('The top student gets a WhatsApp offer with a 15-minute countdown.'),
                },
                {
                  title: t('Cascade on decline'),
                  body: t('Declines and expiries immediately offer the seat to the next candidate.'),
                },
              ].map((step, index) => (
                <li key={step.title} className="flex gap-2.5">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink-950 text-[10px] font-extrabold text-lime-300">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-[11.5px] font-extrabold">{step.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-600/65">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="card bg-ink-950 p-4 text-white sm:p-5">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-lime-300" />
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/50">{t('Pilot tip')}</p>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/75">
              {t(
                'Offers convert best when the level tolerance stays tight. Widen it only for junior sessions where mixing levels is intentional.',
              )}
            </p>
            <Link
              href="/settings"
              className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-extrabold text-lime-300 hover:text-lime-200"
            >
              {t('Tune tolerance')} <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <div>
            <p className="eyebrow">{t('Ledger')}</p>
            <h2 className="mt-0.5 text-[16px] font-extrabold tracking-[-0.02em]">{t('Campaign history')}</h2>
          </div>
          <Badge tone="neutral">{t('{count} closed', { count: history.data?.length ?? 0 })}</Badge>
        </div>
        <div className="hidden grid-cols-[1.5fr_1fr_0.8fr_0.6fr_0.6fr_0.7fr] gap-3 border-b border-line bg-moss-50/40 px-4 py-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-600/50 lg:grid">
          <span>{t('Lesson')}</span>
          <span>{t('Replacement')}</span>
          <span>{t('Reason')}</span>
          <span>{t('Fill time')}</span>
          <span>{t('Value')}</span>
          <span className="text-right">{t('Status')}</span>
        </div>
        {history.isLoading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-10" />
            ))}
          </div>
        ) : (history.data ?? []).length === 0 ? (
          <EmptyState icon={<Zap size={18} />} title={t('No campaigns yet')} />
        ) : (
          <div className="divide-y divide-line/70">
            {(history.data ?? []).map((entry) => (
              <div
                key={entry.id}
                className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2.5 lg:grid-cols-[1.5fr_1fr_0.8fr_0.6fr_0.6fr_0.7fr]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-extrabold">{entry.lessonTitle}</p>
                  <p className="text-[10px] font-semibold text-ink-600/55">
                    {dateLong(entry.startsAt, timezone, locale)}
                  </p>
                </div>
                <div className="hidden min-w-0 items-center gap-1.5 lg:flex">
                  {entry.recoveredStudent ? (
                    <>
                      <Avatar name={entry.recoveredStudent} size="sm" />
                      <span className="truncate text-[11px] font-bold">{entry.recoveredStudent}</span>
                    </>
                  ) : (
                    <span className="text-[11px] font-semibold text-ink-600/45">{t('No replacement')}</span>
                  )}
                </div>
                <span className="hidden text-[10.5px] font-semibold text-ink-600/65 lg:block">
                  {titleCase(entry.reason, locale)}
                </span>
                <span className="hidden text-[11px] font-bold tabular-nums text-ink-700 lg:block">
                  {entry.minutesToFill !== null ? `${entry.minutesToFill} min` : '—'}
                </span>
                <span className="hidden text-[11px] font-bold tabular-nums lg:block">
                  {money(entry.priceCents, currency, false, locale)}
                </span>
                <div className="flex justify-end">
                  <Badge tone={statusTone(entry.status)}>{statusLabel(entry.status, locale)}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <LessonDrawer
        lessonId={openLessonId}
        timezone={timezone}
        currency={currency}
        onClose={() => setOpenLessonId(null)}
        onChanged={refresh}
      />
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  tone: 'lime' | 'mint' | 'sand' | 'paper';
}) {
  const tones = {
    lime: 'bg-lime-400/30 text-ink-800',
    mint: 'bg-emerald-50 text-emerald-700',
    sand: 'bg-sand-100 text-amber-700',
    paper: 'bg-ink-950/[0.05] text-ink-800',
  } as const;
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-ink-600/55">{label}</p>
        <span className={cn('grid size-8 place-items-center rounded-[10px]', tones[tone])}>{icon}</span>
      </div>
      <p className="mt-2 text-[25px] font-extrabold leading-none tracking-[-0.045em] tabular-nums">{value}</p>
      <p className="mt-1 text-[10.5px] font-semibold text-ink-600/60">{detail}</p>
    </div>
  );
}
