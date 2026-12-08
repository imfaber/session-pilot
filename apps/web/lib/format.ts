import { DateTime } from 'luxon';

export function money(cents: number, currency = 'EUR', compact = false): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    maximumFractionDigits: compact ? 0 : cents % 100 === 0 ? 0 : 2,
    notation: compact ? 'compact' : 'standard',
  }).format(cents / 100);
}

export function dateLong(iso: string, timezone: string): string {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone).toFormat('ccc d LLL');
}

export function dateFull(iso: string, timezone: string): string {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone).toFormat('EEEE d LLLL');
}

export function timeOf(iso: string, timezone: string): string {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone).toFormat('HH:mm');
}

export function timeRange(start: string, end: string, timezone: string): string {
  return `${timeOf(start, timezone)}–${timeOf(end, timezone)}`;
}

export function dayKey(iso: string, timezone: string): string {
  return DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone).toISODate() ?? '';
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return '';
  const diff = DateTime.fromISO(iso).diffNow(['minutes', 'hours', 'days']).toObject();
  const minutes = Math.round(diff.minutes ?? 0);
  const hours = Math.round(diff.hours ?? 0);
  const days = Math.round(diff.days ?? 0);
  if (Math.abs(minutes) < 1) return 'now';
  if (Math.abs(minutes) < 60) return minutes > 0 ? `in ${minutes}m` : `${Math.abs(minutes)}m ago`;
  if (Math.abs(hours) < 24) return hours > 0 ? `in ${hours}h` : `${Math.abs(hours)}h ago`;
  return days > 0 ? `in ${days}d` : `${Math.abs(days)}d ago`;
}

export function clock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function levelColor(level: number): string {
  if (level < 2) return 'bg-sky-500';
  if (level < 3) return 'bg-emerald-500';
  if (level < 4) return 'bg-amber-500';
  return 'bg-violet-500';
}

export function percent(value: number): string {
  return `${Math.round(value)}%`;
}

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function startOfWeekIso(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).startOf('week').toISODate() ?? '';
}

export function toUtcIso(date: string, time: string, timezone: string): string {
  return DateTime.fromISO(`${date}T${time}`, { zone: timezone }).toUTC().toISO() ?? new Date().toISOString();
}
