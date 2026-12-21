import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import '@fontsource-variable/manrope';
import './globals.css';
import { Providers } from '@/components/providers';
import { LOCALE_COOKIE, normalizeLocale } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'SessionPilot — AI operations for lessons',
  description:
    'WhatsApp-first lesson reminders, slot recovery, level calibration and weather closures for sports schools and studios.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const locale = normalizeLocale(store.get(LOCALE_COOKIE)?.value);
  return (
    <html lang={locale}>
      <body>
        <Providers initialLocale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
