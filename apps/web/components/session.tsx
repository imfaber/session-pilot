'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import useSWR from 'swr';
import { usePathname, useRouter } from 'next/navigation';
import type { Me } from '@/lib/types';
import { ApiError } from '@/lib/api';
import { LOCALE_COOKIE } from '@/lib/i18n';
import { useI18n } from './locale';
import { Spinner } from './ui';

interface SessionValue {
  me: Me;
  mutate: () => Promise<Me | undefined>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, setLocale } = useI18n();
  const { data, error, mutate } = useSWR<Me>('/auth/me', {
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  });

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [error, pathname, router]);

  useEffect(() => {
    if (!data) return;
    const hasCookie = document.cookie.split('; ').some((item) => item.startsWith(`${LOCALE_COOKIE}=`));
    if (!hasCookie) setLocale(data.tenant.locale);
  }, [data, setLocale]);

  if (error && !(error instanceof ApiError && error.status === 401)) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="card max-w-sm p-8 text-center">
          <p className="text-sm font-extrabold">{t('Cannot reach the API')}</p>
          <p className="mt-1 text-[12.5px] text-ink-600/70">
            {t('Start the API on port 4000, then reload this page.')}
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.16em] text-ink-600/60">
          <Spinner /> {t('Loading workspace')}
        </div>
      </div>
    );
  }

  return <SessionContext.Provider value={{ me: data, mutate }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
