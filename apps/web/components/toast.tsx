'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useI18n } from './locale';

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastApi {
  push: (title: string, options?: { description?: string; tone?: ToastTone }) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

let sequence = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (title: string, options?: { description?: string; tone?: ToastTone }) => {
      const id = ++sequence;
      setItems((current) => [
        ...current.slice(-3),
        { id, title, description: options?.description, tone: options?.tone ?? 'info' },
      ]);
      setTimeout(() => remove(id), 4200);
    },
    [remove],
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, description) => push(title, { description, tone: 'success' }),
      error: (title, description) => push(title, { description, tone: 'error' }),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[90] flex w-[min(92vw,380px)] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-2xl border bg-ink-950 p-3.5 text-white shadow-[0_18px_50px_-20px_rgba(10,28,23,0.55)] animate-rise',
              item.tone === 'success' && 'border-lime-400/30',
              item.tone === 'error' && 'border-red-400/40',
              item.tone === 'info' && 'border-white/10',
            )}
          >
            <span
              className={cn(
                'mt-0.5 grid size-7 shrink-0 place-items-center rounded-full',
                item.tone === 'success' && 'bg-lime-400 text-ink-950',
                item.tone === 'error' && 'bg-red-500 text-white',
                item.tone === 'info' && 'bg-white/10 text-white',
              )}
            >
              {item.tone === 'success' ? (
                <CheckCircle2 size={16} />
              ) : item.tone === 'error' ? (
                <AlertTriangle size={15} />
              ) : (
                <Info size={15} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold leading-tight">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-[12px] leading-snug text-white/65">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => remove(item.id)}
              className="grid size-6 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
              aria-label={t('Dismiss')}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}
