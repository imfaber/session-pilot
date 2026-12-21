'use client';

import { useState } from 'react';
import useSWR from 'swr';
import {
  BadgeCheck,
  CalendarClock,
  CreditCard,
  MessageCircle,
  Minus,
  Plus,
  Scale,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';
import type { StudentDetail } from '@/lib/types';
import { api } from '@/lib/api';
import { dateLong, money, percent, relative, timeRange, titleCase } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Modal,
  ProgressBar,
  Segmented,
  Spinner,
  Toggle,
  statusLabel,
  statusTone,
} from './ui';
import { useToast } from './toast';
import { useI18n } from './locale';

type Tab = 'overview' | 'ledger' | 'level';

export function StudentDrawer({
  studentId,
  timezone,
  currency,
  onClose,
  onChanged,
}: {
  studentId: string | null;
  timezone: string;
  currency: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const { locale, t } = useI18n();
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState<string | null>(null);
  const { data: student, mutate, isLoading } = useSWR<StudentDetail>(
    studentId ? `/students/${studentId}` : null,
  );

  const refresh = async () => {
    await mutate();
    onChanged?.();
  };

  const adjust = async (delta: number) => {
    if (!studentId) return;
    setBusy('credits');
    try {
      await api.post(`/students/${studentId}/credits`, {
        delta,
        reason: delta > 0 ? 'manual_credit' : 'manual_debit',
      });
      toast.success(
        delta > 0 ? t('Credit added') : t('Credit removed'),
        t(Math.abs(delta) > 1 ? '{count} lesson credits adjusted.' : '{count} lesson credit adjusted.', {
          count: Math.abs(delta),
        }),
      );
      await refresh();
    } catch (error) {
      toast.error(t('Credit update failed'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const feedback = async (signal: 'too_easy' | 'appropriate' | 'too_advanced') => {
    if (!studentId) return;
    setBusy(`feedback-${signal}`);
    try {
      const result = (await api.post(`/students/${studentId}/feedback`, { signal })) as {
        scoreBefore: number;
        scoreAfter: number;
      };
      toast.success(
        t('Level calibrated'),
        t('Score moved {before} → {after}', {
          before: result.scoreBefore.toFixed(2),
          after: result.scoreAfter.toFixed(2),
        }),
      );
      await refresh();
    } catch (error) {
      toast.error(t('Could not record feedback'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const toggleWaitlist = async (active: boolean) => {
    if (!studentId) return;
    setBusy('waitlist');
    try {
      await api.post(`/students/${studentId}/waitlist`, { active });
      toast.success(active ? t('Added to waitlist') : t('Removed from waitlist'));
      await refresh();
    } catch (error) {
      toast.error(t('Waitlist update failed'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const message = async (mode: 'invite' | 'onboarding') => {
    if (!studentId) return;
    setBusy(mode);
    try {
      await api.post(`/students/${studentId}/${mode}`);
      toast.success(mode === 'invite' ? t('Welcome message sent') : t('Level assessment started'));
      await refresh();
    } catch (error) {
      toast.error(t('Could not message student'), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={Boolean(studentId)}
      onClose={onClose}
      title={student?.fullName ?? t('Student')}
      description={
        student
          ? `${student.phone}${student.email ? ` · ${student.email}` : ''}`
          : undefined
      }
      width="lg"
      footer={
        student ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={busy === 'invite'}
              onClick={() => message('invite')}
            >
              <MessageCircle size={14} /> {t('Send welcome')}
            </Button>
            <Button
              variant="lime"
              size="sm"
              loading={busy === 'onboarding'}
              onClick={() => message('onboarding')}
            >
              <Sparkles size={14} /> {t('Start assessment')}
            </Button>
          </>
        ) : null
      }
    >
      {isLoading || !student ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[12px] font-bold text-ink-600/60">
          <Spinner /> {t('Loading student')}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-moss-50/50 p-4">
            <Avatar name={student.fullName} size="lg" tone="dark" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="dark">{t('Level {level}', { level: student.level.toFixed(2) })}</Badge>
                <Badge tone={student.optInAt ? 'green' : 'amber'}>
                  {student.optInAt ? t('WhatsApp opt-in') : t('No opt-in')}
                </Badge>
                <Badge tone={statusTone(student.status)}>{statusLabel(student.status, locale)}</Badge>
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600/70">
                {student.levelSource === 'onboarding'
                  ? t('Placed through the WhatsApp level calibration.')
                  : student.levelSource === 'calibration'
                    ? t('Calibrated from coach feedback.')
                    : t('Level set by the front desk.')}{' '}
                {student.preferredDays.length > 0
                  ? t('Prefers {days}{time}.', {
                      days: student.preferredDays
                        .map((day) => t(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day - 1]))
                        .join(', '),
                      time: student.preferredTimeStart
                        ? t(' after {time}', { time: student.preferredTimeStart })
                        : '',
                    })
                  : t('No preferred slots on file.')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="rounded-xl border border-line bg-white px-3 py-2 text-center">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">{t('Credits')}</p>
                <p className="text-[18px] font-extrabold leading-tight tracking-[-0.03em]">{student.creditBalance}</p>
              </div>
              <div className="rounded-xl border border-line bg-white px-3 py-2 text-center">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">{t('Show up')}</p>
                <p className="text-[18px] font-extrabold leading-tight tracking-[-0.03em]">
                  {percent(student.attendanceRate * 100)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'overview', label: t('Overview') },
                { value: 'ledger', label: t('Credits') },
                { value: 'level', label: t('Level') },
              ]}
            />
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" loading={busy === 'credits'} onClick={() => adjust(-1)}>
                <Minus size={13} /> 1
              </Button>
              <Button variant="secondary" size="sm" loading={busy === 'credits'} onClick={() => adjust(1)}>
                <Plus size={13} /> 1
              </Button>
              <Button variant="secondary" size="sm" loading={busy === 'credits'} onClick={() => adjust(5)}>
                <Plus size={13} /> 5
              </Button>
            </div>
          </div>

          {tab === 'overview' ? (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <MiniStat
                  icon={<CalendarClock size={14} />}
                  label={t('Upcoming')}
                  value={t('{count} bookings', { count: student.upcoming.length })}
                />
                <MiniStat icon={<BadgeCheck size={14} />} label={t('Attended (12)')} value={`${student.analytics.attendedLast12}`} />
                <MiniStat icon={<Wallet size={14} />} label={t('Outstanding credits')} value={`${student.analytics.creditsOutstanding}`} />
              </div>

              <div className="rounded-2xl border border-line p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-lg bg-ink-950/[0.05] text-ink-700">
                      <Target size={15} />
                    </span>
                    <div>
                      <p className="text-[12px] font-extrabold">{t('Waitlist autopilot')}</p>
                      <p className="text-[10.5px] text-ink-600/60">
                        {t('Get the first offer when a matching seat opens.')}
                      </p>
                    </div>
                  </div>
                  <Toggle
                    checked={Boolean(student.waitlist)}
                    disabled={busy === 'waitlist'}
                    onChange={toggleWaitlist}
                    label={t('Waitlist')}
                  />
                </div>
                {student.waitlist ? (
                  <p className="mt-2 text-[10.5px] font-semibold text-ink-600/60">
                    {t('Window: L{min}–{max}', {
                      min: student.waitlist.levelMin.toFixed(1),
                      max: student.waitlist.levelMax.toFixed(1),
                    })}
                    {student.waitlist.preferredTimeStart
                      ? ` · ${student.waitlist.preferredTimeStart}–${student.waitlist.preferredTimeEnd ?? '—'}`
                      : ''}
                    {student.waitlist.notes ? ` · ${student.waitlist.notes}` : ''}
                  </p>
                ) : null}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                  {t('Upcoming')}
                </p>
                {student.upcoming.length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock size={17} />}
                    title={t('No upcoming bookings')}
                    description={t('Add them to a lesson from the calendar, or enable the waitlist.')}
                    className="rounded-2xl border border-dashed border-line py-7"
                  />
                ) : (
                  <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line">
                    {student.upcoming.map((lesson) => (
                      <div key={lesson.id} className="flex items-center gap-3 bg-white px-3.5 py-2.5">
                        <div className="w-14 shrink-0">
                          <p className="text-[11.5px] font-extrabold tabular-nums">{dateLong(lesson.startsAt, timezone, locale)}</p>
                          <p className="text-[10px] font-semibold text-ink-600/50">
                            {timeRange(lesson.startsAt, lesson.endsAt, timezone)}
                          </p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-extrabold">{lesson.title}</p>
                          <p className="text-[10px] font-semibold text-ink-600/55">
                            {lesson.coach.name} · {lesson.resource?.name ?? t('TBC')}
                          </p>
                        </div>
                        <Badge tone={statusTone(lesson.status)}>{statusLabel(lesson.status, locale)}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {student.offers.length > 0 ? (
                <div>
                  <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                    {t('Recovery offers')}
                  </p>
                  <div className="space-y-1.5">
                    {student.offers.slice(0, 4).map((offer) => (
                      <div
                        key={offer.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[11.5px] font-bold">{offer.lessonTitle}</p>
                          <p className="text-[10px] text-ink-600/55">{relative(offer.createdAt, locale)}</p>
                        </div>
                        <Badge tone={statusTone(offer.status)}>{statusLabel(offer.status, locale)}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'ledger' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-moss-50 px-3.5 py-2.5">
                <span className="text-[11px] font-bold text-ink-700">{t('Current balance')}</span>
                <span className="text-[15px] font-extrabold tabular-nums">
                  {t(student.creditBalance === 1 ? '{count} credit' : '{count} credits', {
                    count: student.creditBalance,
                  })}
                </span>
              </div>
              {student.ledger.length === 0 ? (
                <EmptyState icon={<CreditCard size={17} />} title={t('No credit history')} />
              ) : (
                <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line">
                  {student.ledger.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-3 bg-white px-3.5 py-2.5">
                      <span
                        className={cn(
                          'grid size-8 shrink-0 place-items-center rounded-lg text-[12px] font-extrabold tabular-nums',
                          entry.delta > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600',
                        )}
                      >
                        {entry.delta > 0 ? '+' : ''}
                        {entry.delta}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-extrabold capitalize">{titleCase(entry.reason, locale)}</p>
                        <p className="text-[10px] text-ink-600/55">
                          {t('{time} · balance {balance}', {
                            time: relative(entry.createdAt, locale),
                            balance: entry.balanceAfter,
                          })}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-600/40">
                        {entry.referenceType ? titleCase(entry.referenceType, locale) : t('Ledger')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'level' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-line bg-moss-50/50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Scale size={16} className="text-ink-700" />
                    <p className="text-[12px] font-extrabold">{t('Group level balance')}</p>
                  </div>
                  <Badge tone={student.analytics.balanceSample.label === 'tight' ? 'green' : 'lime'}>
                    {titleCase(student.analytics.balanceSample.label, locale)}
                  </Badge>
                </div>
                <div className="mt-3 flex items-end gap-2">
                  <span className="text-[30px] font-extrabold leading-none tracking-[-0.04em]">
                    {student.level.toFixed(2)}
                  </span>
                  <span className="pb-1 text-[11px] font-bold text-ink-600/50">{t('current score')}</span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-600/70">
                  {t(student.analytics.balanceSample.suggestion)}
                </p>
                <div className="mt-3">
                  <ProgressBar value={(student.level / 5) * 100} />
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                  {t('Coach calibration')}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-auto flex-col gap-1 py-2.5"
                    loading={busy === 'feedback-too_easy'}
                    onClick={() => feedback('too_easy')}
                  >
                    <span className="text-[11px] font-extrabold">{t('Too easy')}</span>
                    <span className="text-[9px] font-semibold text-ink-600/50">{t('nudge up')}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-auto flex-col gap-1 py-2.5"
                    loading={busy === 'feedback-appropriate'}
                    onClick={() => feedback('appropriate')}
                  >
                    <span className="text-[11px] font-extrabold">{t('Just right')}</span>
                    <span className="text-[9px] font-semibold text-ink-600/50">{t('hold')}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-auto flex-col gap-1 py-2.5"
                    loading={busy === 'feedback-too_advanced'}
                    onClick={() => feedback('too_advanced')}
                  >
                    <span className="text-[11px] font-extrabold">{t('Too hard')}</span>
                    <span className="text-[9px] font-semibold text-ink-600/50">{t('nudge down')}</span>
                  </Button>
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                  {t('Feedback history')}
                </p>
                {student.feedback.length === 0 ? (
                  <EmptyState icon={<Scale size={17} />} title={t('No calibration recorded')} />
                ) : (
                  <div className="space-y-1.5">
                    {student.feedback.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2"
                      >
                        <div>
                          <p className="text-[11.5px] font-bold capitalize">{titleCase(entry.signal, locale)}</p>
                          <p className="text-[10px] text-ink-600/55">
                            {relative(entry.createdAt, locale)}
                            {t(' · via {source}', { source: titleCase(entry.source, locale) })}
                          </p>
                        </div>
                        <span className="text-[11px] font-extrabold tabular-nums text-ink-700">
                          {entry.scoreBefore.toFixed(2)} → {entry.scoreAfter.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {student.notes ? (
            <div className="rounded-xl bg-paper px-3.5 py-2.5">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-600/50">{t('Notes')}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-700">{student.notes}</p>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function MiniStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-ink-600/55">
        {icon} {label}
      </p>
      <p className="mt-1 truncate text-[12px] font-extrabold text-ink-950">{value}</p>
    </div>
  );
}
