'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { LOCALE_COOKIE, LOCALES, normalizeLocale, translate, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/cn';

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(normalizeLocale(initialLocale));

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
    document.documentElement.lang = normalized;
    document.cookie = `${LOCALE_COOKIE}=${normalized}; path=/; max-age=31536000; samesite=lax`;
    try {
      window.localStorage.setItem(LOCALE_COOKIE, normalized);
    } catch {
      // storage can be unavailable in private mode
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  const value = useMemo<I18nValue>(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside LocaleProvider');
  return value;
}

export function LanguageSwitcher({
  tone = 'light',
  className,
  onChange,
}: {
  tone?: 'light' | 'dark';
  className?: string;
  onChange?: (locale: Locale) => void;
}) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      className={cn(
        'inline-flex rounded-xl border p-0.5',
        tone === 'dark' ? 'border-white/15 bg-white/[0.06]' : 'border-line bg-white',
        className,
      )}
      role="group"
      aria-label={t('Language')}
    >
      {LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => {
              setLocale(code);
              onChange?.(code);
            }}
            aria-pressed={active}
            className={cn(
              'rounded-[9px] px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.06em] transition',
              active
                ? tone === 'dark'
                  ? 'bg-lime-400 text-ink-950'
                  : 'bg-ink-950 text-white'
                : tone === 'dark'
                  ? 'text-white/60 hover:text-white'
                  : 'text-ink-600 hover:bg-moss-50',
            )}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}
