'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSWRConfig } from 'swr';
import {
  ArrowRight,
  CalendarCheck,
  CloudRain,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Button, Field, TextInput } from '@/components/ui';
import { useToast } from '@/components/toast';
import { LanguageSwitcher, useI18n } from '@/components/locale';

// The session provider appends `?next=` when it bounces an expired session to
// the login page. Only allow same-origin absolute paths so `next` cannot be
// used as an open redirect.
function nextPath(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) return next;
  return '/overview';
}

export default function LoginPage() {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.post('/auth/login', { email, password });
      // Clear the cached 401 for `/auth/me` from the login bounce. A keyed
      // global mutate with no data only revalidates mounted subscribers, and
      // none exist on /login, so the stale error would survive into the app
      // shell and immediately redirect us back here.
      await mutate('/auth/me', undefined, { revalidate: false }).catch(() => undefined);
      toast.success(t('Welcome back'), t('Your operations desk is ready.'));
      router.replace(nextPath());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('Could not sign in. Try again.'));
    } finally {
      setLoading(false);
    }
  };

  const features = [
    { icon: CalendarCheck, title: t('T-24h reminders'), body: t('Confirm / cancel in one tap.') },
    { icon: Zap, title: t('Slot recovery'), body: t('First qualified student wins.') },
    { icon: CloudRain, title: t('Weather closures'), body: t('Credits issued automatically.') },
    { icon: Users, title: t('Level calibration'), body: t('Balanced groups from WhatsApp.') },
  ];

  return (
    <div className="min-h-screen bg-ink-950 lg:grid lg:grid-cols-[1.08fr_0.92fr]">
      <div className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="dot-grid absolute inset-0 opacity-[0.12]" aria-hidden />
        <div
          className="absolute -left-20 top-1/4 size-[420px] rounded-full bg-lime-400/10 blur-[100px]"
          aria-hidden
        />
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[14px] bg-lime-400 text-ink-950">
            <Sparkles size={19} strokeWidth={2.4} />
          </span>
          <div>
            <p className="text-[16px] font-extrabold leading-none tracking-[-0.03em] text-white">SessionPilot</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
              {t('AI operations assistant')}
            </p>
          </div>
        </div>

        <div className="relative max-w-[520px]">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-lime-300">
            <span className="size-1.5 rounded-full bg-lime-400" /> {t('Built for clubs & studios')}
          </p>
          <h1 className="text-[42px] font-extrabold leading-[1.02] tracking-[-0.045em] text-white">
            {t('Your lessons run themselves.')}
          </h1>
          <p className="mt-4 max-w-[430px] text-[14px] leading-relaxed text-white/55">
            {t(
              'WhatsApp reminders, automatic slot recovery, level calibration and weather credits — one calm operations desk for the whole school.',
            )}
          </p>

          <div className="mt-8 grid grid-cols-2 gap-3">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3.5 backdrop-blur"
              >
                <feature.icon size={17} className="text-lime-300" />
                <p className="mt-2.5 text-[12.5px] font-extrabold text-white">{feature.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-white/40">{feature.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-6 text-[10px] font-bold uppercase tracking-[0.14em] text-white/30">
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} /> {t('GDPR opt-in')}
          </span>
          <span className="flex items-center gap-1.5">
            <MessageCircle size={13} /> {t('WhatsApp Cloud API')}
          </span>
          <span className="flex items-center gap-1.5">
            <Sparkles size={13} /> {t('Multi-tenant')}
          </span>
        </div>
      </div>

      <div className="relative flex min-h-screen items-center justify-center bg-paper px-5 py-10 lg:min-h-0">
        <LanguageSwitcher className="absolute right-5 top-5" />
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-[14px] bg-ink-950 text-lime-300">
              <Sparkles size={19} />
            </span>
            <div>
              <p className="text-[16px] font-extrabold leading-none tracking-[-0.03em]">SessionPilot</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-600/50">
                {t('Operations')}
              </p>
            </div>
          </div>

          <p className="eyebrow mb-2">{t('Welcome back')}</p>
          <h2 className="text-[30px] font-extrabold leading-none tracking-[-0.04em]">
            {t('Sign in to your desk')}
          </h2>
          <p className="mt-2 text-[13px] text-ink-600/70">
            {t('Sign in with the credentials created for your workspace.')}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <Field label={t('Email')}>
              <TextInput
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@club.com"
                required
              />
            </Field>
            <Field label={t('Password')}>
              <TextInput
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
                required
              />
            </Field>
            {error ? (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" size="lg" loading={loading} className="w-full justify-between px-5">
              {t('Sign in')}
              <ArrowRight size={16} />
            </Button>
          </form>

          <p className="mt-6 text-[11px] leading-relaxed text-ink-600/55">
            {t('Need access? Ask your workspace owner to create an account for you.')}
          </p>
        </div>
      </div>
    </div>
  );
}
