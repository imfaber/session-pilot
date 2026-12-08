'use client';

import { SWRConfig } from 'swr';
import type { ReactNode } from 'react';
import { fetcher } from '@/lib/api';
import { ToastProvider } from './toast';

export function Providers({ children }: { children: ReactNode }) {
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
      <ToastProvider>{children}</ToastProvider>
    </SWRConfig>
  );
}
