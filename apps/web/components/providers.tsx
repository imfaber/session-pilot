'use client';

import { SWRConfig } from 'swr';
import type { ReactNode } from 'react';
import { fetcher } from '@/lib/api';
import type { Locale } from '@/lib/i18n';
import { LocaleProvider } from './locale';
import { ToastProvider } from './toast';

export function Providers({
  initialLocale = 'en',
  children,
}: {
  initialLocale?: Locale;
  children: ReactNode;
}) {
  return (
    <SWRConfig
      value={{
        fetcher,
        revalidateOnFocus: true,
        revalidateOnReconnect: true,
        errorRetryCount: 1,
        keepPreviousData: true,
      }}
    >
      <LocaleProvider initialLocale={initialLocale}>
        <ToastProvider>{children}</ToastProvider>
      </LocaleProvider>
    </SWRConfig>
  );
}
