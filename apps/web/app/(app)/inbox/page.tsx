'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import {
  ArrowLeft,
  CheckCheck,
  ChevronRight,
  MessageCircle,
  Send,
  Sparkles,
  UserRound,
  Wallet,
  Zap,
} from 'lucide-react';
import type { Conversation, Message } from '@/lib/types';
import { api } from '@/lib/api';
import { dateLong, relative, timeOf, titleCase } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSession } from '@/components/session';
import { useI18n } from '@/components/locale';
import { StudentDrawer } from '@/components/student-drawer';
import { Avatar, Badge, EmptyState, PageHeader, Skeleton, Spinner, TextInput } from '@/components/ui';
import { useToast } from '@/components/toast';

const quickMessages = [
  'How many credits do I have left?',
  'I need to cancel my next lesson',
  'Hi, I am new here. Can you place me in a group?',
  'What time is my lesson tomorrow?',
];

export default function InboxPage() {
  const { me } = useSession();
  const { locale, t } = useI18n();
  const toast = useToast();
  const timezone = me.tenant.timezone;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('list');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const conversations = useSWR<Conversation[]>('/conversations', { refreshInterval: 20_000 });
  const selected = useMemo(
    () => (conversations.data ?? []).find((conversation) => conversation.id === selectedId) ?? null,
    [conversations.data, selectedId],
  );
  const messages = useSWR<Message[]>(selectedId ? `/conversations/${selectedId}/messages` : null, {
    refreshInterval: 8_000,
  });

  useEffect(() => {
    if (!selectedId && conversations.data && conversations.data.length > 0) {
      setSelectedId(conversations.data[0].id);
    }
  }, [conversations.data, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    void api.post(`/conversations/${selectedId}/read`).catch(() => undefined);
    const timer = setTimeout(() => void conversations.mutate(), 400);
    return () => clearTimeout(timer);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.data?.length, selectedId]);

  const select = (id: string) => {
    setSelectedId(id);
    setMobilePane('chat');
  };

  const send = async (body: string, buttonId?: string) => {
    if (!selectedId) return;
    const value = body.trim();
    if (!value && !buttonId) return;
    setSending(true);
    setDraft('');
    try {
      await api.post('/simulator/inbound', {
        studentId: selectedId,
        body: value || undefined,
        buttonId,
      });
      await new Promise((resolve) => setTimeout(resolve, 450));
      await Promise.all([messages.mutate(), conversations.mutate()]);
    } catch (error) {
      toast.error(t('Could not deliver the simulated message'), error instanceof Error ? error.message : undefined);
    } finally {
      setSending(false);
    }
  };

  const totalUnread = (conversations.data ?? []).reduce((sum, conversation) => sum + conversation.unread, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t('WhatsApp operations')}
        title={t('Conversations')}
        description={t(
          'A live simulator of the WhatsApp inbox. Replies here follow the same routing as the Cloud API webhook: confirmations, cancellations, wallet checks and onboarding.',
        )}
        actions={
          <div className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-2 text-[11px] font-bold text-ink-700">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            {t('Simulator mode · {count} unread', { count: totalUnread })}
          </div>
        }
      />

      <div className="card grid h-[calc(100vh-220px)] min-h-[600px] overflow-hidden md:grid-cols-[320px_1fr]">
        <aside className={cn('flex min-h-0 flex-col border-r border-line', mobilePane === 'chat' && 'hidden md:flex')}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="text-[12.5px] font-extrabold">{t('Inbox')}</p>
              <p className="text-[10px] font-semibold text-ink-600/50">
                {t('{count} conversations', { count: conversations.data?.length ?? 0 })}
              </p>
            </div>
            <Badge tone="lime">{t('{count} new', { count: totalUnread })}</Badge>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {conversations.isLoading ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 8 }).map((_, index) => (
                  <Skeleton key={index} className="h-14" />
                ))}
              </div>
            ) : (conversations.data ?? []).length === 0 ? (
              <EmptyState icon={<MessageCircle size={18} />} title={t('No conversations yet')} />
            ) : (
              (conversations.data ?? []).map((conversation) => {
                const active = conversation.id === selectedId;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => select(conversation.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 border-b border-line/60 px-3.5 py-3 text-left transition',
                      active ? 'bg-lime-400/[0.14]' : 'hover:bg-moss-50/70',
                    )}
                  >
                    <Avatar name={conversation.fullName} size="md" tone={active ? 'dark' : 'default'} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[12px] font-extrabold text-ink-950">{conversation.fullName}</p>
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.06em] text-ink-600/40">
                          {conversation.lastMessageAt ? relative(conversation.lastMessageAt, locale) : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[10.5px] leading-snug text-ink-600/65">
                        {conversation.lastDirection === 'outbound' ? t('You: ') : ''}
                        {conversation.lastMessage ?? t('No messages yet')}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        {conversation.hasActiveOffer ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-amber-700">
                            <Zap size={8} /> {t('offer')}
                          </span>
                        ) : null}
                        {!conversation.optIn ? (
                          <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-red-600">
                            {t('no opt-in')}
                          </span>
                        ) : null}
                        {conversation.unread > 0 ? (
                          <span className="ml-auto grid min-w-4 place-items-center rounded-full bg-ink-950 px-1 py-0.5 text-[8.5px] font-extrabold text-white">
                            {conversation.unread}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <ChevronRight size={13} className="mt-3 shrink-0 text-ink-600/25 md:hidden" />
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className={cn('flex min-h-0 flex-col', mobilePane === 'list' && 'hidden md:flex')}>
          {!selected ? (
            <div className="grid h-full place-items-center">
              <EmptyState
                icon={<MessageCircle size={22} />}
                title={t('Select a conversation')}
                description={t('Choose a student on the left to view reminder buttons, replies and recovery offers.')}
              />
            </div>
          ) : (
            <>
              <header className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="grid size-8 place-items-center rounded-lg text-ink-700 transition hover:bg-moss-50 md:hidden"
                  aria-label={t('Back to conversations')}
                >
                  <ArrowLeft size={16} />
                </button>
                <Avatar name={selected.fullName} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-extrabold">{selected.fullName}</p>
                  <p className="text-[10px] font-semibold text-ink-600/55">
                    {selected.phone} ·{' '}
                    {t('{level} · {credits} credits', {
                      level: `L${selected.level.toFixed(2)}`,
                      credits: selected.creditBalance,
                    })}
                  </p>
                </div>
                <div className="hidden items-center gap-1.5 sm:flex">
                  <Badge tone={selected.optIn ? 'green' : 'red'}>
                    {selected.optIn ? t('Opted in') : t('No opt-in')}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => setOpenStudentId(selected.id)}
                    className="grid size-8 place-items-center rounded-lg border border-line bg-white text-ink-700 transition hover:bg-moss-50"
                    aria-label={t('Open student profile')}
                  >
                    <UserRound size={14} />
                  </button>
                </div>
              </header>

              <div className="whatsapp-wallpaper min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
                <div className="mx-auto max-w-[680px] space-y-2.5">
                  <div className="flex justify-center">
                    <span className="rounded-full bg-white/75 px-3 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-ink-600/55 backdrop-blur">
                      {t('{date} · simulated thread', { date: dateLong(new Date().toISOString(), timezone, locale) })}
                    </span>
                  </div>

                  {messages.isLoading ? (
                    <div className="flex justify-center py-8">
                      <Spinner />
                    </div>
                  ) : (messages.data ?? []).length === 0 ? (
                    <div className="flex justify-center py-8">
                      <span className="rounded-xl bg-white/80 px-4 py-3 text-center text-[11px] font-semibold text-ink-600/60">
                        {t('No messages yet. Send a simulated WhatsApp message to start the flow.')}
                      </span>
                    </div>
                  ) : (
                    (messages.data ?? []).map((message) => (
                      <ChatBubble
                        key={message.id}
                        message={message}
                        timezone={timezone}
                        onButton={(buttonId, title) => send(title, buttonId)}
                        disabled={sending}
                      />
                    ))
                  )}
                  <div ref={bottomRef} />
                </div>
              </div>

              <div className="border-t border-line bg-white px-3 py-2.5 sm:px-4">
                <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
                  {quickMessages.map((message) => (
                    <button
                      key={message}
                      type="button"
                      disabled={sending}
                      onClick={() => send(t(message))}
                      className="shrink-0 rounded-full border border-line bg-moss-50 px-2.5 py-1 text-[10px] font-bold text-ink-700 transition hover:border-ink-600/25 hover:bg-moss-100 disabled:opacity-50"
                    >
                      {t(message)}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send(draft);
                  }}
                  className="flex items-center gap-2"
                >
                  <TextInput
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={t('Type a WhatsApp reply as the student...')}
                    className="h-10"
                    disabled={sending}
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink-950 text-lime-300 transition hover:bg-ink-800 disabled:opacity-40"
                    aria-label={t('Send')}
                  >
                    {sending ? <Spinner className="size-4 text-lime-300" /> : <Send size={16} />}
                  </button>
                </form>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink-600/40">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles size={10} />{' '}
                    {t('Automatic intents: confirm · cancel · accept · wallet · onboarding')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Wallet size={10} /> {t('Credits update instantly')}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <StudentDrawer
        studentId={openStudentId}
        timezone={timezone}
        currency={me.tenant.currency}
        onClose={() => setOpenStudentId(null)}
        onChanged={() => void conversations.mutate()}
      />
    </div>
  );
}

function ChatBubble({
  message,
  timezone,
  onButton,
  disabled,
}: {
  message: Message;
  timezone: string;
  onButton: (buttonId: string, title: string) => void;
  disabled: boolean;
}) {
  const outbound = message.direction === 'outbound';
  const { locale, t } = useI18n();
  const buttons = message.payload?.buttons ?? [];
  return (
    <div className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[86%] rounded-2xl px-3 py-2 shadow-[0_1px_2px_rgba(10,28,23,0.08)] sm:max-w-[76%]',
          outbound
            ? 'rounded-br-md bg-[#d9fdd3] text-ink-950'
            : 'rounded-bl-md border border-black/[0.04] bg-white text-ink-950',
        )}
      >
        {message.kind === 'button' || message.kind === 'interactive' ? (
          <p className="mb-1 inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-ink-600/60">
            {t('button reply')}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap text-[12px] leading-relaxed">{message.body}</p>

        {buttons.length > 0 ? (
          <div className="mt-2 space-y-1">
            {buttons.map((button) => (
              <button
                key={button.id}
                type="button"
                disabled={disabled}
                onClick={() => onButton(button.id, button.title)}
                className={cn(
                  'flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition disabled:opacity-50',
                  outbound
                    ? 'border-emerald-700/15 bg-white/80 text-emerald-800 hover:bg-white'
                    : 'border-line bg-moss-50 text-ink-800 hover:bg-moss-100',
                )}
              >
                {button.title}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-1 flex items-center justify-end gap-1">
          {message.templateName ? (
            <span className="mr-auto rounded bg-black/[0.05] px-1 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-ink-600/50">
              {titleCase(message.templateName, locale)}
            </span>
          ) : null}
          <span className="text-[8.5px] font-semibold text-ink-600/45">
            {timeOf(message.createdAt, timezone)}
          </span>
          {outbound ? (
            <CheckCheck size={11} className={message.status === 'read' ? 'text-sky-500' : 'text-ink-600/40'} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
