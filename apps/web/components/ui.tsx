'use client';

import {
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { hasTranslation, translate, type Locale } from '@/lib/i18n';
import { useI18n } from './locale';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark' | 'lime';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-ink-950 text-white hover:bg-ink-800 active:bg-ink-900 shadow-[0_10px_24px_-16px_rgba(10,28,23,0.8)]',
  lime: 'bg-lime-400 text-ink-950 hover:bg-lime-300 active:bg-lime-500',
  secondary: 'border border-line bg-white text-ink-900 hover:border-ink-600/30 hover:bg-moss-50',
  ghost: 'text-ink-700 hover:bg-ink-950/[0.05]',
  danger: 'bg-red-600 text-white hover:bg-red-500',
  dark: 'border border-white/12 bg-white/[0.06] text-white hover:bg-white/[0.12]',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-2.5 text-[12px]',
  md: 'h-10 gap-2 rounded-xl px-3.5 text-[13px]',
  lg: 'h-11 gap-2 rounded-xl px-5 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center font-bold tracking-[-0.01em] transition disabled:cursor-not-allowed disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : null}
      {children}
    </button>
  );
}

const badgeTones = {
  neutral: 'bg-ink-950/[0.055] text-ink-700',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10',
  lime: 'bg-lime-400/25 text-ink-800 ring-1 ring-lime-500/25',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/10',
  red: 'bg-red-50 text-red-600 ring-1 ring-red-600/10',
  sky: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/10',
  violet: 'bg-violet-50 text-violet-700 ring-1 ring-violet-600/10',
  dark: 'bg-ink-950 text-white',
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em]',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 size={16} className={cn('animate-spin text-ink-600', className)} />;
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      {label ? <span className="label">{label}</span> : null}
      {children}
      {error ? <span className="mt-1 block text-[11px] font-semibold text-red-600">{error}</span> : null}
      {!error && hint ? <span className="mt-1 block text-[11px] text-ink-600/60">{hint}</span> : null}
    </label>
  );
}

export function TextInput({
  className,
  suffix,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { suffix?: ReactNode }) {
  const input = <input {...props} className={cn('input', suffix ? 'pr-12' : undefined, className)} />;
  if (!suffix) return input;
  return (
    <span className="relative block">
      {input}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-600/55">
        {suffix}
      </span>
    </span>
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn('input appearance-none pr-8', className)}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn('input h-auto min-h-[84px] resize-y py-2.5', className)} />;
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition disabled:opacity-50',
        checked ? 'border-ink-950 bg-ink-950' : 'border-line bg-moss-100',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full bg-white shadow transition',
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

export function Avatar({
  name,
  size = 'md',
  tone = 'default',
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'lime' | 'dark';
  className?: string;
}) {
  const letters = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-extrabold tracking-tight',
        size === 'sm' && 'size-7 text-[10px]',
        size === 'md' && 'size-9 text-[11px]',
        size === 'lg' && 'size-11 text-[13px]',
        tone === 'default' && 'bg-moss-100 text-ink-800',
        tone === 'lime' && 'bg-lime-300 text-ink-950',
        tone === 'dark' && 'bg-ink-950 text-lime-300',
        className,
      )}
    >
      {letters}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const id = useId();
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-6" aria-labelledby={id}>
      <button
        type="button"
        aria-label={t('Close dialog')}
        className="absolute inset-0 bg-ink-950/45 backdrop-blur-[3px] animate-fade"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={cn(
          'relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[26px] border border-line bg-white shadow-[0_30px_90px_-30px_rgba(10,28,23,0.5)] animate-rise sm:rounded-[26px]',
          width === 'sm' && 'sm:max-w-[440px]',
          width === 'md' && 'sm:max-w-[560px]',
          width === 'lg' && 'sm:max-w-[760px]',
          width === 'xl' && 'sm:max-w-[1040px]',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id={id} className="text-[17px] font-extrabold tracking-[-0.02em] text-ink-950">
              {title}
            </h2>
            {description ? <p className="mt-0.5 text-[12.5px] text-ink-600/70">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-ink-600 transition hover:bg-moss-50"
            aria-label={t('Close')}
          >
            <X size={15} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-line bg-moss-50/50 px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon ? (
        <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-moss-100 text-ink-700">{icon}</span>
      ) : null}
      <p className="text-sm font-extrabold text-ink-950">{title}</p>
      {description ? <p className="mt-1 max-w-[320px] text-[12.5px] leading-relaxed text-ink-600/70">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = 'dark',
  className,
}: {
  value: number;
  tone?: 'dark' | 'lime' | 'amber';
  className?: string;
}) {
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ink-950/[0.07]', className)}>
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-500',
          tone === 'dark' && 'bg-ink-950',
          tone === 'lime' && 'bg-lime-500',
          tone === 'amber' && 'bg-amber-500',
        )}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-ink-950/[0.06]', className)} />;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex rounded-xl border border-line bg-white p-0.5', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-[9px] px-3 py-1.5 text-[12px] font-bold transition',
            value === option.value ? 'bg-ink-950 text-white' : 'text-ink-600 hover:bg-moss-50',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="mt-2 max-w-[560px] text-[13px] leading-relaxed text-ink-600/75">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'confirmed':
    case 'attended':
    case 'filled':
      return 'green';
    case 'pending':
    case 'sent':
    case 'vacant':
      return 'amber';
    case 'cancelled':
    case 'exhausted':
    case 'no_show':
      return 'red';
    case 'completed':
    case 'recovered':
      return 'sky';
    case 'active':
      return 'lime';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: string, locale: Locale = 'en'): string {
  const key = `status.${status}`;
  if (hasTranslation(locale, key)) return translate(locale, key);
  if (locale === 'en') return status.replace(/_/g, ' ');
  return translate(locale, key, undefined) === key ? status.replace(/_/g, ' ') : translate(locale, key);
}
