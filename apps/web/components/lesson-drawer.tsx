'use client';

import { useState } from 'react';
import useSWR from 'swr';
import {
  BellRing,
  CheckCircle2,
  MapPin,
  RefreshCcw,
  UserRound,
  UserX,
  Users,
  Wand2,
} from 'lucide-react';
import type { Lesson, Participant } from '@/lib/types';
import { api } from '@/lib/api';
import { dateFull, money, timeRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Modal,
  Spinner,
  statusLabel,
  statusTone,
} from './ui';
import { useToast } from './toast';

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
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const { data: lesson, mutate, isLoading } = useSWR<Lesson>(lessonId ? `/lessons/${lessonId}` : null);

  const run = async (key: string, path: string, success: string, body?: unknown) => {
    if (!lessonId) return;
    setPendingAction(key);
    try {
      await api.post(path, body);
      toast.success(success);
      await mutate();
      onChanged?.();
    } catch (error) {
      toast.error('Action failed', error instanceof Error ? error.message : undefined);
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
        result.campaignId ? 'Seat vacated · recovery started' : 'Booking cancelled',
        result.creditGranted ? 'Credit returned to the student wallet.' : undefined,
      );
      await mutate();
      onChanged?.();
    } catch (error) {
      toast.error('Could not cancel', error instanceof Error ? error.message : undefined);
    } finally {
      setPendingAction(null);
    }
  };

  const upcoming = lesson ? new Date(lesson.startsAt).getTime() > Date.now() : false;
  const active = lesson?.participants.filter((participant) => !['cancelled'].includes(participant.status)) ?? [];

  return (
    <Modal
      open={Boolean(lessonId)}
      onClose={onClose}
      title={lesson?.title ?? 'Lesson'}
      description={
        lesson ? `${dateFull(lesson.startsAt, timezone)} · ${timeRange(lesson.startsAt, lesson.endsAt, timezone)}` : undefined
      }
      width="lg"
      footer={
        lesson ? (
          <>
            {lesson.status === 'cancelled' ? null : (
              <Button
                variant="secondary"
                size="sm"
                loading={pendingAction === 'reminders'}
                onClick={() => run('reminders', `/lessons/${lesson.id}/reminders`, 'Reminders queued')}
              >
                <BellRing size={14} /> Send reminders
              </Button>
            )}
            {upcoming && lesson.openSeats > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                loading={pendingAction === 'recover'}
                onClick={() => run('recover', `/lessons/${lesson.id}/recover`, 'Recovery cascade started')}
              >
                <Wand2 size={14} /> Recover seat
              </Button>
            ) : null}
            {upcoming && lesson.status !== 'cancelled' && lesson.status !== 'completed' ? (
              <Button
                variant="lime"
                size="sm"
                loading={pendingAction === 'complete'}
                onClick={() => {
                  run('complete', `/lessons/${lesson.id}/complete`, 'Lesson marked complete');
                }}
              >
                <CheckCircle2 size={14} /> Mark complete
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {isLoading || !lesson ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[12px] font-bold text-ink-600/60">
          <Spinner /> Loading lesson
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(lesson.status)}>{statusLabel(lesson.status)}</Badge>
            <Badge tone={lesson.openSeats > 0 ? 'amber' : 'green'}>
              {lesson.openSeats > 0 ? `${lesson.openSeats} seat${lesson.openSeats > 1 ? 's' : ''} open` : 'Full'}
            </Badge>
            <Badge tone="neutral">Level {lesson.levelMin.toFixed(1)}–{lesson.levelMax.toFixed(1)}</Badge>
            <Badge tone="neutral">{money(lesson.priceCents, currency)} / seat</Badge>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <InfoTile icon={<UserRound size={14} />} label="Coach" value={lesson.coach.name} />
            <InfoTile
              icon={<MapPin size={14} />}
              label="Location"
              value={lesson.resource?.name ?? 'Unassigned'}
            />
            <InfoTile
              icon={<Users size={14} />}
              label="Group level"
              value={
                lesson.balance
                  ? `${lesson.balance.label} (${lesson.balance.stdDev.toFixed(2)} σ)`
                  : lesson.averageLevel
                    ? `avg ${lesson.averageLevel.toFixed(2)}`
                    : '—'
              }
            />
          </div>

          {lesson.balance ? (
            <div className="rounded-2xl border border-line bg-moss-50/60 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                  Level balance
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
                  {lesson.balance.label}
                </Badge>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-700">{lesson.balance.suggestion}</p>
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">
                Participants · {active.length}/{lesson.capacity}
              </p>
              {lesson.status === 'cancelled' && lesson.cancellationReason ? (
                <span className="text-[11px] font-semibold text-red-600">{lesson.cancellationReason}</span>
              ) : null}
            </div>
            {lesson.participants.length === 0 ? (
              <EmptyState
                icon={<Users size={18} />}
                title="No participants yet"
                description="Recovery offers and reminders will start once someone is booked."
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
                        Level {participant.level?.toFixed(1) ?? '—'}
                        {participant.creditApplied ? ' · credit used' : ''}
                        {participant.reminderSentAt
                          ? ` · reminded ${new Date(participant.reminderSentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                          : ''}
                      </p>
                    </div>
                    <Badge tone={statusTone(participant.status)}>{statusLabel(participant.status)}</Badge>
                    {upcoming && ['pending', 'confirmed'].includes(participant.status) ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={pendingAction === participant.id}
                        onClick={() => cancelParticipant(participant)}
                        className="text-red-600 hover:bg-red-50"
                        title="Cancel booking"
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
            Cancelling a booking inside the window starts the recovery cascade immediately: the best-fit
            waitlisted student gets a WhatsApp offer with a countdown.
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
