export interface SectorPreset {
  id: string;
  resourceLabel: string;
  resourcePlural: string;
  sessionLabel: string;
  weatherLabel: string;
  weatherReason: string;
  emoji: string;
}

export interface Me {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    phone: string | null;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    sector: string;
    plan: string;
    timezone: string;
    currency: string;
    locale: 'en' | 'es';
    whatsappConnected: boolean;
    whatsappPhone: string | null;
    preset: SectorPreset;
  };
}

export interface Participant {
  id: string;
  studentId: string;
  name: string;
  phone: string | null;
  level: number | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'attended' | 'no_show';
  creditApplied: boolean;
  reminderSentAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface Lesson {
  id: string;
  title: string;
  kind: string;
  status: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  seatsTaken: number;
  openSeats: number;
  levelMin: number;
  levelMax: number;
  priceCents: number;
  cancellationReason: string | null;
  notes: string | null;
  coach: { id: string; name: string };
  resource: { id: string; name: string; indoor: boolean; surface: string | null } | null;
  participants: Participant[];
  averageLevel: number | null;
  balance?: {
    mean: number;
    spread: number;
    stdDev: number;
    balance: number;
    label: 'tight' | 'workable' | 'stretched';
    suggestion: string;
  };
}

export interface Kpis {
  recoveredSlots: number;
  recoveredValueCents: number;
  recoveryRate: number;
  avgMinutesToFill: number;
  confirmationRate: number;
  activeStudents: number;
  pendingConfirmations: number;
  lessonsToday: number;
  utilisation: number;
  adminMinutesSaved: number;
  creditsOutstanding: number;
  weatherClosures: number;
  messageUsage: { used: number; limit: number; percent: number };
}

export interface RecoveryOffer {
  id: string;
  campaignId: string;
  lessonId: string;
  studentId: string;
  studentName: string;
  studentLevel: number | null;
  creditBalance: number | null;
  rank: number;
  status: string;
  token: string;
  expiresAt: string | null;
  respondedAt: string | null;
  createdAt: string;
  phone?: string | null;
}

export interface RecoveryPipelineItem {
  id: string;
  status: string;
  reason: string;
  createdAt: string;
  candidateCount: number;
  lesson: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    priceCents: number;
    capacity: number;
    seatsTaken: number;
    status: string;
    resource: string | null;
  };
  originalStudent: { name: string; phone: string | null } | null;
  currentOffer: RecoveryOffer | null;
  offerHistory: RecoveryOffer[];
  secondsRemaining: number | null;
}

export interface Message {
  id: string;
  studentId: string | null;
  studentName: string | null;
  direction: 'outbound' | 'inbound';
  kind: string;
  body: string;
  payload: { buttons?: Array<{ id: string; title: string }>; templateParams?: string[] };
  templateName: string | null;
  status: string;
  readAt: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Summary {
  generatedAt: string;
  tenant: Me['tenant'] & {
    reminderHours: number;
    cancellationWindowHours: number;
    recoveryOfferTtlMinutes: number;
    autoRecovery: boolean;
  };
  user: { id: string };
  kpis: Kpis;
  today: Lesson[];
  recoveryPipeline: RecoveryPipelineItem[];
  weeklyRecovery: Array<{
    weekStart: string;
    label: string;
    filled: number;
    valueCents: number;
    total: number;
  }>;
  recentMessages: Message[];
  notifications: Notification[];
  weatherClosures: number;
  monthLabel: string;
}

export interface StudentSummary {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  level: number;
  levelSource: string;
  yearsPractice: number | null;
  weeklyFrequency: number | null;
  preferredDays: number[];
  preferredTimeStart: string | null;
  preferredTimeEnd: string | null;
  objectives: string | null;
  notes: string | null;
  status: string;
  creditBalance: number;
  attendanceRate: number;
  optInAt: string | null;
  optOutAt: string | null;
  consentSource: string | null;
  lastInboundAt: string | null;
  createdAt: string;
  initials: string;
  nextLessonAt?: string | null;
  upcomingCount?: number;
  waitlisted?: boolean;
}

export interface LedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
}

export interface FeedbackEntry {
  id: string;
  signal: 'too_easy' | 'appropriate' | 'too_advanced';
  scoreBefore: number;
  scoreAfter: number;
  source: string;
  lessonId: string | null;
  createdAt: string;
}

export interface StudentDetail extends StudentSummary {
  analytics: {
    attendedLast12: number;
    cancelledLast12: number;
    balanceSample: {
      mean: number;
      spread: number;
      stdDev: number;
      balance: number;
      label: 'tight' | 'workable' | 'stretched';
      suggestion: string;
    };
    creditsOutstanding: number;
  };
  ledger: LedgerEntry[];
  feedback: FeedbackEntry[];
  upcoming: Lesson[];
  past: Lesson[];
  waitlist: {
    id: string;
    preferredDays: number[];
    preferredTimeStart: string | null;
    preferredTimeEnd: string | null;
    levelMin: number;
    levelMax: number;
    notes: string | null;
  } | null;
  offers: Array<{
    id: string;
    status: string;
    createdAt: string;
    closedAt: string | null;
    lessonTitle: string;
    startsAt: string;
  }>;
}

export interface Conversation {
  id: string;
  fullName: string;
  phone: string;
  level: number;
  creditBalance: number;
  optIn: boolean;
  lastInboundAt: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastDirection: string | null;
  unread: number;
  hasActiveOffer: boolean;
  initials: string;
}

export interface RecoveryHistoryItem {
  id: string;
  status: string;
  reason: string;
  createdAt: string;
  closedAt: string | null;
  candidateCount: number;
  lessonTitle: string;
  startsAt: string;
  priceCents: number;
  recoveredStudent: string | null;
  originalStudent: string | null;
  minutesToFill: number | null;
}

export interface RecoveryMetrics {
  filled: number;
  total: number;
  valueCents: number;
  recoveryRate: number;
  avgMinutesToFill: number;
}

export interface TemplateInfo {
  name: string;
  category: string;
  description: string;
  bodyExample: string;
  buttons: string[];
}

export interface SettingsResponse {
  tenant: {
    id: string;
    name: string;
    slug: string;
    sector: string;
    timezone: string;
    currency: string;
    locale: 'en' | 'es';
    plan: string;
    reminderHours: number;
    cancellationWindowHours: number;
    recoveryOfferTtlMinutes: number;
    recoveryLevelTolerance: number;
    autoRecovery: boolean;
    whatsappPhoneNumberId: string | null;
    whatsappDisplayPhone: string | null;
    preset: SectorPreset;
  };
  whatsapp: {
    mode: string;
    connected: boolean;
    verifyToken: string;
    templates: TemplateInfo[];
  };
  usage: { plan: string; limit: number; outbound: number; inbound: number };
  team: Array<{ id: string; name: string; email: string; role: string; phone: string | null }>;
}

export interface WeatherPreview {
  lessons: Array<{
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    resource: string | null;
    participants: number;
    priceCents: number;
  }>;
  lessonCount: number;
  studentCount: number;
  creditsToIssue: number;
  valueAtRiskCents: number;
}

export interface WeatherClosure {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  resource: string | null;
  lessonsCancelled: number;
  studentsNotified: number;
  creditsIssued: number;
  createdBy: string | null;
  createdAt: string;
}
