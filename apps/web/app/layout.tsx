import type { Metadata } from 'next';
import '@fontsource-variable/manrope';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'SessionPilot — AI operations for lessons',
  description:
    'WhatsApp-first lesson reminders, slot recovery, level calibration and weather closures for sports schools and studios.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
