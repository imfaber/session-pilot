'use client';

import { money } from '@/lib/format';
import type { Summary } from '@/lib/types';
import { useI18n } from './locale';

export function RecoveryBars({
  data,
  currency,
}: {
  data: Summary['weeklyRecovery'];
  currency: string;
}) {
  const { locale, t } = useI18n();
  const max = Math.max(1, ...data.map((entry) => entry.filled));
  return (
    <div className="flex h-[168px] items-end gap-2 sm:gap-3">
      {data.map((entry, index) => {
        const height = entry.filled === 0 ? 3 : Math.max(10, (entry.filled / max) * 100);
        const isCurrent = index === data.length - 1;
        return (
          <div key={entry.weekStart} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
            <span className="text-[10px] font-extrabold text-ink-600/55 opacity-0 transition group-hover:opacity-100">
              {entry.filled > 0 ? money(entry.valueCents, currency, true, locale) : '—'}
            </span>
            <div className="relative flex w-full flex-1 items-end">
              <div
                className={
                  isCurrent
                    ? 'w-full rounded-t-[7px] bg-lime-400 ring-1 ring-inset ring-lime-500/40 transition-all duration-500'
                    : 'w-full rounded-t-[7px] bg-ink-950/[0.14] transition-all duration-500 group-hover:bg-ink-950/25'
                }
                style={{ height: `${height}%` }}
                title={t('{count} recovered · {value}', {
                  count: entry.filled,
                  value: money(entry.valueCents, currency, false, locale),
                })}
              />
              {entry.filled > 0 ? (
                <span className="absolute inset-x-0 bottom-1.5 text-center text-[10px] font-extrabold text-white mix-blend-difference">
                  {entry.filled}
                </span>
              ) : null}
            </div>
            <span
              className={
                isCurrent
                  ? 'text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-ink-950'
                  : 'text-[9.5px] font-bold uppercase tracking-[0.04em] text-ink-600/45'
              }
            >
              {entry.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Sparkline({
  values,
  className = '',
  tone = 'lime',
}: {
  values: number[];
  className?: string;
  tone?: 'lime' | 'dark';
}) {
  const width = 120;
  const height = 34;
  const max = Math.max(1, ...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - ((value - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={tone === 'lime' ? '#99df4c' : '#0a1c17'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Ring({
  value,
  label,
  sublabel,
}: {
  value: number;
  label: string;
  sublabel?: string;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, value)) / 100) * circumference;
  return (
    <div className="flex items-center gap-4">
      <div className="relative size-[88px]">
        <svg viewBox="0 0 88 88" className="-rotate-90">
          <circle cx="44" cy="44" r={radius} fill="none" stroke="rgba(10,28,23,0.08)" strokeWidth="9" />
          <circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="#99df4c"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-[17px] font-extrabold tracking-[-0.03em]">
          {Math.round(value)}%
        </span>
      </div>
      <div>
        <p className="text-[12.5px] font-extrabold text-ink-950">{label}</p>
        {sublabel ? <p className="mt-0.5 text-[11px] leading-snug text-ink-600/60">{sublabel}</p> : null}
      </div>
    </div>
  );
}
