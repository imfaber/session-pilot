import { DateTime } from 'luxon';
import { localeTag, tr, type Locale } from '../i18n/messages';

export function zone(timezone: string): string {
  return DateTime.now().setZone(timezone).isValid ? timezone : 'UTC';
}

export function dayBounds(date: Date | string, timezone: string): { start: Date; end: Date } {
  const local = DateTime.fromJSDate(new Date(date), { zone: zone(timezone) });
  return {
    start: local.startOf('day').toUTC().toJSDate(),
    end: local.endOf('day').toUTC().toJSDate(),
  };
}

export function monthBounds(date: Date, timezone: string): { start: Date; end: Date } {
  const local = DateTime.fromJSDate(date, { zone: zone(timezone) });
  return {
    start: local.startOf('month').toUTC().toJSDate(),
    end: local.endOf('month').toUTC().toJSDate(),
  };
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function localMeta(date: Date | string, timezone: string, locale: Locale = 'en'): {
  isoDate: string;
  dayOfWeek: number;
  minutes: number;
  time: string;
  longDate: string;
} {
  const local = DateTime.fromJSDate(new Date(date), { zone: zone(timezone) }).setLocale(localeTag(locale));
  return {
    isoDate: local.toISODate() ?? '',
    dayOfWeek: local.weekday,
    minutes: local.hour * 60 + local.minute,
    time: local.toFormat('HH:mm'),
    longDate: local.toFormat('ccc d LLL'),
  };
}

export function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const [hours, minutes] = value.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() && new Date(bStart).getTime() < new Date(aEnd).getTime();
}

export function formatInZone(date: Date | string, timezone: string, format: string): string {
  return DateTime.fromJSDate(new Date(date), { zone: zone(timezone) }).toFormat(format);
}

export function relativeTime(date: Date | string, now: Date, locale: Locale = 'en'): string {
  const diff = new Date(date).getTime() - now.getTime();
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000);
  if (minutes < 1) return tr(locale, 'now');
  if (minutes < 60) return diff > 0 ? tr(locale, 'in {minutes}m', { minutes }) : tr(locale, '{minutes}m ago', { minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return diff > 0 ? tr(locale, 'in {hours}h', { hours }) : tr(locale, '{hours}h ago', { hours });
  const days = Math.round(hours / 24);
  return diff > 0 ? tr(locale, 'in {days}d', { days }) : tr(locale, '{days}d ago', { days });
}
