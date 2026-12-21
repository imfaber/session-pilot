'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import {
  BadgeCheck,
  MessageCircle,
  Plus,
  Search,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import type { StudentSummary, Summary } from '@/lib/types';
import { api } from '@/lib/api';
import { dateLong, money, percent } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { useI18n } from '@/components/locale';
import { StudentDrawer } from '@/components/student-drawer';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  TextInput,
  Textarea,
  Toggle,
  statusLabel,
  statusTone,
} from '@/components/ui';
import { useToast } from '@/components/toast';

const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function StudentsPage() {
  const { me } = useSession();
  const { locale, t } = useI18n();
  const toast = useToast();
  const timezone = me.tenant.timezone;
  const currency = me.tenant.currency;
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'paused' | 'archived'>('all');
  const [levelBand, setLevelBand] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const band = useMemo(() => {
    if (levelBand === 'all') return {};
    const [min, max] = levelBand.split('-').map(Number);
    return { levelMin: min, levelMax: max };
  }, [levelBand]);

  const query = new URLSearchParams();
  if (debounced) query.set('search', debounced);
  if (status !== 'all') query.set('status', status);
  if (band.levelMin !== undefined) query.set('levelMin', String(band.levelMin));
  if (band.levelMax !== undefined) query.set('levelMax', String(band.levelMax));

  const { data: students, isLoading, mutate } = useSWR<StudentSummary[]>(`/students?${query.toString()}`);
  const { data: summary } = useSWR<Summary>('/dashboard/summary');

  const all = students ?? [];
  const waitlisted = all.filter((student) => student.waitlisted).length;
  const optedIn = all.filter((student) => Boolean(student.optInAt)).length;
  const avgLevel = all.length === 0 ? 0 : all.reduce((sum, student) => sum + student.level, 0) / all.length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('People')}
        title={t('Students & levels')}
        description={t(
          'Every booking, credit and calibration in one place. Levels are scored 1–5 so the recovery engine can find a fair replacement.',
        )}
        actions={
          <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> {t('Add student')}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MiniKpi icon={<Users size={15} />} label={t('Active students')} value={`${summary?.kpis.activeStudents ?? '—'}`} />
        <MiniKpi icon={<Zap size={15} />} label={t('On the waitlist')} value={`${waitlisted}`} />
        <MiniKpi icon={<MessageCircle size={15} />} label={t('WhatsApp opt-in')} value={all.length ? percent((optedIn / all.length) * 100) : '—'} />
        <MiniKpi icon={<BadgeCheck size={15} />} label={t('Average level')} value={all.length ? avgLevel.toFixed(2) : '—'} />
      </div>

      <div className="card flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-[330px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/45" />
          <TextInput
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('Search name or phone')}
            className="h-10 pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: t('All') },
              { value: 'active', label: t('Active') },
              { value: 'paused', label: t('Paused') },
              { value: 'archived', label: t('Archived') },
            ]}
          />
          <Select value={levelBand} onChange={(event) => setLevelBand(event.target.value)} className="h-10 w-[150px] text-[12px]">
            <option value="all">{t('All levels')}</option>
            <option value="1-2">{t('Level 1–2')}</option>
            <option value="2-3">{t('Level 2–3')}</option>
            <option value="3-4">{t('Level 3–4')}</option>
            <option value="4-5">{t('Level 4–5')}</option>
          </Select>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[1.6fr_0.55fr_0.6fr_0.65fr_0.9fr_0.7fr] gap-3 border-b border-line bg-moss-50/50 px-4 py-2.5 text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-600/50 lg:grid">
          <span>{t('Student')}</span>
          <span>{t('Level')}</span>
          <span>{t('Credits')}</span>
          <span>{t('Show up')}</span>
          <span>{t('Next lesson')}</span>
          <span className="text-right">{t('Status')}</span>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : all.length === 0 ? (
          <EmptyState
            icon={<Users size={20} />}
            title={t('No students match')}
            description={t('Try a different search or clear the filters.')}
            action={
              <Button variant="secondary" size="sm" onClick={() => { setSearch(''); setStatus('all'); setLevelBand('all'); }}>
                {t('Clear filters')}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line/70">
            {all.map((student) => (
              <button
                key={student.id}
                type="button"
                onClick={() => setOpenId(student.id)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-moss-50/70 lg:grid-cols-[1.6fr_0.55fr_0.6fr_0.65fr_0.9fr_0.7fr]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={student.fullName} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[12.5px] font-extrabold text-ink-950">{student.fullName}</p>
                      {student.waitlisted ? (
                        <span title={t('On waitlist')} className="size-1.5 rounded-full bg-amber-500" />
                      ) : null}
                    </div>
                    <p className="truncate text-[10.5px] font-semibold text-ink-600/55">
                      {student.phone}
                      {student.optInAt ? ` · ${t('opt-in')}` : ` · ${t('no opt-in')}`}
                    </p>
                  </div>
                </div>

                <div className="hidden lg:block">
                  <Badge tone={student.level >= 4 ? 'violet' : student.level >= 3 ? 'amber' : 'sky'}>
                    L{student.level.toFixed(1)}
                  </Badge>
                </div>

                <div className="hidden items-center gap-1.5 lg:flex">
                  <Wallet size={12} className="text-ink-600/40" />
                  <span className={cn('text-[12px] font-extrabold tabular-nums', student.creditBalance === 0 && 'text-ink-600/40')}>
                    {student.creditBalance}
                  </span>
                </div>

                <div className="hidden lg:block">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-12 overflow-hidden rounded-full bg-ink-950/[0.07]">
                      <div
                        className={cn('h-full rounded-full', student.attendanceRate >= 0.9 ? 'bg-emerald-500' : student.attendanceRate >= 0.8 ? 'bg-lime-500' : 'bg-amber-500')}
                        style={{ width: `${Math.round(student.attendanceRate * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10.5px] font-bold tabular-nums text-ink-600/60">
                      {percent(student.attendanceRate * 100)}
                    </span>
                  </div>
                </div>

                <div className="hidden text-[11px] font-semibold text-ink-600/65 lg:block">
                  {student.nextLessonAt ? dateLong(student.nextLessonAt, timezone, locale) : '—'}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Badge tone={statusTone(student.status)}>{statusLabel(student.status, locale)}</Badge>
                </div>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line bg-moss-50/40 px-4 py-2.5 text-[10.5px] font-bold text-ink-600/55">
          <span>{t('{count} students shown', { count: all.length })}</span>
          <span>
            {t('{value} recovered this month', {
              value: money(summary?.kpis.recoveredValueCents ?? 0, currency, true, locale),
            })}
          </span>
        </div>
      </div>

      <AddStudentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={async (id) => {
          await mutate();
          setOpenId(id);
        }}
      />

      <StudentDrawer
        studentId={openId}
        timezone={timezone}
        currency={currency}
        onClose={() => setOpenId(null)}
        onChanged={() => void mutate()}
      />
    </div>
  );
}

function MiniKpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="card flex items-center gap-3 p-3.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-moss-100 text-ink-700">{icon}</span>
      <div>
        <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-600/50">{label}</p>
        <p className="mt-0.5 text-[17px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function AddStudentModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => Promise<void> | void;
}) {
  const toast = useToast();
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '+34 ',
    email: '',
    level: 3,
    credits: 0,
    optIn: true,
    days: [] as number[],
    start: '17:00',
    end: '20:00',
    notes: '',
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      const created = (await api.post('/students', {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        level: form.level,
        creditBalance: form.credits,
        optIn: form.optIn,
        preferredDays: form.days,
        preferredTimeStart: form.start,
        preferredTimeEnd: form.end,
        notes: form.notes.trim() || null,
      })) as { id: string };
      toast.success(t('Student added'), t('They can now be booked and receive WhatsApp reminders.'));
      await onCreated(created.id);
      onClose();
      setForm({
        fullName: '',
        phone: '+39 ',
        email: '',
        level: 3,
        credits: 0,
        optIn: true,
        days: [],
        start: '17:00',
        end: '20:00',
        notes: '',
      });
    } catch (error) {
      toast.error(t('Could not add student'), error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Add a student')}
      description={t('Opt-in confirms they have agreed to receive WhatsApp messages.')}
      width="lg"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose} type="button">
            {t('Cancel')}
          </Button>
          <Button variant="primary" size="md" type="submit" form="add-student" loading={loading}>
            <Plus size={15} /> {t('Add student')}
          </Button>
        </>
      }
    >
      <form id="add-student" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Full name')}>
            <TextInput value={form.fullName} onChange={(event) => set('fullName', event.target.value)} required minLength={2} placeholder="Sofia Rossi" />
          </Field>
          <Field label={t('WhatsApp number')} hint={t('Include country code.')}>
            <TextInput value={form.phone} onChange={(event) => set('phone', event.target.value)} required placeholder="+34 340 123 4567" />
          </Field>
          <Field label={t('Email')}>
            <TextInput type="email" value={form.email} onChange={(event) => set('email', event.target.value)} placeholder="optional@email.com" />
          </Field>
          <Field label={t('Level (1–5)')}>
            <TextInput type="number" min={1} max={5} step={0.1} value={form.level} onChange={(event) => set('level', Number(event.target.value))} />
          </Field>
          <Field label={t('Opening credits')}>
            <TextInput type="number" min={0} max={200} value={form.credits} onChange={(event) => set('credits', Number(event.target.value))} />
          </Field>
          <div className="flex items-end pb-1">
            <div className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5">
              <div>
                <p className="text-[11px] font-extrabold">{t('WhatsApp opt-in')}</p>
                <p className="text-[10px] text-ink-600/55">{t('GDPR consent on file')}</p>
              </div>
              <Toggle checked={form.optIn} onChange={(value) => set('optIn', value)} label={t('WhatsApp opt-in')} />
            </div>
          </div>
        </div>

        <div>
          <span className="label">{t('Preferred days')}</span>
          <div className="flex flex-wrap gap-1.5">
            {dayLabels.map((label, index) => {
              const day = index + 1;
              const active = form.days.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => set('days', active ? form.days.filter((value) => value !== day) : [...form.days, day])}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition',
                    active ? 'border-ink-950 bg-ink-950 text-white' : 'border-line bg-white text-ink-700 hover:bg-moss-50',
                  )}
                >
                  {t(label)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Preferred window start')}>
            <TextInput type="time" value={form.start} onChange={(event) => set('start', event.target.value)} />
          </Field>
          <Field label={t('Preferred window end')}>
            <TextInput type="time" value={form.end} onChange={(event) => set('end', event.target.value)} />
          </Field>
        </div>
        <Field label={t('Notes')}>
          <Textarea value={form.notes} onChange={(event) => set('notes', event.target.value)} placeholder={t('Injuries, goals, availability...')} />
        </Field>
      </form>
    </Modal>
  );
}
