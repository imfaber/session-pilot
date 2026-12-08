'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { DateTime } from 'luxon';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Filter,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Lesson, Summary } from '@/lib/types';
import { api } from '@/lib/api';
import { money, toUtcIso } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { LessonTile } from '@/components/lesson-card';
import { LessonDrawer } from '@/components/lesson-drawer';
import {
  Badge,
  Button,
  Field,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Skeleton,
  TextInput,
} from '@/components/ui';
import { useToast } from '@/components/toast';

interface Coach {
  id: string;
  name: string;
  role: string;
}

interface Resource {
  id: string;
  name: string;
  kind: string;
  indoor: boolean;
  capacity: number;
}

const durationOptions = [30, 45, 60, 75, 90, 120];

export default function CalendarPage() {
  const { me } = useSession();
  const toast = useToast();
  const timezone = me.tenant.timezone;
  const [anchor, setAnchor] = useState(() => DateTime.now().setZone(timezone).startOf('week'));
  const [coachId, setCoachId] = useState('all');
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const weekStart = anchor.startOf('week');
  const weekEnd = weekStart.plus({ days: 7 });
  const from = weekStart.toUTC().toISO() ?? '';
  const to = weekEnd.toUTC().toISO() ?? '';
  const key = `/lessons?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&coachId=${coachId}`;

  const { data: lessons, isLoading, mutate } = useSWR<Lesson[]>(key);
  const { data: coaches } = useSWR<Coach[]>('/coaches');
  const { data: resources } = useSWR<Resource[]>('/resources');
  const { data: summary, mutate: mutateSummary } = useSWR<Summary>('/dashboard/summary');

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => weekStart.plus({ days: index })),
    [weekStart],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of lessons ?? []) {
      const dayKey = DateTime.fromISO(lesson.startsAt, { zone: 'utc' }).setZone(timezone).toISODate() ?? '';
      const list = map.get(dayKey) ?? [];
      list.push(lesson);
      map.set(dayKey, list);
    }
    return map;
  }, [lessons, timezone]);

  const totalSeats = (lessons ?? []).reduce((sum, lesson) => sum + lesson.capacity, 0);
  const takenSeats = (lessons ?? []).reduce((sum, lesson) => sum + lesson.seatsTaken, 0);
  const openSeats = (lessons ?? []).reduce((sum, lesson) => sum + lesson.openSeats, 0);
  const todayKey = DateTime.now().setZone(timezone).toISODate();
  const currency = summary?.tenant.currency ?? me.tenant.currency;

  const refresh = () => {
    void mutate();
    void mutateSummary();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Schedule"
        title="The week on court"
        description="Every session, seat and waitlisted replacement in one grid. Tap a lesson to send reminders or recover an empty seat."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => setAnchor(DateTime.now().setZone(timezone).startOf('week'))}>
              <CalendarDays size={15} /> Today
            </Button>
            <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> New lesson
            </Button>
          </>
        }
      />

      <div className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAnchor(anchor.minus({ weeks: 1 }))}
            className="grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-700 transition hover:bg-moss-50"
            aria-label="Previous week"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="min-w-[190px] text-center">
            <p className="text-[13px] font-extrabold tracking-[-0.01em]">
              {weekStart.toFormat('d LLL')} – {weekStart.plus({ days: 6 }).toFormat('d LLL yyyy')}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-600/45">
              {weekStart.toFormat('LLLL yyyy')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnchor(anchor.plus({ weeks: 1 }))}
            className="grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-700 transition hover:bg-moss-50"
            aria-label="Next week"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-4 text-[11px] font-bold text-ink-600/70 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Users size={13} /> {lessons?.length ?? 0} sessions
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={13} /> {takenSeats}/{totalSeats} seats
            </span>
            <span className={cn('inline-flex items-center gap-1.5', openSeats > 0 ? 'text-amber-700' : 'text-emerald-700')}>
              {openSeats} open
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Filter size={13} className="text-ink-600/50" />
            <Select
              value={coachId}
              onChange={(event) => setCoachId(event.target.value)}
              className="h-9 w-[170px] text-[12px]"
            >
              <option value="all">All coaches</option>
              {(coaches ?? []).map((coach) => (
                <option key={coach.id} value={coach.id}>
                  {coach.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[940px]">
            <div className="grid grid-cols-7 border-b border-line bg-moss-50/50">
              {days.map((day) => {
                const isToday = day.toISODate() === todayKey;
                return (
                  <div key={day.toISODate()} className={cn('px-3 py-2.5 text-center', isToday && 'bg-lime-400/20')}>
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-ink-600/50">
                      {day.toFormat('ccc')}
                    </p>
                    <p
                      className={cn(
                        'mt-0.5 text-[16px] font-extrabold tracking-[-0.03em]',
                        isToday ? 'text-ink-950' : 'text-ink-700/80',
                      )}
                    >
                      {day.toFormat('d')}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-7">
              {days.map((day) => {
                const dayKey = day.toISODate() ?? '';
                const dayLessons = byDay.get(dayKey) ?? [];
                const isToday = dayKey === todayKey;
                const seats = dayLessons.reduce((sum, lesson) => sum + lesson.capacity, 0);
                const taken = dayLessons.reduce((sum, lesson) => sum + lesson.seatsTaken, 0);
                return (
                  <div
                    key={dayKey}
                    className={cn(
                      'min-h-[420px] space-y-2 border-r border-line/60 p-2 last:border-r-0',
                      isToday ? 'bg-lime-400/[0.055]' : 'bg-white',
                    )}
                  >
                    {isLoading ? (
                      <>
                        <Skeleton className="h-16" />
                        <Skeleton className="h-16" />
                      </>
                    ) : dayLessons.length === 0 ? (
                      <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-line/80">
                        <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-600/30">
                          Open
                        </span>
                      </div>
                    ) : (
                      dayLessons.map((lesson) => (
                        <LessonTile
                          key={lesson.id}
                          lesson={lesson}
                          timezone={timezone}
                          onOpen={(value) => setOpenLessonId(value.id)}
                        />
                      ))
                    )}
                    {dayLessons.length > 0 ? (
                      <div className="pt-1">
                        <ProgressBar value={seats === 0 ? 0 : (taken / seats) * 100} tone={taken === seats ? 'lime' : 'dark'} />
                        <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink-600/40">
                          {taken}/{seats} seats
                        </p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-ink-600/60">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-amber-400" /> Open seat
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-emerald-500" /> Full
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-ink-950/20" /> Completed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-red-400" /> Cancelled
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <Sparkles size={12} className="text-ink-600/40" /> Reminders fire T-{summary?.tenant.reminderHours ?? 24}h
        </span>
      </div>

      <CreateLessonModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        timezone={timezone}
        currency={currency}
        coaches={coaches ?? []}
        resources={resources ?? []}
        onCreated={refresh}
      />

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

function CreateLessonModal({
  open,
  onClose,
  timezone,
  currency,
  coaches,
  resources,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  timezone: string;
  currency: string;
  coaches: Coach[];
  resources: Resource[];
  onCreated: () => void;
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(() => {
    const now = DateTime.now().setZone(timezone);
    const start = now.hour < 20 ? now.set({ hour: 18, minute: 0 }) : now.plus({ days: 1 }).set({ hour: 18, minute: 0 });
    return {
      title: '',
      coachId: '',
      resourceId: '',
      date: start.toISODate() ?? now.toISODate() ?? '',
      time: '18:00',
      duration: 60,
      capacity: 4,
      levelMin: 2.5,
      levelMax: 4,
      price: 3200,
      repeatWeeks: 1,
    };
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      const selectedCoach = form.coachId || coaches[0]?.id;
      if (!selectedCoach) throw new Error('Create a coach account first');
      const startsAt = toUtcIso(form.date, form.time, timezone);
      const endsAt = DateTime.fromISO(startsAt)
        .plus({ minutes: form.duration })
        .toUTC()
        .toISO();
      await api.post('/lessons', {
        title: form.title.trim() || 'New session',
        coachId: selectedCoach,
        resourceId: form.resourceId || resources[0]?.id,
        kind: form.capacity === 1 ? 'individual' : 'group',
        startsAt,
        endsAt,
        capacity: form.capacity,
        levelMin: form.levelMin,
        levelMax: form.levelMax,
        priceCents: form.price,
        repeatWeeks: form.repeatWeeks,
      });
      toast.success('Lesson scheduled', 'Reminder jobs were queued automatically.');
      onCreated();
      onClose();
    } catch (error) {
      toast.error('Could not create lesson', error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule a lesson"
      description="Reminders and completion jobs are queued as soon as the lesson exists."
      width="lg"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="primary" size="md" form="create-lesson" type="submit" loading={loading}>
            <Plus size={15} /> Schedule lesson
          </Button>
        </>
      }
    >
      <form id="create-lesson" onSubmit={submit} className="space-y-4">
        <Field label="Title">
          <TextInput
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
            placeholder="Adult intermediate clinic"
            required
            minLength={2}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Coach">
            <Select value={form.coachId} onChange={(event) => set('coachId', event.target.value)}>
              {coaches.map((coach) => (
                <option key={coach.id} value={coach.id}>
                  {coach.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Court / studio">
            <Select value={form.resourceId} onChange={(event) => set('resourceId', event.target.value)}>
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date">
            <TextInput type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required />
          </Field>
          <Field label="Start time">
            <TextInput type="time" value={form.time} onChange={(event) => set('time', event.target.value)} required />
          </Field>
          <Field label="Duration">
            <Select value={form.duration} onChange={(event) => set('duration', Number(event.target.value))}>
              {durationOptions.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Repeat weekly">
            <Select value={form.repeatWeeks} onChange={(event) => set('repeatWeeks', Number(event.target.value))}>
              {[1, 2, 3, 4, 6, 8].map((weeks) => (
                <option key={weeks} value={weeks}>
                  {weeks} week{weeks > 1 ? 's' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Capacity">
            <TextInput
              type="number"
              min={1}
              max={50}
              value={form.capacity}
              onChange={(event) => set('capacity', Number(event.target.value))}
            />
          </Field>
          <Field label={`Price per seat (${currency})`}>
            <TextInput
              type="number"
              min={0}
              step={100}
              value={form.price}
              onChange={(event) => set('price', Number(event.target.value))}
            />
          </Field>
          <Field label="Level min">
            <TextInput
              type="number"
              min={1}
              max={5}
              step={0.1}
              value={form.levelMin}
              onChange={(event) => set('levelMin', Number(event.target.value))}
            />
          </Field>
          <Field label="Level max">
            <TextInput
              type="number"
              min={1}
              max={5}
              step={0.1}
              value={form.levelMax}
              onChange={(event) => set('levelMax', Number(event.target.value))}
            />
          </Field>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-paper px-3.5 py-2.5">
          <span className="text-[11px] font-bold text-ink-600/65">Seat value</span>
          <Badge tone="lime">{money(form.price, currency)}</Badge>
        </div>
      </form>
    </Modal>
  );
}
