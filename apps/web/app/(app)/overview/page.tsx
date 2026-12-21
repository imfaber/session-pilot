'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import {
  ArrowUpRight,
  CalendarDays,
  CheckCheck,
  Clock3,
  MessageCircle,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import type { Summary } from '@/lib/types';
import { api } from '@/lib/api';
import { dateLong, durationLabel, money, percent, relative, timeRange } from '@/lib/format';
import { localeTag } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { useI18n } from '@/components/locale';
import { RecoveryBars, Ring } from '@/components/charts';
import { LessonRow } from '@/components/lesson-card';
import { LessonDrawer } from '@/components/lesson-drawer';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  ProgressBar,
  Skeleton,
  Spinner,
  statusTone,
} from '@/components/ui';
import { useToast } from '@/components/toast';

export default function OverviewPage() {
  const { me } = useSession();
  const { locale, t } = useI18n();
  const toast = useToast();
  const { data: summary, mutate, isLoading } = useSWR<Summary>('/dashboard/summary', {
    refreshInterval: 25_000,
  });
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const currency = summary?.tenant.currency ?? me.tenant.currency;
  const timezone = summary?.tenant.timezone ?? me.tenant.timezone;

  if (isLoading && !summary) return <OverviewSkeleton />;
  if (!summary) return null;

  const { kpis } = summary;
  const firstName = me.user.name.split(' ')[0];
  const hour = Number(
    new Intl.DateTimeFormat(localeTag(locale), { timeZone: timezone, hour: 'numeric', hour12: false }).format(new Date()),
  );
  const greeting = hour < 12 ? t('Good morning') : hour < 18 ? t('Good afternoon') : t('Good evening');

  const respondOffer = async (offerId: string, action: 'accept' | 'decline') => {
    setBusy(offerId);
    try {
      await api.post(`/recovery/offers/${offerId}/${action}`);
      toast.success(
        action === 'accept' ? t('Offer accepted') : t('Offer declined'),
        t('The pipeline has been updated.'),
      );
      await mutate();
    } catch (error) {
      toast.error(t('Could not update offer'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('{month} · operations brief', { month: summary.monthLabel })}
        title={t('{greeting}, {name}.', { greeting, name: firstName })}
        description={t(
          'Here is what the Pilot handled, what needs a human, and what is happening on court today.',
        )}
      />

      <div className="relative overflow-hidden rounded-[22px] bg-ink-950 px-5 py-4 text-white sm:px-6">
        <div className="dot-grid absolute inset-0 opacity-[0.09]" aria-hidden />
        <div
          className="absolute -right-10 -top-16 size-56 rounded-full bg-lime-400/15 blur-3xl"
          aria-hidden
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-lime-400 text-ink-950">
              <Sparkles size={18} strokeWidth={2.3} />
            </span>
            <div>
              <p className="text-[13.5px] font-extrabold tracking-[-0.01em]">
                {t('The Pilot recovered {slots} slots worth {value} this month.', {
                  slots: kpis.recoveredSlots,
                  value: money(kpis.recoveredValueCents, currency, false, locale),
                })}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-white/50">
                {t(
                  '{minutes} admin minutes saved · {pending} confirmations still pending · {credits} credits in wallets.',
                  {
                    minutes: kpis.adminMinutesSaved,
                    pending: kpis.pendingConfirmations,
                    credits: kpis.creditsOutstanding,
                  },
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 pl-[52px] sm:pl-0">
            <Link
              href="/recovery"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-3.5 text-[12px] font-bold text-white transition hover:bg-white/[0.12]"
            >
              {t('Recovery desk')} <ArrowUpRight size={13} />
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Zap size={16} />}
          tone="lime"
          label={t('Slots recovered')}
          value={String(kpis.recoveredSlots)}
          detail={t('{value} saved', { value: money(kpis.recoveredValueCents, currency, false, locale) })}
          footer={
            <div className="flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
              <TrendingUp size={12} /> {t('{rate} recovery rate', { rate: percent(kpis.recoveryRate) })}
            </div>
          }
        />
        <StatCard
          icon={<CheckCheck size={16} />}
          tone="mint"
          label={t('Confirmations')}
          value={percent(kpis.confirmationRate)}
          detail={t('{count} awaiting reply', { count: kpis.pendingConfirmations })}
          footer={<ProgressBar value={kpis.confirmationRate} tone="lime" />}
        />
        <StatCard
          icon={<Clock3 size={16} />}
          tone="sand"
          label={t('Admin time saved')}
          value={durationLabel(kpis.adminMinutesSaved, locale)}
          detail={t('{count} lessons today', { count: kpis.lessonsToday })}
          footer={<span className="text-[10.5px] font-bold text-ink-600/60">{t('≈ 2 min per confirmation')}</span>}
        />
        <StatCard
          icon={<Wallet size={16} />}
          tone="paper"
          label={t('Credits outstanding')}
          value={String(kpis.creditsOutstanding)}
          detail={t('{count} active students', { count: kpis.activeStudents })}
          footer={
            <span className="text-[10.5px] font-bold text-ink-600/60">
              {t('{count} messages this month', { count: kpis.messageUsage.used })}
            </span>
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
              <div>
                <p className="eyebrow">{t('On court today')}</p>
                <h2 className="mt-1 text-[17px] font-extrabold tracking-[-0.025em]">
                  {t('{date} · {count} sessions', {
                    date: dateLong(summary.generatedAt, timezone, locale),
                    count: summary.today.length,
                  })}
                </h2>
              </div>
              <Link
                href="/calendar"
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-700 transition hover:bg-moss-50"
              >
                <CalendarDays size={13} /> {t('Week view')}
              </Link>
            </div>
            <div className="mt-2 divide-y divide-line/60 px-2 pb-2 sm:px-3">
              {summary.today.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays size={19} />}
                  title={t('Nothing scheduled today')}
                  description={t("Use the calendar to add a lesson or check tomorrow's plan.")}
                />
              ) : (
                summary.today.map((lesson) => (
                  <LessonRow
                    key={lesson.id}
                    lesson={lesson}
                    timezone={timezone}
                    onOpen={(value) => setOpenLessonId(value.id)}
                  />
                ))
              )}
            </div>
            <div className="flex items-center justify-between border-t border-line bg-moss-50/40 px-5 py-2.5">
              <span className="text-[10.5px] font-bold text-ink-600/60">
                {t('Utilisation today {value}', { value: percent(kpis.utilisation) })}
              </span>
              <div className="w-28">
                <ProgressBar value={kpis.utilisation} />
              </div>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
              <div>
                <p className="eyebrow flex items-center gap-1.5 text-amber-700/70">
                  <span className="size-1.5 animate-pulse rounded-full bg-amber-500" /> {t('Live recovery')}
                </p>
                <h2 className="mt-1 text-[17px] font-extrabold tracking-[-0.025em]">{t('Empty seats being filled')}</h2>
              </div>
              <Badge tone={summary.recoveryPipeline.length > 0 ? 'amber' : 'green'}>
                {t('{count} active', { count: summary.recoveryPipeline.length })}
              </Badge>
            </div>

            <div className="mt-3 space-y-2.5 px-4 pb-4 sm:px-5">
              {summary.recoveryPipeline.length === 0 ? (
                <EmptyState
                  icon={<Zap size={19} />}
                  title={t('No open recovery campaigns')}
                  description={t(
                    'Every seat is covered. Cancellations will show up here with a live offer countdown.',
                  )}
                  className="rounded-2xl border border-dashed border-line py-8"
                />
              ) : (
                summary.recoveryPipeline.slice(0, 3).map((campaign) => (
                  <RecoveryMini
                    key={campaign.id}
                    campaign={campaign}
                    timezone={timezone}
                    currency={currency}
                    busy={busy}
                    onAccept={(id) => respondOffer(id, 'accept')}
                    onDecline={(id) => respondOffer(id, 'decline')}
                  />
                ))
              )}
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="eyebrow">{t('Last 8 weeks')}</p>
                <h2 className="mt-1 text-[17px] font-extrabold tracking-[-0.025em]">{t('Recovery wins')}</h2>
              </div>
              <span className="grid size-9 place-items-center rounded-xl bg-lime-400/25 text-ink-800">
                <TrendingUp size={16} />
              </span>
            </div>
            <div className="mt-4">
              <RecoveryBars data={summary.weeklyRecovery} currency={currency} />
            </div>
            <div className="mt-4 border-t border-line pt-4">
              <Ring
                value={kpis.recoveryRate}
                label={t('Slots saved')}
                sublabel={t('Average fill time {minutes} min · {value} revenue protected.', {
                  minutes: kpis.avgMinutesToFill,
                  value: money(kpis.recoveredValueCents, currency, false, locale),
                })}
              />
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
              <div>
                <p className="eyebrow">WhatsApp</p>
                <h2 className="mt-1 text-[17px] font-extrabold tracking-[-0.025em]">{t('Last messages out')}</h2>
              </div>
              <Link
                href="/inbox"
                className="grid size-8 place-items-center rounded-full border border-line text-ink-700 transition hover:bg-moss-50"
                aria-label={t('Open inbox')}
              >
                <MessageCircle size={14} />
              </Link>
            </div>
            <div className="mt-2 divide-y divide-line/60 px-3 pb-2">
              {summary.recentMessages.length === 0 ? (
                <EmptyState icon={<MessageCircle size={18} />} title={t('No messages yet')} />
              ) : (
                summary.recentMessages.slice(0, 5).map((message) => (
                  <div key={message.id} className="flex items-start gap-2.5 px-1 py-2.5">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                      <MessageCircle size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[12px] font-extrabold text-ink-950">
                          {message.studentName ?? t('Student')}
                        </p>
                        <span className="shrink-0 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-600/40">
                          {relative(message.createdAt, locale)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-600/70">{message.body}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="border-t border-line bg-moss-50/40 px-4 py-2.5 text-[10.5px] font-bold text-ink-600/60">
              {t('{used} of {limit} monthly messages used', {
                used: summary.kpis.messageUsage.used,
                limit: summary.kpis.messageUsage.limit,
              })}
            </div>
          </section>
        </div>
      </div>

      <LessonDrawer
        lessonId={openLessonId}
        timezone={timezone}
        currency={currency}
        onClose={() => setOpenLessonId(null)}
        onChanged={() => void mutate()}
      />
    </div>
  );
}

function RecoveryMini({
  campaign,
  timezone,
  currency,
  busy,
  onAccept,
  onDecline,
}: {
  campaign: Summary['recoveryPipeline'][number];
  timezone: string;
  currency: string;
  busy: string | null;
  onAccept: (offerId: string) => void;
  onDecline: (offerId: string) => void;
}) {
  const { locale, t } = useI18n();
  const [seconds, setSeconds] = useState(campaign.secondsRemaining ?? 0);
  useEffect(() => {
    setSeconds(campaign.secondsRemaining ?? 0);
    if (!campaign.secondsRemaining) return;
    const interval = setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(interval);
  }, [campaign.secondsRemaining]);
  const offer = campaign.currentOffer;

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-extrabold text-ink-950">{campaign.lesson.title}</p>
          <p className="mt-0.5 text-[10.5px] font-semibold text-ink-600/65">
            {dateLong(campaign.lesson.startsAt, timezone, locale)} ·{' '}
            {timeRange(campaign.lesson.startsAt, campaign.lesson.endsAt, timezone)} ·{' '}
            {money(campaign.lesson.priceCents, currency, false, locale)}
          </p>
        </div>
        <span className="shrink-0 rounded-lg bg-ink-950 px-2 py-1 text-[11px] font-extrabold tabular-nums text-lime-300">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
      </div>

      {offer ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-[9px] font-extrabold text-ink-800 ring-1 ring-amber-200">
              {offer.studentName
                .split(' ')
                .map((part) => part[0])
                .slice(0, 2)
                .join('')}
            </span>
            <p className="min-w-0 truncate text-[11px] font-semibold text-ink-700">
              <span className="font-extrabold">{offer.studentName}</span> · L{offer.studentLevel?.toFixed(1)} ·{' '}
              {t(offer.creditBalance === 1 ? '{count} credit' : '{count} credits', {
                count: offer.creditBalance ?? 0,
              })}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              loading={busy === offer.id}
              onClick={() => onDecline(offer.id)}
              className="h-7 bg-white px-2 text-[11px]"
            >
              {t('Decline')}
            </Button>
            <Button
              size="sm"
              variant="lime"
              loading={busy === offer.id}
              onClick={() => onAccept(offer.id)}
              className="h-7 px-2 text-[11px]"
            >
              {t('Accept')}
            </Button>
          </div>
        </div>
      ) : (
        <p className={`mt-2 text-[11px] font-semibold text-ink-600/60`}>
          <span className="inline-flex items-center gap-1">
            <Spinner className="size-3" /> {t('Building the next offer')}
          </span>
        </p>
      )}
      <div className="mt-2 flex items-center gap-2 text-[10px] font-bold text-ink-600/50">
        <Users size={11} />{' '}
        {t('{count} candidates ranked · original seat: {name}', {
          count: campaign.candidateCount,
          name: campaign.originalStudent?.name ?? t('unknown'),
        })}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  detail,
  footer,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  footer?: React.ReactNode;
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
      <div className="flex items-start justify-between">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[0.13em] text-ink-600/60">{label}</p>
        <span className={cn('grid size-8 place-items-center rounded-[10px]', tones[tone])}>{icon}</span>
      </div>
      <p className="mt-2 text-[27px] font-extrabold leading-none tracking-[-0.045em] text-ink-950 tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-[11px] font-semibold text-ink-600/65">{detail}</p>
      <div className="mt-3">{footer}</div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-3 w-[420px]" />
      </div>
      <Skeleton className="h-20 w-full rounded-[22px]" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[132px]" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Skeleton className="h-[420px]" />
        <Skeleton className="h-[420px]" />
      </div>
    </div>
  );
}
