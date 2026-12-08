import { isLevelCompatible, levelMatchDistance } from './levels';
import { parseTimeToMinutes } from '../core/time';

export interface RecoveryCandidate {
  studentId: string;
  fullName: string;
  level: number;
  creditBalance: number;
  attendanceRate: number;
  preferredDays: number[];
  preferredTimeStart: string | null;
  preferredTimeEnd: string | null;
  waitlisted: boolean;
  lastOfferedAt: Date | null;
}

export interface RecoveryContext {
  lessonStart: Date;
  lessonEnd: Date;
  localDayOfWeek: number;
  localStartMinutes: number;
  lessonLevelMin: number;
  lessonLevelMax: number;
  tolerance: number;
  alreadyOfferedStudentIds: string[];
  busyStudentIds: string[];
}

export interface RankedCandidate extends RecoveryCandidate {
  score: number;
  onWaitlist: boolean;
}

function preferenceScore(candidate: RecoveryCandidate, context: RecoveryContext): number {
  if (candidate.preferredDays.length === 0) return 0.5;
  if (!candidate.preferredDays.includes(context.localDayOfWeek)) return 0;
  const start = parseTimeToMinutes(candidate.preferredTimeStart);
  const end = parseTimeToMinutes(candidate.preferredTimeEnd);
  if (start === null || end === null) return 1;
  return context.localStartMinutes >= start && context.localStartMinutes <= end ? 1 : 0.4;
}

export function eligibleCandidates(candidates: RecoveryCandidate[], context: RecoveryContext): RankedCandidate[] {
  const offered = new Set(context.alreadyOfferedStudentIds);
  const busy = new Set(context.busyStudentIds);
  const target = (context.lessonLevelMin + context.lessonLevelMax) / 2;

  return candidates
    .filter((candidate) => candidate.creditBalance >= 1)
    .filter((candidate) => !offered.has(candidate.studentId) && !busy.has(candidate.studentId))
    .filter((candidate) =>
      isLevelCompatible(candidate.level, context.lessonLevelMin, context.lessonLevelMax, context.tolerance),
    )
    .map((candidate) => {
      const levelDistance = levelMatchDistance(candidate.level, context.lessonLevelMin, context.lessonLevelMax);
      const preference = preferenceScore(candidate, context);
      const waitlistBoost = candidate.waitlisted ? 1.6 : 0;
      const score =
        waitlistBoost +
        preference * 1.2 +
        candidate.attendanceRate * 0.8 -
        levelDistance * 1.4 -
        Math.abs(candidate.level - target) * 0.2;
      return { ...candidate, score: Math.round(score * 1000) / 1000, onWaitlist: candidate.waitlisted };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.studentId.localeCompare(b.studentId);
    });
}
