'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { DateTime } from 'luxon';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CloudRain,
  Globe2,
  MessageCircle,
  Save,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { SettingsResponse, WeatherClosure, WeatherPreview } from '@/lib/types';
import { api } from '@/lib/api';
import { money, toUtcIso } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import {
  Badge,
  Button,
  Field,
  Modal,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  TextInput,
  Toggle,
} from '@/components/ui';
import { useToast } from '@/components/toast';

type Tab = 'workspace' | 'whatsapp' | 'team' | 'weather';

const sectors = [
  { value: 'tennis', label: 'Tennis school' },
  { value: 'padel', label: 'Padel club' },
  { value: 'pilates', label: 'Pilates studio' },
  { value: 'music', label: 'Music school' },
  { value: 'language', label: 'Language school' },
];

const timezones = [
  'Europe/Rome',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Lisbon',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

export default function SettingsPage() {
  const { me, mutate: mutateSession } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('workspace');
  const { data, isLoading, mutate } = useSWR<SettingsResponse>('/settings');
  const closures = useSWR<WeatherClosure[]>('/weather/closures');
  const [saving, setSaving] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sector: 'tennis',
    timezone: 'Europe/Rome',
    plan: 'club',
    reminderHours: 24,
    cancellationWindowHours: 12,
    recoveryOfferTtlMinutes: 15,
    recoveryLevelTolerance: 0.75,
    autoRecovery: true,
    whatsappPhoneNumberId: '',
    whatsappDisplayPhone: '',
  });

  useEffect(() => {
    if (!data) return;
    setForm({
      name: data.tenant.name,
      sector: data.tenant.sector,
      timezone: data.tenant.timezone,
      plan: data.tenant.plan,
      reminderHours: data.tenant.reminderHours,
      cancellationWindowHours: data.tenant.cancellationWindowHours,
      recoveryOfferTtlMinutes: data.tenant.recoveryOfferTtlMinutes,
      recoveryLevelTolerance: data.tenant.recoveryLevelTolerance,
      autoRecovery: data.tenant.autoRecovery,
      whatsappPhoneNumberId: data.tenant.whatsappPhoneNumberId ?? '',
      whatsappDisplayPhone: data.tenant.whatsappDisplayPhone ?? '',
    });
  }, [data]);

  const dirty = useMemo(() => {
    if (!data) return false;
    return (
      form.name !== data.tenant.name ||
      form.sector !== data.tenant.sector ||
      form.timezone !== data.tenant.timezone ||
      form.plan !== data.tenant.plan ||
      form.reminderHours !== data.tenant.reminderHours ||
      form.cancellationWindowHours !== data.tenant.cancellationWindowHours ||
      form.recoveryOfferTtlMinutes !== data.tenant.recoveryOfferTtlMinutes ||
      form.recoveryLevelTolerance !== data.tenant.recoveryLevelTolerance ||
      form.autoRecovery !== data.tenant.autoRecovery ||
      form.whatsappPhoneNumberId !== (data.tenant.whatsappPhoneNumberId ?? '') ||
      form.whatsappDisplayPhone !== (data.tenant.whatsappDisplayPhone ?? '')
    );
  }, [data, form]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch('/settings', {
        name: form.name,
        sector: form.sector,
        timezone: form.timezone,
        plan: form.plan,
        reminderHours: form.reminderHours,
        cancellationWindowHours: form.cancellationWindowHours,
        recoveryOfferTtlMinutes: form.recoveryOfferTtlMinutes,
        recoveryLevelTolerance: form.recoveryLevelTolerance,
        autoRecovery: form.autoRecovery,
        whatsappPhoneNumberId: form.whatsappPhoneNumberId || null,
        whatsappDisplayPhone: form.whatsappDisplayPhone || null,
      });
      toast.success('Settings saved', 'New policies apply to the next scheduling cycle.');
      await Promise.all([mutate(), mutateSession()]);
    } catch (error) {
      toast.error('Could not save settings', error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-[420px]" />
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Configuration"
        title="Workspace settings"
        description="Policies are evaluated server-side, so the Pilot behaves the same whether a change comes from the dashboard or WhatsApp."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'workspace', label: 'Workspace' },
            { value: 'whatsapp', label: 'WhatsApp' },
            { value: 'team', label: 'Team' },
            { value: 'weather', label: 'Weather' },
          ]}
        />
        {tab === 'workspace' ? (
          <span className="ml-auto text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-600/45">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
        ) : null}
      </div>

      {tab === 'workspace' ? (
        <form onSubmit={save} className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <div className="space-y-4">
            <div className="card p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <Settings2 size={15} className="text-ink-700" />
                <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">School profile</h2>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Workspace name" className="sm:col-span-2">
                  <TextInput value={form.name} onChange={(event) => set('name', event.target.value)} required />
                </Field>
                <Field label="Sector preset" hint="Changes resource and weather labels across the app.">
                  <Select value={form.sector} onChange={(event) => set('sector', event.target.value)}>
                    {sectors.map((sector) => (
                      <option key={sector.value} value={sector.value}>
                        {sector.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Timezone">
                  <Select value={form.timezone} onChange={(event) => set('timezone', event.target.value)}>
                    {timezones.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Plan">
                  <Select value={form.plan} onChange={(event) => set('plan', event.target.value)}>
                    <option value="solo">Solo · 400 msgs</option>
                    <option value="club">Club · 2,000 msgs</option>
                    <option value="school">School · 2,000 msgs</option>
                    <option value="scale">Scale · 5,000 msgs</option>
                  </Select>
                </Field>
                <Field label="Currency">
                  <TextInput value={data.tenant.currency} disabled />
                </Field>
              </div>
            </div>

            <div className="card p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <BellRing size={15} className="text-ink-700" />
                <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">Reminders &amp; recovery policy</h2>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Reminder lead time (hours)" hint="Default is T-24h.">
                  <TextInput
                    type="number"
                    min={1}
                    max={72}
                    value={form.reminderHours}
                    onChange={(event) => set('reminderHours', Number(event.target.value))}
                  />
                </Field>
                <Field label="Free cancellation window (hours)" hint="Cancellations after this may forfeit the credit.">
                  <TextInput
                    type="number"
                    min={0}
                    max={72}
                    value={form.cancellationWindowHours}
                    onChange={(event) => set('cancellationWindowHours', Number(event.target.value))}
                  />
                </Field>
                <Field label="Offer TTL (minutes)" hint="How long a student has to accept a recovered seat.">
                  <TextInput
                    type="number"
                    min={1}
                    max={120}
                    value={form.recoveryOfferTtlMinutes}
                    onChange={(event) => set('recoveryOfferTtlMinutes', Number(event.target.value))}
                  />
                </Field>
                <Field label="Level tolerance" hint="0.75 means ±0.75 score around the group level.">
                  <TextInput
                    type="number"
                    min={0.1}
                    max={3}
                    step={0.05}
                    value={form.recoveryLevelTolerance}
                    onChange={(event) => set('recoveryLevelTolerance', Number(event.target.value))}
                  />
                </Field>
                <div className="flex items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 sm:col-span-2">
                  <div>
                    <p className="text-[11.5px] font-extrabold">Automatic recovery</p>
                    <p className="text-[10.5px] text-ink-600/55">
                      Start a cascade whenever a seat is vacated inside the window.
                    </p>
                  </div>
                  <Toggle checked={form.autoRecovery} onChange={(value) => set('autoRecovery', value)} label="Automatic recovery" />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3">
              <div className="text-[11px] font-semibold text-ink-600/60">
                {dirty ? 'You have unsaved policy changes.' : 'Policies are in sync with the worker.'}
              </div>
              <Button type="submit" variant="primary" size="md" loading={saving} disabled={!dirty}>
                <Save size={15} /> Save changes
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4 sm:p-5">
              <p className="eyebrow">Policy snapshot</p>
              <div className="mt-3 space-y-2.5">
                <Snapshot label="Reminder" value={`T-${form.reminderHours}h`} />
                <Snapshot label="Cancellation window" value={`${form.cancellationWindowHours}h`} />
                <Snapshot label="Offer countdown" value={`${form.recoveryOfferTtlMinutes} min`} />
                <Snapshot label="Level tolerance" value={`±${form.recoveryLevelTolerance.toFixed(2)}`} />
                <Snapshot label="Auto-recovery" value={form.autoRecovery ? 'On' : 'Manual'} tone={form.autoRecovery ? 'green' : 'amber'} />
              </div>
            </div>

            <div className="card p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <Globe2 size={15} className="text-ink-700" />
                <h2 className="text-[13.5px] font-extrabold">Sector vocabulary</h2>
              </div>
              <div className="mt-2 rounded-xl bg-moss-50 px-3 py-2.5">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">Preset</p>
                <p className="mt-0.5 text-[13px] font-extrabold">
                  {data.tenant.preset.emoji} {data.tenant.preset.resourcePlural} · {data.tenant.preset.sessionLabel}
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-600/65">
                  Weather closure reason: “{data.tenant.preset.weatherReason}”
                </p>
              </div>
            </div>

            <div className="card p-4 sm:p-5">
              <p className="eyebrow">Message usage</p>
              <div className="mt-2 flex items-end justify-between">
                <span className="text-[24px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
                  {data.usage.outbound + data.usage.inbound}
                </span>
                <span className="text-[10.5px] font-bold text-ink-600/55">of {data.usage.limit} this month</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-950/[0.07]">
                <div
                  className="h-full rounded-full bg-lime-500"
                  style={{ width: `${Math.min(100, ((data.usage.outbound + data.usage.inbound) / data.usage.limit) * 100)}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[10px] font-bold text-ink-600/50">
                <span>{data.usage.outbound} outbound</span>
                <span>{data.usage.inbound} inbound</span>
              </div>
            </div>
          </div>
        </form>
      ) : null}

      {tab === 'whatsapp' ? (
        <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <div className="space-y-4">
            <div className="card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MessageCircle size={15} className="text-ink-700" />
                  <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">Cloud API connection</h2>
                </div>
                <Badge tone={data.whatsapp.mode === 'cloud' ? 'green' : 'lime'}>
                  {data.whatsapp.mode === 'cloud' ? 'Production' : 'Simulator'}
                </Badge>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-600/65">
                The gateway is selected with <code className="rounded bg-paper px-1 py-0.5 text-[10.5px]">WHATSAPP_MODE</code>.
                Simulator mode keeps every message in the database and never calls Meta.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Phone number ID">
                  <TextInput
                    value={form.whatsappPhoneNumberId}
                    onChange={(event) => set('whatsappPhoneNumberId', event.target.value)}
                    placeholder="1093..."
                  />
                </Field>
                <Field label="Display phone">
                  <TextInput
                    value={form.whatsappDisplayPhone}
                    onChange={(event) => set('whatsappDisplayPhone', event.target.value)}
                    placeholder="+39 02 5550 1200"
                  />
                </Field>
                <Field label="Webhook verify token" className="sm:col-span-2">
                  <TextInput value={data.whatsapp.verifyToken} readOnly className="bg-paper font-mono text-[11px]" />
                </Field>
                <Field label="Webhook URL" className="sm:col-span-2">
                  <TextInput value={`${typeof window !== 'undefined' ? window.location.origin.replace(':3000', ':4000') : 'https://api.example.com'}/webhooks/whatsapp`} readOnly className="bg-paper font-mono text-[11px]" />
                </Field>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-moss-50 px-3.5 py-2.5">
                <div className="text-[10.5px] font-semibold text-ink-700/70">
                  Signature verification: <span className="font-extrabold">X-Hub-Signature-256</span>
                </div>
                <Button type="button" variant="primary" size="sm" onClick={save} loading={saving}>
                  <Save size={13} /> Save connection
                </Button>
              </div>
            </div>

            <div className="card p-4 sm:p-5">
              <p className="eyebrow">Templates</p>
              <h2 className="mt-1 text-[15px] font-extrabold tracking-[-0.02em]">Approved message catalog</h2>
              <div className="mt-3 space-y-2">
                {data.whatsapp.templates.map((template) => (
                  <div key={template.name} className="rounded-xl border border-line bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11.5px] font-extrabold">{template.name}</p>
                      <Badge tone="neutral">{template.category}</Badge>
                    </div>
                    <p className="mt-1 text-[10.5px] leading-relaxed text-ink-600/60">{template.description}</p>
                    <p className="mt-1.5 rounded-lg bg-paper px-2.5 py-2 text-[10.5px] leading-relaxed text-ink-700/80">
                      {template.bodyExample}
                    </p>
                    {template.buttons.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {template.buttons.map((button) => (
                          <span key={button} className="rounded-md border border-line bg-white px-1.5 py-0.5 text-[9px] font-extrabold text-ink-600/60">
                            {button}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card bg-ink-950 p-4 text-white sm:p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-lime-300" />
                <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/50">Security</p>
              </div>
              <ul className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-white/70">
                <li>• Every inbound webhook is verified against the app secret before parsing.</li>
                <li>• Meta retries are deduplicated by <code className="text-lime-300">wa_message_id</code>.</li>
                <li>• Opt-outs are honoured before every outbound send.</li>
                <li>• Multi-tenant: phone number ID resolves the workspace before any write.</li>
              </ul>
            </div>

            <div className="card p-4 sm:p-5">
              <p className="eyebrow">Setup checklist</p>
              <div className="mt-3 space-y-2">
                {[
                  { label: 'Verify token configured', done: Boolean(data.whatsapp.verifyToken) },
                  { label: 'Phone number ID on file', done: Boolean(data.tenant.whatsappPhoneNumberId) },
                  { label: 'Templates catalogued', done: data.whatsapp.templates.length > 0 },
                  { label: 'Gateway connected', done: data.whatsapp.connected },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2">
                    <span className={cn('grid size-5 place-items-center rounded-full', item.done ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                      {item.done ? <CheckCircle2 size={12} /> : <AlertTriangle size={11} />}
                    </span>
                    <span className="text-[11px] font-semibold text-ink-700/75">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'team' ? (
        <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Users size={15} className="text-ink-700" />
                <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">Team</h2>
              </div>
              <Badge tone="neutral">{data.team.length} members</Badge>
            </div>
            <div className="divide-y divide-line/70">
              {data.team.map((member) => (
                <div key={member.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-9 place-items-center rounded-full bg-moss-100 text-[11px] font-extrabold text-ink-800">
                    {member.name
                      .split(' ')
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-extrabold">{member.name}</p>
                    <p className="truncate text-[10.5px] text-ink-600/55">
                      {member.email} {member.phone ? `· ${member.phone}` : ''}
                    </p>
                  </div>
                  <Badge tone={member.role === 'owner' ? 'dark' : member.role === 'coach' ? 'lime' : 'neutral'}>
                    {member.role}
                  </Badge>
                </div>
              ))}
            </div>
            <div className="border-t border-line bg-moss-50/40 px-4 py-2.5 text-[10px] font-semibold text-ink-600/55">
              Roles control which actions appear in the UI. Ask your owner to add teammates.
            </div>
          </div>

          <div className="card p-4 sm:p-5">
            <p className="eyebrow">Roles</p>
            <div className="mt-3 space-y-3">
              {[
                { role: 'Owner', body: 'Billing, workspace settings, weather closures and all recovery actions.' },
                { role: 'Coach', body: 'Own schedule, level calibration, attendance and reminders.' },
                { role: 'Front desk', body: 'Student records, bookings, credit adjustments and inbox.' },
              ].map((item) => (
                <div key={item.role} className="rounded-xl border border-line p-3">
                  <p className="text-[11.5px] font-extrabold">{item.role}</p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-600/65">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'weather' ? (
        <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
          <div className="space-y-4">
            <div className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CloudRain size={15} className="text-ink-700" />
                  <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">Weather closures</h2>
                </div>
                <Button type="button" variant="primary" size="sm" onClick={() => setWeatherOpen(true)}>
                  <CloudRain size={13} /> Plan closure
                </Button>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-600/65">
                Preview a window, then cancel every affected session, notify students on WhatsApp and return one
                lesson credit per booking in a single transaction.
              </p>
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
                <h2 className="text-[13.5px] font-extrabold">Recent closures</h2>
                <Badge tone="neutral">{closures.data?.length ?? 0}</Badge>
              </div>
              {closures.isLoading ? (
                <div className="p-4">
                  <Skeleton className="h-20" />
                </div>
              ) : closures.data && closures.data.length > 0 ? (
                <div className="divide-y divide-line/70">
                  {closures.data.slice(0, 8).map((closure) => (
                    <div key={closure.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] font-extrabold">{closure.reason}</p>
                        <p className="text-[10px] text-ink-600/55">
                          {DateTime.fromISO(closure.startsAt, { zone: 'utc' })
                            .setZone(data.tenant.timezone)
                            .toFormat('ccc d LLL · HH:mm')}
                          {' → '}
                          {DateTime.fromISO(closure.endsAt, { zone: 'utc' })
                            .setZone(data.tenant.timezone)
                            .toFormat('HH:mm')}
                          {closure.resource ? ` · ${closure.resource}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone="amber">{closure.lessonsCancelled} sessions</Badge>
                        <Badge tone="green">{closure.creditsIssued} credits</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-8 text-center text-[11.5px] font-semibold text-ink-600/55">
                  No closures recorded yet.
                </div>
              )}
            </div>
          </div>

          <div className="card p-4 sm:p-5">
            <p className="eyebrow">How it works</p>
            <ul className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-ink-600/70">
              <li>• A closure is scoped to the selected time window, optionally one resource.</li>
              <li>• Every booking in that window is cancelled and one credit is returned per student.</li>
              <li>• Students receive the weather credit template on WhatsApp; opt-outs are skipped.</li>
              <li>• Open recovery campaigns for affected sessions are closed automatically.</li>
            </ul>
          </div>
        </div>
      ) : null}

      <WeatherModal
        open={weatherOpen}
        onClose={() => setWeatherOpen(false)}
        onCreated={() => void closures.mutate()}
        timezone={me.tenant.timezone}
        currency={me.tenant.currency}
      />
    </div>
  );
}

function Snapshot({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'green' | 'amber';
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2">
      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-600/50">{label}</span>
      <span
        className={cn(
          'text-[11px] font-extrabold capitalize',
          tone === 'green' ? 'text-emerald-700' : tone === 'amber' ? 'text-amber-700' : 'text-ink-900',
        )}
      >
        {value}
      </span>
    </div>
  );
}

function WeatherModal({
  open,
  onClose,
  onCreated,
  timezone,
  currency,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  timezone: string;
  currency: string;
}) {
  const toast = useToast();
  const [form, setForm] = useState(() => {
    const now = DateTime.now().setZone(timezone);
    return {
      date: now.toISODate() ?? '',
      start: now.plus({ hours: 1 }).startOf('hour').toFormat('HH:mm'),
      end: now.plus({ hours: 3 }).startOf('hour').toFormat('HH:mm'),
      reason: '',
    };
  });
  const [preview, setPreview] = useState<WeatherPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (open) setPreview(null);
  }, [open]);

  const previewWindow = async () => {
    setLoading(true);
    try {
      const result = (await api.post('/weather/preview', {
        startsAt: toUtcIso(form.date, form.start, timezone),
        endsAt: toUtcIso(form.date, form.end, timezone),
      })) as WeatherPreview;
      setPreview(result);
      if (result.lessonCount === 0) {
        toast.push('No sessions in that window', { description: 'Try a wider window or a different day.' });
      }
    } catch (error) {
      toast.error('Preview failed', error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const confirm = async () => {
    setConfirming(true);
    try {
      const result = (await api.post('/weather/closures', {
        startsAt: toUtcIso(form.date, form.start, timezone),
        endsAt: toUtcIso(form.date, form.end, timezone),
        reason: form.reason || undefined,
      })) as WeatherClosure & { valueProtectedCents?: number };
      toast.success(
        'Closure processed',
        `${result.lessonsCancelled} sessions cancelled · ${result.creditsIssued} credits issued.`,
      );
      onCreated?.();
      onClose();
    } catch (error) {
      toast.error('Could not close the window', error instanceof Error ? error.message : undefined);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Weather closure"
      description="Preview the impact, then cancel every session in the window and issue credits."
      width="lg"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={previewWindow} loading={loading}>
            Preview impact
          </Button>
          <Button
            variant="danger"
            size="md"
            disabled={!preview || preview.lessonCount === 0}
            loading={confirming}
            onClick={confirm}
          >
            <CloudRain size={15} /> Cancel {preview?.lessonCount ?? 0} sessions
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date">
            <TextInput type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
          </Field>
          <Field label="From">
            <TextInput type="time" value={form.start} onChange={(event) => setForm({ ...form, start: event.target.value })} />
          </Field>
          <Field label="To">
            <TextInput type="time" value={form.end} onChange={(event) => setForm({ ...form, end: event.target.value })} />
          </Field>
        </div>
        <Field label="Reason" hint="Defaults to the sector's weather reason.">
          <TextInput
            value={form.reason}
            onChange={(event) => setForm({ ...form, reason: event.target.value })}
            placeholder="Rain — courts unplayable"
          />
        </Field>

        {preview ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <Snapshot label="Sessions" value={`${preview.lessonCount}`} />
              <Snapshot label="Students" value={`${preview.studentCount}`} />
              <Snapshot label="Credits" value={`${preview.creditsToIssue}`} />
            </div>
            <div className="rounded-xl border border-line bg-moss-50/50 px-3 py-2.5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-ink-600/50">Value at risk</p>
              <p className="text-[16px] font-extrabold tracking-[-0.03em]">{money(preview.valueAtRiskCents, currency)}</p>
            </div>
            <div className="divide-y divide-line/70 overflow-hidden rounded-xl border border-line">
              {preview.lessons.map((lesson) => (
                <div key={lesson.id} className="flex items-center justify-between gap-2 bg-white px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-extrabold">{lesson.title}</p>
                    <p className="text-[10px] text-ink-600/55">
                      {DateTime.fromISO(lesson.startsAt, { zone: 'utc' }).setZone(timezone).toFormat('ccc d LLL · HH:mm')} ·{' '}
                      {lesson.resource ?? 'TBC'}
                    </p>
                  </div>
                  <Badge tone="amber">{lesson.participants} students</Badge>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[11.5px] font-semibold text-ink-600/55">
            Run a preview to see exactly which sessions and credits will be affected.
          </div>
        )}
      </div>
    </Modal>
  );
}
