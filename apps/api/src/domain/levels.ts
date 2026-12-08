export type LevelSignal = 'too_easy' | 'appropriate' | 'too_advanced';

export interface OnboardingInput {
  yearsPractice: number;
  weeklyFrequency: number;
  selfRating: number;
}

export interface LevelBalance {
  mean: number;
  spread: number;
  stdDev: number;
  balance: number;
  label: 'tight' | 'workable' | 'stretched';
  suggestion: string;
}

export const clampLevel = (value: number): number =>
  Math.round(Math.min(5, Math.max(1, value)) * 100) / 100;

/**
 * Normalizes a short conversational assessment into the 1.0–5.0 scale used by
 * the matching engine. Experience carries the most weight; self-rating anchors
 * the result and frequency acts as a commitment signal.
 */
export function computeOnboardingLevel(input: OnboardingInput): number {
  const years = Math.max(0, Math.min(30, input.yearsPractice));
  const frequency = Math.max(1, Math.min(7, input.weeklyFrequency));
  const self = Math.max(1, Math.min(5, input.selfRating));

  const experienceScore = Math.min(4.6, 1 + years * 0.2);
  const frequencyScore = Math.min(4.5, 1.4 + frequency * 0.38);
  const raw = experienceScore * 0.45 + self * 0.35 + frequencyScore * 0.2;
  return clampLevel(raw);
}

/**
 * Continuous calibration: a single survey answer nudges the score instead of
 * replacing it. Appropriate answers gently pull the student toward the level
 * of the group they just played in.
 */
export function applyLevelFeedback(params: {
  current: number;
  signal: LevelSignal;
  lessonTarget?: number;
}): number {
  const { current, signal, lessonTarget } = params;
  if (signal === 'too_easy') return clampLevel(current + 0.22);
  if (signal === 'too_advanced') return clampLevel(current - 0.2);
  if (typeof lessonTarget === 'number') {
    return clampLevel(current + (clampLevel(lessonTarget) - current) * 0.12);
  }
  return clampLevel(current);
}

export function levelBalance(levels: number[]): LevelBalance {
  if (levels.length === 0) {
    return {
      mean: 0,
      spread: 0,
      stdDev: 0,
      balance: 100,
      label: 'tight',
      suggestion: 'No players assigned yet.',
    };
  }
  const mean = levels.reduce((sum, value) => sum + value, 0) / levels.length;
  const variance = levels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / levels.length;
  const stdDev = Math.sqrt(variance);
  const spread = Math.max(...levels) - Math.min(...levels);
  const balance = Math.round(Math.max(0, Math.min(100, 100 - spread * 22 - stdDev * 12)));
  const label = spread <= 0.5 ? 'tight' : spread <= 1.1 ? 'workable' : 'stretched';
  const suggestion =
    label === 'tight'
      ? 'Group is well homogenized.'
      : label === 'workable'
        ? 'Slight spread. Pair the strongest and weakest players for drills.'
        : 'Large spread. Consider moving a player to a better-matched group.';
  return { mean: Math.round(mean * 100) / 100, spread, stdDev, balance, label, suggestion };
}

export function levelMatchDistance(studentLevel: number, lessonMin: number, lessonMax: number): number {
  if (studentLevel < lessonMin) return lessonMin - studentLevel;
  if (studentLevel > lessonMax) return studentLevel - lessonMax;
  return 0;
}

export function isLevelCompatible(
  studentLevel: number,
  lessonMin: number,
  lessonMax: number,
  tolerance: number,
): boolean {
  return levelMatchDistance(studentLevel, lessonMin, lessonMax) <= tolerance;
}
