-- SessionPilot core schema.
-- Every operational table is tenant-scoped. PostgreSQL row locks are used for
-- slot claim concurrency (see recovery service).

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  sector text NOT NULL DEFAULT 'tennis',
  timezone text NOT NULL DEFAULT 'Europe/Rome',
  currency text NOT NULL DEFAULT 'EUR',
  plan text NOT NULL DEFAULT 'solo',
  reminder_hours integer NOT NULL DEFAULT 24,
  cancellation_window_hours integer NOT NULL DEFAULT 12,
  recovery_offer_ttl_minutes integer NOT NULL DEFAULT 15,
  recovery_level_tolerance numeric(3,2) NOT NULL DEFAULT 0.75,
  auto_recovery boolean NOT NULL DEFAULT true,
  whatsapp_phone_number_id text,
  whatsapp_display_phone text,
  whatsapp_verify_token text,
  onboarded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  phone_e164 text,
  role text NOT NULL DEFAULT 'coach' CHECK (role IN ('owner', 'admin', 'coach', 'staff')),
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS resources (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'court' CHECK (kind IN ('court', 'room', 'studio', 'field')),
  surface text,
  indoor boolean NOT NULL DEFAULT false,
  capacity integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS students (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone_e164 text NOT NULL,
  email text,
  level numeric(3,2) NOT NULL DEFAULT 3.00 CHECK (level >= 1 AND level <= 5),
  level_source text NOT NULL DEFAULT 'manual',
  years_practice integer,
  weekly_frequency integer,
  preferred_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_time_start text,
  preferred_time_end text,
  objectives text,
  notes text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  credit_balance integer NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  attendance_rate numeric(4,3) NOT NULL DEFAULT 0.900,
  opt_in_at timestamptz,
  opt_out_at timestamptz,
  consent_source text,
  last_inbound_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone_e164)
);

CREATE TABLE IF NOT EXISTS waitlist (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  preferred_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_time_start text,
  preferred_time_end text,
  level_min numeric(3,2) NOT NULL DEFAULT 1,
  level_max numeric(3,2) NOT NULL DEFAULT 5,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id)
);

CREATE TABLE IF NOT EXISTS weather_closures (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  resource_id uuid REFERENCES resources(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text NOT NULL,
  lessons_cancelled integer NOT NULL DEFAULT 0,
  students_notified integer NOT NULL DEFAULT 0,
  credits_issued integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lessons (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  coach_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  resource_id uuid REFERENCES resources(id) ON DELETE SET NULL,
  weather_closure_id uuid REFERENCES weather_closures(id) ON DELETE SET NULL,
  series_id uuid,
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'group' CHECK (kind IN ('individual', 'group', 'clinic')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  level_min numeric(3,2) NOT NULL DEFAULT 1,
  level_max numeric(3,2) NOT NULL DEFAULT 5,
  price_cents integer NOT NULL DEFAULT 3500 CHECK (price_cents >= 0),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'confirmed', 'vacant', 'recovered', 'completed', 'cancelled')),
  cancellation_reason text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (level_max >= level_min)
);

CREATE TABLE IF NOT EXISTS lesson_participants (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'cancelled', 'attended', 'no_show')),
  credit_applied boolean NOT NULL DEFAULT true,
  reminder_sent_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lesson_id, student_id)
);

CREATE TABLE IF NOT EXISTS recovery_campaigns (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  vacated_participant_id uuid REFERENCES lesson_participants(id) ON DELETE SET NULL,
  recovered_participant_id uuid REFERENCES lesson_participants(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'filled', 'exhausted', 'cancelled')),
  reason text NOT NULL DEFAULT 'cancellation',
  candidate_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE TABLE IF NOT EXISTS recovery_offers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES recovery_campaigns(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  rank integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'accepted', 'declined', 'expired', 'superseded')),
  token text NOT NULL UNIQUE,
  expires_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid REFERENCES students(id) ON DELETE SET NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  direction text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  channel text NOT NULL DEFAULT 'whatsapp',
  wa_message_id text,
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'buttons', 'template', 'system')),
  body text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  template_name text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'simulated', 'received')),
  error text,
  read_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_ledger (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  reason text NOT NULL,
  reference_type text,
  reference_id uuid,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  state text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id)
);

CREATE TABLE IF NOT EXISTS level_feedback (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  lesson_id uuid REFERENCES lessons(id) ON DELETE SET NULL,
  coach_id uuid REFERENCES users(id) ON DELETE SET NULL,
  signal text NOT NULL CHECK (signal IN ('too_easy', 'appropriate', 'too_advanced')),
  score_before numeric(3,2) NOT NULL,
  score_after numeric(3,2) NOT NULL,
  source text NOT NULL DEFAULT 'dashboard',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  type text NOT NULL,
  run_at timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'done', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  dedupe_key text UNIQUE,
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_students_tenant_status ON students(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_waitlist_tenant ON waitlist(tenant_id, active);
CREATE INDEX IF NOT EXISTS idx_lessons_tenant_start ON lessons(tenant_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_lessons_coach_start ON lessons(tenant_id, coach_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_participants_lesson ON lesson_participants(lesson_id, status);
CREATE INDEX IF NOT EXISTS idx_participants_student ON lesson_participants(student_id, status);
CREATE INDEX IF NOT EXISTS idx_campaigns_tenant_status ON recovery_campaigns(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_offers_campaign ON recovery_offers(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_offers_student ON recovery_offers(student_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_tenant_student_created ON messages(tenant_id, student_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_wa_id ON messages(wa_message_id) WHERE wa_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_student_created ON credit_ledger(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_due ON jobs(status, run_at);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_created ON notifications(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_weather_tenant_start ON weather_closures(tenant_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_feedback_student_created ON level_feedback(student_id, created_at DESC);
