'use client';

import { useState } from 'react';
import useSWR from 'swr';
import {
  BellRing,
  CheckCircle2,
  MapPin,
  RefreshCcw,
  Trash2,
  UserPlus,
  UserRound,
  UserX,
  Users,
  Wand2,
} from 'lucide-react';
import type { Lesson, Participant, StudentSummary } from '@/lib/types';
import { api } from '@/lib/api';
import { dateFull, money, timeRange, titleCase } from '@/lib/format';
import { localeTag } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Modal,
  Select,
  Spinner,
  statusLabel,
  statusTone,
} from './ui';
import { useToast } from './toast';
import { useI18n } from './locale';

export function LessonDrawer({
  lessonId,
  timezone,
  currency,
  onClose,
  onChanged,
}: {
  lessonId: string | null;
  timezone: string;
  currency: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const toast = useToast();
  const { locale, t } = useI18n();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const { data: lesson, mutate, isLoading } = useSWR<Lesson>(lessonId ? `/lessons/${lessonId}` : null);
  const { data: students } = useSWR<StudentSummary[]>(lessonId ? '/students' : null);

  const run = async (key: string, path: string, success: string, body?: unknown) => {
    if (!lessonId) return;
    setPendingAction(key);
    try {
      await api.post(path, body);
      toast.success(success);
      await mutate();
      onChanged?.();
    } catch (error) {
      toast.error(t('Action failed'), error instanceof Error ? error.message : undefined);
    } finally {
      setPendingAction(null);
    }
  };

  const cancelParticipant = async (participant: Participant) => {
    if (!lessonId) return;
    setPendingAction(participant.id);
    try {
      const result = (await api.post(
        `/lessons/${lessonId}/participants/${participant.id}/cancel`,
        { reason: 'cancelled_by_manager' },
      )) as { campaignId?: string | null; creditGranted?: boolean };
      toast.success(
        result.campaignId ? t('Seat vacated · recovery started') : t('Booking cancelled'),
        result.creditGranted ? t('Credit returned to the student wallet.') : undefined,
      );
      await mutate();
      onChanged?.();
    } catch (error) {
      toast.error(t('Could not cancel'), error instanceof Error ? error.message : undefined);
    } finally {
      setPendingAction(null);
    }
  };

  const addParticipant = async () => {
    if (!lessonId || !selectedStudentId) return;
    setPendingAction('add');
    try {
      await api.post(`/lessons/${lessonId}/participants`, { studentId: selectedStudentId });
      toast.success(t('Student added'));
      setSelectedStudentId('');
      await mutate();
      onChanged?.();
    } catch (error) {
      toast.error(t('Could not add student'), error instanceof Error ? error.message : undefined);
    } finally {
      setPendingAction(null);
    }
  };

  const deleteLesson = async () => {
    if (!lessonId || !lesson) return;
    const confirmed = window.confirm(
      t(
        'Delete "{title}"? Active bookings will be cancelled and any applied lesson credits returned. This cannot be undone.',
        { title: lesson.title },
      ),
    );
    if (!confirmed) return;
    setPendingAction('delete');
    try {
      const result = await api.delete<{ ok: boolean; refundedCredits: number }>(`/lessons/${lessonId}`);
      toast.success(
        t('Lesson deleted'),
        result.refundedCredits > 0
          ? t(
              result.refundedCredits > 1 ? '{count} lesson credits returned.' : '{count} lesson credit returned.',
              { count: result.refundedCredits },
            )
          : undefined,
      );
      onChanged?.();
      onClose();
    } catch (error) {
      toast.error(t('Could not delete lesson'), error instanceof Error ? error.message : undefined);
    } finally {
      setPendingAction(null);
    }
  };

  const upcoming = lesson ? new Date(lesson.startsAt).getTime() > Date.now() : false;
  const active = lesson?.participants.filter((participant) => !['cancelled'].includes(participant.status)) ?? [];
  const bookedStudentIds = new Set((lesson?.participants ?? []).map((participant) => participant.studentId));
  const candidates = (students ?? []).filter(
    (student) => student.status !== 'archived' && !bookedStudentIds.has(student.id),
  );
  const lessonEditable = Boolean(lesson && !['cancelled', 'completed'].includes(lesson.status));

  return (
    <Modal
      open={Boolean(lessonId)}
      onClose={onClose}
      title={lesson?.title ?? t('Lesson')}
      description={
        lesson
          ? `${dateFull(lesson.startsAt, timezone, locale)} · ${timeRange(lesson.startsAt, lesson.endsAt, timezone)}`
          : undefined
      }
      width="lg"
      footer={
        lesson ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto text-red-600 hover:bg-red-50"
              loading={pendingAction === 'delete'}
              onClick={deleteLesson}
            >
              <Trash2 size={14} /> {t('Delete lesson')}
            </Button>
            {lesson.status === 'cancelled' ? null : (
              <Button
                variant="secondary"
                size="sm"
                loading={pendingAction === 'reminders'}
                onClick={() => run('reminders', `/lessons/${lesson.id}/reminders`, t('Reminders queued'))}
              >
                <BellRing size={14} /> {t('Send reminders')}
              </Button>
            )}
            {upcoming && lesson.openSeats > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                loading={pendingAction === 'recover'}
                onClick={() => run('recover', `/lessons/${lesson.id}/recover`, t('Recovery cascade started'))}
              >
                <Wand2 size={14} /> {t('Recover seat')}
              </Button>
            ) : null}
            {upcoming && lesson.status !== 'cancelled' && lesson.status !== 'completed' ? (
              <Button
                variant="lime"
                size="sm"
                loading={pendingAction === 'complete'}
                onClick={() => {
                  run('complete', `/lessons/${lesson.id}/complete`, t('Lesson marked complete'));
                }}
              >
                <CheckCircle2 size={14} /> {t('Mark complete')}
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {isLoading || !lesson ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[12px] font-bold text-ink-600/60">
          <Spinner /> {t('Loading lesson')}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(lesson.status)}>{statusLabel(lesson.status, locale)}</Badge>
            <Badge tone={lesson.openSeats > 0 ? 'amber' : 'green'}>
              {lesson.openSeats > 0
                ? t(lesson.openSeats > 1 ? '{count} seats open' : '{count} seat open', {
                    count: lesson.openSeats,
                  })
                : t('Full')}
            </Badge>
            <Badge tone="neutral">
              {t('Level {min}–{max}', { min: lesson.levelMin.toFixed(1), max: lesson.levelMax.toFixed(1) })}
            </Badge>
            <Badge tone="neutral">{t('{price} / seat', { price: money(lesson.priceCents, currency, false, locale) })}</Badge>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <InfoTile icon={<UserRound size={14} />} label={t('Coach')} value={lesson.coach.name} />
            <InfoTile
              icon={<MapPin size={14} />}
              label={t('Location')}
              value={lesson.resource?.name ?? t('Unassigned')}
            />
            <InfoTile
              icon={<Users size={14} />}
              label={t('Group level')}
              value={
                lesson.balance
                  ? `${titleCase(lesson.balance.label, locale)} (${lesson.balance.stdDev.toFixed(2)} σ)`
                  : lesson.averageLevel
                    ? t('avg {level}', { level: lesson.averageLevel.toFixed(2) })
                    : '—'
              }
            />
          </div>

          {lesson.balance ? (
            <div className="rounded-2xl border border-line bg-moss-50/60 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                  {t('Level balance')}
                </p>
                <Badge
                  tone={
                    lesson.balance.label === 'tight'
                      ? 'green'
                      : lesson.balance.label === 'workable'
                        ? 'lime'
                        : 'amber'
                  }
                >
                  {titleCase(lesson.balance.label, locale)}
                </Badge>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-700">{t(lesson.balance.suggestion)}</p>
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                {t('Participants · {active}/{capacity}', { active: active.length, capacity: lesson.capacity })}
              </p>
              {lesson.status === 'cancelled' && lesson.cancellationReason ? (
                <span className="text-[11px] font-semibold text-red-600">{lesson.cancellationReason}</span>
              ) : null}
            </div>
            {lessonEditable ? (
              lesson.openSeats > 0 ? (
                <div className="mb-2.5 flex items-center gap-2">
                  <Select
                    value={selectedStudentId}
                    onChange={(event) => setSelectedStudentId(event.target.value)}
                    disabled={candidates.length === 0 || pendingAction === 'add'}
                    aria-label={t('Select a student to add')}
                  >
                    <option value="">
                      {candidates.length === 0 ? t('No available students') : t('Select a student…')}
                    </option>
                    {candidates.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.fullName} · {t('Level {level}', { level: student.level.toFixed(1) })}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!selectedStudentId || candidates.length === 0}
                    loading={pendingAction === 'add'}
                    onClick={addParticipant}
                  >
                    <UserPlus size={14} /> {t('Add student')}
                  </Button>
                </div>
              ) : (
                <p className="mb-2.5 rounded-xl bg-paper px-3 py-2 text-[11px] font-semibold text-ink-600/65">
                  {t('This lesson is full. Cancel a booking to free a seat.')}
                </p>
              )
            ) : null}
            {lesson.participants.length === 0 ? (
              <EmptyState
                icon={<Users size={18} />}
                title={t('No participants yet')}
                description={t('Recovery offers and reminders will start once someone is booked.')}
                className="rounded-2xl border border-dashed border-line py-8"
              />
            ) : (
              <div className="divide-y divide-line/70 overflow-hidden rounded-2xl border border-line">
                {lesson.participants.map((participant) => (
                  <div key={participant.id} className="flex items-center gap-3 bg-white px-3.5 py-2.5">
                    <Avatar name={participant.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-extrabold text-ink-950">{participant.name}</p>
                      <p className="text-[10.5px] font-semibold text-ink-600/55">
                        {t('Level {level}', { level: participant.level?.toFixed(1) ?? '—' })}
                        {participant.creditApplied ? ` · ${t('credit used')}` : ''}
                        {participant.reminderSentAt
                          ? t(' · reminded {date}', {
                              date: new Date(participant.reminderSentAt).toLocaleDateString(localeTag(locale), {
                                day: 'numeric',
                                month: 'short',
                              }),
                            })
                          : ''}
                      </p>
                    </div>
                    <Badge tone={statusTone(participant.status)}>{statusLabel(participant.status, locale)}</Badge>
                    {upcoming && ['pending', 'confirmed'].includes(participant.status) ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={pendingAction === participant.id}
                        onClick={() => cancelParticipant(participant)}
                        className="text-red-600 hover:bg-red-50"
                        title={t('Cancel booking')}
                      >
                        <UserX size={14} />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-paper px-3 py-2.5 text-[11px] leading-relaxed text-ink-600/70">
            <RefreshCcw size={13} className="mt-0.5 shrink-0 text-ink-600/50" />
            {t(
              'Cancelling a booking inside the window starts the recovery cascade immediately: the best-fit waitlisted student gets a WhatsApp offer with a countdown.',
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function InfoTile({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className={cn('rounded-xl border border-line bg-white px-3 py-2.5')}>
      <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-ink-600/55">
        {icon} {label}
      </p>
      <p className="mt-1 truncate text-[12px] font-extrabold text-ink-950">{value}</p>
    </div>
  );
}
