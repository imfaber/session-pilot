import { z } from 'zod';

export const INTENTS = [
  'confirm',
  'cancel',
  'accept_offer',
  'decline_offer',
  'wallet',
  'upcoming',
  'onboarding',
  'help',
  'unknown',
] as const;

export const intentResultSchema = z.object({
  intent: z.enum(INTENTS),
  confidence: z.number().min(0).max(1),
  lessonRef: z
    .object({
      title: z.string().optional(),
      date: z.string().optional(),
      time: z.string().optional(),
    })
    .optional(),
});

export type Intent = (typeof INTENTS)[number];
export type IntentResult = z.infer<typeof intentResultSchema>;
export type LessonRef = NonNullable<IntentResult['lessonRef']>;

const STATE_CHANGING: ReadonlySet<Intent> = new Set([
  'confirm',
  'cancel',
  'accept_offer',
  'decline_offer',
  'onboarding',
]);

const READ_ONLY: ReadonlySet<Intent> = new Set(['wallet', 'upcoming', 'help']);

/** Validate model output. Malformed or out-of-enum payloads return null. */
export function parseIntentResult(value: unknown): IntentResult | null {
  const parsed = intentResultSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Parse a raw JSON string (model output) into an IntentResult, or null. */
export function parseIntentsJson(raw: string): IntentResult | null {
  if (!raw.trim()) return null;
  try {
    return parseIntentResult(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function isActionable(result: IntentResult, minConfidence: number): boolean {
  return result.confidence >= minConfidence && result.intent !== 'unknown';
}

export function isStateChanging(intent: Intent): boolean {
  return STATE_CHANGING.has(intent);
}

export function isReadOnly(intent: Intent): boolean {
  return READ_ONLY.has(intent);
}
