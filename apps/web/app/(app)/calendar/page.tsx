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
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Lesson, StudentSummary, Summary } from '@/lib/types';
import { api } from '@/lib/api';
import { money, toUtcIso } from '@/lib/format';
import { localeTag } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { useI18n } from '@/components/locale';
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
  const { locale, t } = useI18n();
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
        eyebrow={t('Schedule')}
        title={t('The week on court')}
        description={t(
          'Every session, seat and waitlisted replacement in one grid. Tap a lesson to send reminders or recover an empty seat.',
        )}
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => setAnchor(DateTime.now().setZone(timezone).startOf('week'))}>
              <CalendarDays size={15} /> {t('Today')}
            </Button>
            <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> {t('New lesson')}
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
            aria-label={t('Previous week')}
          >
            <ChevronLeft size={16} />
          </button>
          <div className="min-w-[190px] text-center">
            <p className="text-[13px] font-extrabold tracking-[-0.01em]">
              {weekStart.setLocale(localeTag(locale)).toFormat('d LLL')} –{' '}
              {weekStart.plus({ days: 6 }).setLocale(localeTag(locale)).toFormat('d LLL yyyy')}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-600/45">
              {weekStart.setLocale(localeTag(locale)).toFormat('LLLL yyyy')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAnchor(anchor.plus({ weeks: 1 }))}
            className="grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-700 transition hover:bg-moss-50"
            aria-label={t('Next week')}
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-4 text-[11px] font-bold text-ink-600/70 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Users size={13} /> {t('{count} sessions', { count: lessons?.length ?? 0 })}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={13} /> {t('{taken}/{total} seats', { taken: takenSeats, total: totalSeats })}
            </span>
            <span className={cn('inline-flex items-center gap-1.5', openSeats > 0 ? 'text-amber-700' : 'text-emerald-700')}>
              {t('{count} open', { count: openSeats })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Filter size={13} className="text-ink-600/50" />
            <Select
              value={coachId}
              onChange={(event) => setCoachId(event.target.value)}
              className="h-9 w-[170px] text-[12px]"
            >
              <option value="all">{t('All coaches')}</option>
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
                      {day.setLocale(localeTag(locale)).toFormat('ccc')}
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
                          {t('Open')}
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
                          {t('{taken}/{seats} seats', { taken, seats })}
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
          <span className="size-2 rounded-full bg-amber-400" /> {t('Open seat')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-emerald-500" /> {t('Full')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-ink-950/20" /> {t('Completed')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-red-400" /> {t('Cancelled')}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <Sparkles size={12} className="text-ink-600/40" />{' '}
          {t('Reminders fire T-{hours}h', { hours: summary?.tenant.reminderHours ?? 24 })}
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
  const { locale, t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentQuery, setStudentQuery] = useState('');
  const { data: students } = useSWR<StudentSummary[]>(open ? '/students' : null);
  const roster = (students ?? []).filter((student) => student.status !== 'archived');
  const query = studentQuery.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, '');
  const filteredRoster = query
    ? roster.filter(
        (student) =>
          student.fullName.toLowerCase().includes(query) ||
          (queryDigits.length > 0 && student.phone.replace(/\D/g, '').includes(queryDigits)),
      )
    : roster;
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

  const close = () => {
    setStudentQuery('');
    onClose();
  };

  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds((current) => {
      if (current.includes(studentId)) return current.filter((id) => id !== studentId);
      if (current.length >= form.capacity) return current;
      return [...current, studentId];
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      const selectedCoach = form.coachId || coaches[0]?.id;
      if (!selectedCoach) throw new Error(t('Create a coach account first'));
      if (selectedStudentIds.length > form.capacity) throw new Error(t('More students than seats'));
      const startsAt = toUtcIso(form.date, form.time, timezone);
      const endsAt = DateTime.fromISO(startsAt)
        .plus({ minutes: form.duration })
        .toUTC()
        .toISO();
      await api.post('/lessons', {
        title: form.title.trim() || t('New session'),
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
        participants: selectedStudentIds.map((studentId) => ({ studentId })),
      });
      toast.success(t('Lesson scheduled'), t('Reminder jobs were queued automatically.'));
      setSelectedStudentIds([]);
      setStudentQuery('');
      onCreated();
      onClose();
    } catch (error) {
      toast.error(t('Could not create lesson'), error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('Schedule a lesson')}
      description={t('Reminders and completion jobs are queued as soon as the lesson exists.')}
      width="lg"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={close} type="button">
            {t('Cancel')}
          </Button>
          <Button variant="primary" size="md" form="create-lesson" type="submit" loading={loading}>
            <Plus size={15} /> {t('Schedule lesson')}
          </Button>
        </>
      }
    >
      <form id="create-lesson" onSubmit={submit} className="space-y-4">
        <Field label={t('Title')}>
          <TextInput
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
            placeholder={t('Adult intermediate clinic')}
            required
            minLength={2}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Coach')}>
            <Select value={form.coachId} onChange={(event) => set('coachId', event.target.value)}>
              {coaches.map((coach) => (
                <option key={coach.id} value={coach.id}>
                  {coach.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Court / studio')}>
            <Select value={form.resourceId} onChange={(event) => set('resourceId', event.target.value)}>
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Date')}>
            <TextInput type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required />
          </Field>
          <Field label={t('Start time')}>
            <TextInput type="time" value={form.time} onChange={(event) => set('time', event.target.value)} required />
          </Field>
          <Field label={t('Duration')}>
            <Select value={form.duration} onChange={(event) => set('duration', Number(event.target.value))}>
              {durationOptions.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t('{minutes} minutes', { minutes })}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Repeat weekly')}>
            <Select value={form.repeatWeeks} onChange={(event) => set('repeatWeeks', Number(event.target.value))}>
              {[1, 2, 3, 4, 6, 8].map((weeks) => (
                <option key={weeks} value={weeks}>
                  {t(weeks > 1 ? '{weeks} weeks' : '{weeks} week', { weeks })}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Capacity')}>
            <TextInput
              type="number"
              min={1}
              max={50}
              value={form.capacity}
              onChange={(event) => {
                const capacity = Number(event.target.value);
                set('capacity', capacity);
                setSelectedStudentIds((current) => current.slice(0, Math.max(0, capacity)));
              }}
            />
          </Field>
          <Field label={t('Price per seat')}>
            <TextInput
              type="number"
              min={0}
              step="1.00"
              suffix={currency}
              value={form.price / 100}
              onChange={(event) => set('price', Math.round(Number(event.target.value) * 100))}
            />
          </Field>
          <Field label={t('Level min')}>
            <TextInput
              type="number"
              min={1}
              max={5}
              step={0.1}
              value={form.levelMin}
              onChange={(event) => set('levelMin', Number(event.target.value))}
            />
          </Field>
          <Field label={t('Level max')}>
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
          <span className="text-[11px] font-bold text-ink-600/65">{t('Seat value')}</span>
          <Badge tone="lime">{money(form.price, currency, false, locale)}</Badge>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-600/60">{t('Students')}</p>
            <span className="text-[11px] font-semibold text-ink-600/55">
              {t('{taken}/{seats} seats', { taken: selectedStudentIds.length, seats: form.capacity })}
            </span>
          </div>
          {roster.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-3 py-3 text-[11px] font-semibold text-ink-600/50">
              {t('No students yet. Add them on the Students page first.')}
            </p>
          ) : (
            <>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/45" />
                <TextInput
                  value={studentQuery}
                  onChange={(event) => setStudentQuery(event.target.value)}
                  placeholder={t('Search name or phone')}
                  aria-label={t('Search name or phone')}
                  className="h-9 pl-9 text-[12px]"
                />
              </div>
              {filteredRoster.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3 py-3 text-[11px] font-semibold text-ink-600/50">
                  {t('No students match')}
                </p>
              ) : (
                <div className="max-h-48 divide-y divide-line/70 overflow-y-auto rounded-xl border border-line">
                  {filteredRoster.map((student) => {
                    const checked = selectedStudentIds.includes(student.id);
                    const full = !checked && selectedStudentIds.length >= form.capacity;
                    return (
                      <label
                        key={student.id}
                        className={cn(
                          'flex items-center gap-2.5 px-3 py-2 transition',
                          checked ? 'bg-lime-400/10' : 'bg-white',
                          full ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-moss-50',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={full}
                          onChange={() => toggleStudent(student.id)}
                          className="size-3.5 accent-lime-500"
                        />
                        <span className="min-w-0 flex-1 truncate text-[12px] font-extrabold text-ink-950">
                          {student.fullName}
                        </span>
                        <span className="text-[10.5px] font-semibold text-ink-600/55">
                          {t('Level {level}', { level: student.level.toFixed(1) })}
                        </span>
                        {student.creditBalance > 0 ? (
                          <Badge tone="lime">
                            {t(student.creditBalance === 1 ? '{count} credit' : '{count} credits', {
                              count: student.creditBalance,
                            })}
                          </Badge>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {form.repeatWeeks > 1 ? (
            <p className="text-[11px] font-semibold text-ink-600/55">
              {t('Selected students are booked into every weekly occurrence.')}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
