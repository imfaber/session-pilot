'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import useSWR, { mutate as mutateCache } from 'swr';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Settings as SettingsIcon,
  Users,
  Zap,
  Sparkles,
  Menu,
  X,
  CloudRain,
  Radio,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { Conversation, Notification } from '@/lib/types';
import { cn } from '@/lib/cn';
import { relative } from '@/lib/format';
import { localeTag, type Locale } from '@/lib/i18n';
import { SessionProvider, useSession } from './session';
import { Avatar, Badge, Button, Spinner } from './ui';
import { useToast } from './toast';
import { LanguageSwitcher, useI18n } from './locale';

const nav = [
  { href: '/overview', labelKey: 'Overview', icon: LayoutDashboard },
  { href: '/calendar', labelKey: 'Calendar', icon: CalendarDays },
  { href: '/students', labelKey: 'Students', icon: Users },
  { href: '/recovery', labelKey: 'Recovery', icon: Zap },
  { href: '/inbox', labelKey: 'WhatsApp', icon: MessageCircle },
  { href: '/settings', labelKey: 'Settings', icon: SettingsIcon },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { me, mutate: mutateSession } = useSession();
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [clockTime, setClockTime] = useState('');
  const notificationsRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const { data: notifications, mutate: mutateNotifications } = useSWR<Notification[]>(
    '/dashboard/notifications',
    { refreshInterval: 45_000 },
  );
  const { data: conversations } = useSWR<Conversation[]>('/conversations', { refreshInterval: 30_000 });

  const unread = useMemo(
    () => (conversations ?? []).reduce((sum, conversation) => sum + conversation.unread, 0),
    [conversations],
  );
  const unreadNotifications = (notifications ?? []).filter((item) => !item.readAt).length;

  useEffect(() => setMobileOpen(false), [pathname]);

  useEffect(() => {
    const update = () => {
      try {
        setClockTime(
          new Intl.DateTimeFormat(localeTag(locale), {
            timeZone: me.tenant.timezone,
            hour: '2-digit',
            minute: '2-digit',
            weekday: 'short',
          }).format(new Date()),
        );
      } catch {
        setClockTime('');
      }
    };
    update();
    const interval = setInterval(update, 30_000);
    return () => clearInterval(interval);
  }, [me.tenant.timezone, locale]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
      if (userRef.current && !userRef.current.contains(event.target as Node)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const openNotifications = async () => {
    setNotificationsOpen((open) => !open);
    setUserOpen(false);
    if (!notificationsOpen && unreadNotifications > 0) {
      try {
        await api.post('/dashboard/notifications/read');
        await mutateNotifications();
      } catch {
        // not critical
      }
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      toast.push(t('Signed out'));
      router.replace('/login');
    }
  };

  const persistLocale = async (next: Locale) => {
    try {
      await api.patch('/settings', { locale: next });
      await Promise.all([mutateSession(), mutateCache('/settings')]);
    } catch (error) {
      toast.error(t('Could not save settings'), error instanceof Error ? error.message : undefined);
    }
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <Link href="/overview" className="flex items-center gap-3 px-5 py-5">
        <span className="grid size-10 place-items-center rounded-[14px] bg-lime-400 text-ink-950 shadow-[0_8px_20px_-10px_rgba(153,223,76,0.9)]">
          <Sparkles size={19} strokeWidth={2.4} />
        </span>
        <span>
          <span className="block text-[15px] font-extrabold leading-none tracking-[-0.03em] text-white">
            SessionPilot
          </span>
          <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
            {t('Operations')}
          </span>
        </span>
      </Link>

      <nav className="mt-2 flex-1 space-y-1 px-3">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-bold transition',
                active
                  ? 'bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]'
                  : 'text-white/55 hover:bg-white/[0.05] hover:text-white',
              )}
            >
              <Icon
                size={17}
                strokeWidth={2.1}
                className={cn(active ? 'text-lime-300' : 'text-white/40 group-hover:text-white/70')}
              />
              <span className="flex-1">{t(item.labelKey)}</span>
              {item.href === '/inbox' && unread > 0 ? (
                <span className="grid min-w-5 place-items-center rounded-full bg-lime-400 px-1.5 py-0.5 text-[10px] font-extrabold text-ink-950">
                  {unread}
                </span>
              ) : null}
              {item.href === '/recovery' ? (
                <span className="size-1.5 rounded-full bg-lime-400/70" aria-hidden />
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mx-3 mb-3 rounded-2xl border border-white/[0.08] bg-white/[0.045] p-3.5">
        <div className="flex items-center gap-2">
          <span className="relative grid size-7 place-items-center rounded-full bg-lime-400/15">
            <Radio size={13} className="text-lime-300" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11.5px] font-extrabold text-white">{t('WhatsApp connected')}</p>
            <p className="truncate text-[10.5px] text-white/45">{me.tenant.whatsappPhone ?? t('Simulator')}</p>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-lime-300/80">
          <span className="size-1.5 rounded-full bg-lime-400" />{' '}
          {t('Live · {zone}', { zone: me.tenant.timezone.split('/')[1]?.replace(/_/g, ' ') ?? '' })}
        </div>
      </div>

      <div ref={userRef} className="relative border-t border-white/[0.08] p-3">
        <button
          type="button"
          onClick={() => setUserOpen((open) => !open)}
          className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-white/[0.05]"
        >
          <Avatar name={me.user.name} tone="lime" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-extrabold text-white">{me.user.name}</span>
            <span className="block truncate text-[10.5px] capitalize text-white/40">{me.user.role}</span>
          </span>
          <ChevronDown size={14} className="text-white/40" />
        </button>
        {userOpen ? (
          <div className="absolute bottom-[68px] left-3 right-3 overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-xl animate-rise">
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-600/50">
              {me.tenant.name}
            </div>
            <Link
              href="/settings"
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-bold text-ink-800 transition hover:bg-moss-50"
            >
              <SettingsIcon size={14} /> {t('Workspace settings')}
            </Link>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-bold text-red-600 transition hover:bg-red-50"
            >
              <LogOut size={14} /> {t('Sign out')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] bg-ink-950 lg:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-label={t('Close menu')}
          />
          <aside className="relative h-full w-[272px] bg-ink-950 shadow-2xl animate-rise">{sidebar}</aside>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-800 lg:hidden"
              aria-label={t('Open menu')}
            >
              <Menu size={17} />
            </button>

            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              <span className="text-[12.5px] font-extrabold text-ink-950">{me.tenant.name}</span>
              <span className="text-ink-600/30">/</span>
              <span className="text-[12.5px] font-semibold capitalize text-ink-600/70">
                {t(nav.find((item) => item.href === `/${pathname.split('/')[1]}`)?.labelKey ?? 'Overview')}
              </span>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <LanguageSwitcher className="hidden sm:inline-flex" onChange={persistLocale} />
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-ink-600 md:flex">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                {clockTime} · {me.tenant.timezone.split('/')[1]?.replace(/_/g, ' ')}
              </span>

              <div ref={notificationsRef} className="relative">
                <button
                  type="button"
                  onClick={openNotifications}
                  className="relative grid size-9 place-items-center rounded-xl border border-line bg-white text-ink-700 transition hover:bg-moss-50"
                  aria-label={t('Notifications')}
                >
                  <Bell size={16} />
                  {unreadNotifications > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-red-500 text-[9px] font-extrabold text-white ring-2 ring-paper">
                      {unreadNotifications}
                    </span>
                  ) : null}
                </button>
                {notificationsOpen ? (
                  <div className="absolute right-0 top-11 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-24px_rgba(10,28,23,0.35)] animate-rise">
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                      <p className="text-[12px] font-extrabold">{t('Notifications')}</p>
                      <Badge tone="lime">{t('{count} events', { count: notifications?.length ?? 0 })}</Badge>
                    </div>
                    <div className="max-h-[380px] overflow-y-auto p-1.5">
                      {(notifications ?? []).length === 0 ? (
                        <p className="px-3 py-6 text-center text-[12px] text-ink-600/60">{t("You're all caught up.")}</p>
                      ) : (
                        (notifications ?? []).map((item) => (
                          <div key={item.id} className="flex gap-2.5 rounded-xl px-2.5 py-2.5 hover:bg-moss-50">
                            <span
                              className={cn(
                                'mt-0.5 grid size-7 shrink-0 place-items-center rounded-full',
                                item.type === 'weather'
                                  ? 'bg-sky-100 text-sky-700'
                                  : item.type === 'confirmation'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-lime-400/30 text-ink-800',
                              )}
                            >
                              {item.type === 'weather' ? <CloudRain size={13} /> : <Zap size={13} />}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12px] font-extrabold leading-snug text-ink-950">{item.title}</p>
                              {item.body ? (
                                <p className="mt-0.5 text-[11.5px] leading-snug text-ink-600/70">{item.body}</p>
                              ) : null}
                              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-600/40">
                                {relative(item.createdAt, locale)}
                              </p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="flex items-center justify-center gap-1.5 border-t border-line px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-600/45">
                      <CheckCheck size={12} /> {t('Auto-marked as read')}
                    </div>
                  </div>
                ) : null}
              </div>

              <Link
                href="/calendar"
                className="hidden h-9 items-center gap-1.5 rounded-xl bg-ink-950 px-3.5 text-[12px] font-bold text-white transition hover:bg-ink-800 sm:flex"
              >
                <CalendarDays size={14} /> {t('Schedule')}
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        {nav.slice(0, 5).map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center gap-1 py-2.5 text-[9.5px] font-bold uppercase tracking-[0.08em]',
                active ? 'text-ink-950' : 'text-ink-600/55',
              )}
            >
              <span className={cn('grid size-8 place-items-center rounded-xl', active && 'bg-lime-300')}>
                <Icon size={16} strokeWidth={2.2} />
              </span>
              {item.href === '/inbox' ? t('Inbox') : t(item.labelKey)}
            </Link>
          );
        })}
      </nav>
      <div className="h-16 lg:hidden" />
    </div>
  );
}
