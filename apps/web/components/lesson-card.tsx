'use client';

import Link from 'next/link';
import { CalendarClock, MapPin, UserRound } from 'lucide-react';
import type { Lesson } from '@/lib/types';
import { timeOf, timeRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Avatar, Badge, statusLabel, statusTone } from './ui';
import { useI18n } from './locale';

export function LessonRow({
  lesson,
  timezone,
  compact,
  onOpen,
}: {
  lesson: Lesson;
  timezone: string;
  compact?: boolean;
  onOpen?: (lesson: Lesson) => void;
}) {
  const { locale, t } = useI18n();
  const active = lesson.participants.filter((participant) => participant.status !== 'cancelled');
  const content = (
    <>
      <div className="flex w-[62px] shrink-0 flex-col">
        <span className="text-[13px] font-extrabold tabular-nums tracking-[-0.02em] text-ink-950">
          {timeOf(lesson.startsAt, timezone)}
        </span>
        <span className="text-[10.5px] font-semibold tabular-nums text-ink-600/50">
          {timeOf(lesson.endsAt, timezone)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-[13px] font-extrabold tracking-[-0.01em] text-ink-950">{lesson.title}</p>
          <Badge tone={statusTone(lesson.status)}>{statusLabel(lesson.status, locale)}</Badge>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-ink-600/65">
          <span className="inline-flex items-center gap-1">
            <UserRound size={11} /> {lesson.coach.name}
          </span>
          {lesson.resource ? (
            <span className="inline-flex items-center gap-1">
              <MapPin size={11} /> {lesson.resource.name}
            </span>
          ) : null}
          {!compact ? (
            <span className="tabular-nums">
              L{lesson.levelMin.toFixed(1)}–{lesson.levelMax.toFixed(1)}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {active.length > 0 ? (
          <div className="hidden items-center sm:flex">
            {active.slice(0, 3).map((participant, index) => (
              <Avatar
                key={participant.id}
                name={participant.name}
                size="sm"
                className={cn('ring-2 ring-white', index > 0 && '-ml-2')}
              />
            ))}
            {active.length > 3 ? (
              <span className="-ml-2 grid size-7 place-items-center rounded-full bg-ink-950 text-[9px] font-extrabold text-white ring-2 ring-white">
                +{active.length - 3}
              </span>
            ) : null}
          </div>
        ) : null}
        <span
          className={cn(
            'grid h-7 min-w-7 place-items-center rounded-lg px-1.5 text-[11px] font-extrabold tabular-nums',
            lesson.openSeats > 0 ? 'bg-amber-50 text-amber-700' : 'bg-moss-100 text-ink-700',
          )}
          title={t('{taken}/{capacity} seats', { taken: lesson.seatsTaken, capacity: lesson.capacity })}
        >
          {lesson.seatsTaken}/{lesson.capacity}
        </span>
      </div>
    </>
  );

  if (onOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpen(lesson)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-moss-50"
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      href={`/calendar?lesson=${lesson.id}`}
      className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-moss-50"
    >
      {content}
    </Link>
  );
}

export function LessonTile({
  lesson,
  timezone,
  onOpen,
}: {
  lesson: Lesson;
  timezone: string;
  onOpen?: (lesson: Lesson) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen?.(lesson)}
      className={cn(
        'w-full rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md',
        lesson.status === 'cancelled'
          ? 'border-red-200 bg-red-50/60'
          : lesson.status === 'completed'
            ? 'border-line/60 bg-paper/70'
            : lesson.openSeats > 0
              ? 'border-amber-200 bg-amber-50/60'
              : 'border-line bg-white',
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10.5px] font-extrabold tabular-nums text-ink-950">
          {timeRange(lesson.startsAt, lesson.endsAt, timezone)}
        </span>
        <span className="text-[9px] font-bold uppercase tracking-[0.08em] text-ink-600/50">
          {lesson.coach.name.split(' ')[0]}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-[11.5px] font-extrabold leading-tight text-ink-950">{lesson.title}</p>
      <div className="mt-1.5 flex items-center gap-2 text-[9.5px] font-bold text-ink-600/60">
        <span className="inline-flex items-center gap-1">
          <CalendarClock size={10} /> {lesson.seatsTaken}/{lesson.capacity}
        </span>
        {lesson.resource ? <span className="truncate">{lesson.resource.name}</span> : null}
      </div>
    </button>
  );
}
