export interface TenantRow {
  id: string;
  name: string;
  slug: string;
  sector: string;
  timezone: string;
  currency: string;
  locale: string;
  plan: string;
  reminder_hours: number;
  cancellation_window_hours: number;
  recovery_offer_ttl_minutes: number;
  recovery_level_tolerance: string | number;
  auto_recovery: boolean;
  whatsapp_phone_number_id: string | null;
  whatsapp_display_phone: string | null;
  whatsapp_verify_token: string | null;
  onboarded_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  full_name: string;
  phone_e164: string | null;
  role: string;
  password_hash: string;
  active: boolean;
  last_login_at: Date | null;
  created_at: Date;
}

export interface StudentRow {
  id: string;
  tenant_id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  level: string | number;
  level_source: string;
  years_practice: number | null;
  weekly_frequency: number | null;
  preferred_days: number[] | string;
  preferred_time_start: string | null;
  preferred_time_end: string | null;
  objectives: string | null;
  notes: string | null;
  status: string;
  credit_balance: number;
  attendance_rate: string | number;
  opt_in_at: Date | null;
  opt_out_at: Date | null;
  consent_source: string | null;
  last_inbound_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ResourceRow {
  id: string;
  tenant_id: string;
  name: string;
  kind: string;
  surface: string | null;
  indoor: boolean;
  capacity: number;
  active: boolean;
  sort_order: number;
  created_at: Date;
}

export interface LessonRow {
  id: string;
  tenant_id: string;
  coach_id: string;
  resource_id: string | null;
  weather_closure_id: string | null;
  series_id: string | null;
  title: string;
  kind: string;
  starts_at: Date;
  ends_at: Date;
  capacity: number;
  level_min: string | number;
  level_max: string | number;
  price_cents: number;
  status: string;
  cancellation_reason: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface WaitlistRow {
  id: string;
  tenant_id: string;
  student_id: string;
  preferred_days: number[] | string;
  preferred_time_start: string | null;
  preferred_time_end: string | null;
  level_min: string | number;
  level_max: string | number;
  notes: string | null;
  active: boolean;
  created_at: Date;
}

export interface ParticipantRow {
  id: string;
  tenant_id: string;
  lesson_id: string;
  student_id: string;
  status: string;
  credit_applied: boolean;
  reminder_sent_at: Date | null;
  confirmed_at: Date | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CampaignRow {
  id: string;
  tenant_id: string;
  lesson_id: string;
  vacated_participant_id: string | null;
  recovered_participant_id: string | null;
  status: string;
  reason: string;
  candidate_count: number;
  created_at: Date;
  closed_at: Date | null;
}

export interface OfferRow {
  id: string;
  tenant_id: string;
  campaign_id: string;
  lesson_id: string;
  student_id: string;
  rank: number;
  status: string;
  token: string;
  expires_at: Date | null;
  responded_at: Date | null;
  created_at: Date;
}

export interface MessageRow {
  id: string;
  tenant_id: string;
  student_id: string | null;
  user_id: string | null;
  direction: 'outbound' | 'inbound';
  channel: string;
  wa_message_id: string | null;
  kind: string;
  body: string;
  payload: Record<string, unknown>;
  template_name: string | null;
  status: string;
  error: string | null;
  read_at: Date | null;
  sent_at: Date | null;
  created_at: Date;
}

export interface JobRow {
  id: string;
  tenant_id: string | null;
  type: string;
  run_at: Date;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  max_attempts: number;
  dedupe_key: string | null;
  locked_at: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface WeatherClosureRow {
  id: string;
  tenant_id: string;
  resource_id: string | null;
  starts_at: Date;
  ends_at: Date;
  reason: string;
  lessons_cancelled: number;
  students_notified: number;
  credits_issued: number;
  created_by: string | null;
  created_at: Date;
}

export interface CreditLedgerRow {
  id: string;
  tenant_id: string;
  student_id: string;
  delta: number;
  balance_after: number;
  reason: string;
  reference_type: string | null;
  reference_id: string | null;
  created_by: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

export interface NotificationRow {
  id: string;
  tenant_id: string;
  user_id: string | null;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: Date | null;
  created_at: Date;
}

export interface LevelFeedbackRow {
  id: string;
  tenant_id: string;
  student_id: string;
  lesson_id: string | null;
  coach_id: string | null;
  signal: 'too_easy' | 'appropriate' | 'too_advanced';
  score_before: string | number;
  score_after: string | number;
  source: string;
  created_at: Date;
}

export interface WhatsappSessionRow {
  id: string;
  tenant_id: string;
  student_id: string;
  state: string;
  data: Record<string, unknown>;
  expires_at: Date | null;
  updated_at: Date;
}

export function parseJsonArray(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number).filter(Number.isFinite);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export const num = (value: string | number | null | undefined, fallback = 0): number => {
  if (value === null || value === undefined) return fallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
