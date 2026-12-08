export interface CancellationPolicyInput {
  startsAt: Date;
  now: Date;
  windowHours: number;
  creditApplied: boolean;
}

export interface CancellationOutcome {
  late: boolean;
  creditGranted: boolean;
  hoursBefore: number;
  reason: 'cancelled_on_time' | 'late_cancellation';
  message: string;
}

export function cancellationOutcome(input: CancellationPolicyInput): CancellationOutcome {
  const hoursBefore = (new Date(input.startsAt).getTime() - input.now.getTime()) / 3_600_000;
  const late = hoursBefore < input.windowHours;
  const creditGranted = !late && input.creditApplied;
  return {
    late,
    creditGranted,
    hoursBefore: Math.round(hoursBefore * 10) / 10,
    reason: late ? 'late_cancellation' : 'cancelled_on_time',
    message: late
      ? `Cancelled inside the ${input.windowHours}h window — the lesson credit is not refunded.`
      : creditGranted
        ? 'Cancelled on time — the lesson credit has been returned to the wallet.'
        : 'Cancelled on time.',
  };
}
