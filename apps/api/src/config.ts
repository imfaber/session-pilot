import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../../.env')], quiet: true });

const boolean = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined ? fallback : value !== 'false' && value !== '0'));

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const optionalInt = z.preprocess(
  (value) =>
    value === undefined || typeof value !== 'string' || value.trim() === '' ? undefined : Number(value),
  z.number().int().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: optionalString,
  JWT_SECRET: z.string().default('session-pilot-local-development-secret-change-me'),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  // `auto` marks the session cookie Secure only when the request itself is
  // HTTPS (honouring X-Forwarded-Proto through `trustProxy`). This keeps the
  // cookie working for plain-HTTP deployments such as Docker Compose on a LAN
  // address, where browsers discard a Secure cookie and login loops.
  SESSION_COOKIE_SECURE: z.enum(['auto', 'always', 'never']).default('auto'),
  AUTO_MIGRATE: boolean(true),
  SCHEDULER: boolean(true),
  WHATSAPP_MODE: z.enum(['simulator', 'cloud']).default('simulator'),
  WHATSAPP_TOKEN: optionalString,
  WHATSAPP_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_VERIFY_TOKEN: z.string().default('session-pilot-verify'),
  WHATSAPP_APP_SECRET: optionalString,
  WHATSAPP_API_VERSION: z.string().default('v21.0'),
  // Natural-language WhatsApp intent classification (Gemini). Disabled by default.
  AI_INTENT_ENABLED: boolean(false),
  AI_INTENT_SHADOW: boolean(false),
  AI_PROVIDER: z.enum(['gemini']).default('gemini'),
  AI_MODEL: optionalString,
  AI_API_KEY: optionalString,
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  AI_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.75),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().positive().default(500),
  // Optional Gemini thinking budget. Omit to use the model default; 0 is not
  // accepted by newer models (e.g. gemini-3.5-flash-lite). -1 = dynamic.
  AI_THINKING_BUDGET: optionalInt,
  // First-boot bootstrap. Only runs when the database has no workspace yet and
  // an owner email + password are provided.
  BOOTSTRAP_WORKSPACE_NAME: z.string().default('SessionPilot Studio'),
  BOOTSTRAP_WORKSPACE_SLUG: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'BOOTSTRAP_WORKSPACE_SLUG must be lowercase letters, numbers and dashes')
    .default('studio'),
  BOOTSTRAP_SECTOR: z.enum(['tennis', 'padel', 'pilates', 'music', 'language']).default('tennis'),
  BOOTSTRAP_TIMEZONE: z.string().default('Europe/Rome'),
  BOOTSTRAP_CURRENCY: z.string().default('EUR'),
  BOOTSTRAP_OWNER_NAME: optionalString,
  BOOTSTRAP_OWNER_EMAIL: optionalString,
  BOOTSTRAP_OWNER_PASSWORD: optionalString,
});

export interface BootstrapConfig {
  workspaceName: string;
  workspaceSlug: string;
  sector: string;
  timezone: string;
  currency: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerPassword?: string;
}

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: string;
  logLevel: string;
  databaseUrl?: string;
  jwtSecret: string;
  webOrigin: string;
  sessionCookieSecure: 'auto' | 'always' | 'never';
  autoMigrate: boolean;
  scheduler: boolean;
  whatsappMode: 'simulator' | 'cloud';
  whatsappToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappVerifyToken: string;
  whatsappAppSecret?: string;
  whatsappApiVersion: string;
  aiIntentEnabled: boolean;
  aiIntentShadow: boolean;
  aiProvider: 'gemini';
  aiModel: string;
  aiApiKey?: string;
  aiTimeoutMs: number;
  aiMinConfidence: number;
  aiMaxInputChars: number;
  aiThinkingBudget?: number;
  bootstrap: BootstrapConfig;
};

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = envSchema.parse(process.env);
  const config: Config = {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    host: env.HOST,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    webOrigin: env.WEB_ORIGIN,
    sessionCookieSecure: env.SESSION_COOKIE_SECURE,
    autoMigrate: env.AUTO_MIGRATE,
    scheduler: env.SCHEDULER,
    whatsappMode: env.WHATSAPP_MODE,
    whatsappToken: env.WHATSAPP_TOKEN,
    whatsappPhoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    whatsappVerifyToken: env.WHATSAPP_VERIFY_TOKEN,
    whatsappAppSecret: env.WHATSAPP_APP_SECRET,
    whatsappApiVersion: env.WHATSAPP_API_VERSION,
    aiIntentEnabled: env.AI_INTENT_ENABLED,
    aiIntentShadow: env.AI_INTENT_SHADOW,
    aiProvider: env.AI_PROVIDER,
    aiModel: env.AI_MODEL ?? 'gemini-2.5-flash-lite',
    aiApiKey: env.AI_API_KEY,
    aiTimeoutMs: env.AI_TIMEOUT_MS,
    aiMinConfidence: env.AI_MIN_CONFIDENCE,
    aiMaxInputChars: env.AI_MAX_INPUT_CHARS,
    aiThinkingBudget: env.AI_THINKING_BUDGET,
    bootstrap: {
      workspaceName: env.BOOTSTRAP_WORKSPACE_NAME,
      workspaceSlug: env.BOOTSTRAP_WORKSPACE_SLUG,
      sector: env.BOOTSTRAP_SECTOR,
      timezone: env.BOOTSTRAP_TIMEZONE,
      currency: env.BOOTSTRAP_CURRENCY,
      ownerName: env.BOOTSTRAP_OWNER_NAME,
      ownerEmail: env.BOOTSTRAP_OWNER_EMAIL,
      ownerPassword: env.BOOTSTRAP_OWNER_PASSWORD,
    },
  };
  if (config.nodeEnv === 'production' && config.jwtSecret.startsWith('session-pilot-local')) {
    throw new Error('JWT_SECRET must be set to a strong secret in production');
  }
  if (config.whatsappMode === 'cloud' && (!config.whatsappToken || !config.whatsappPhoneNumberId)) {
    throw new Error('WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required when WHATSAPP_MODE=cloud');
  }
  if (config.aiIntentEnabled && (!env.AI_API_KEY || !env.AI_MODEL)) {
    throw new Error('AI_API_KEY and AI_MODEL are required when AI_INTENT_ENABLED=true');
  }
  return { ...config, ...overrides };
}
