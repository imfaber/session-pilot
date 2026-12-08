import type { Database } from '../db/database';
import type { Clock } from '../core/clock';
import type { JobRow, LessonRow, TenantRow } from '../db/rows';
import { AppError } from '../core/errors';
import type { LessonService } from '../services/lessons';
import type { MessageService } from '../services/messages';
import type { RecoveryService } from '../services/recovery';

export interface JobLogger {
  info: (obj: Record<string, unknown>, message?: string) => void;
  warn: (obj: Record<string, unknown>, message?: string) => void;
  error: (obj: Record<string, unknown>, message?: string) => void;
}

const silentLogger: JobLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export class JobScheduler {
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      messages: MessageService;
      lessons: LessonService;
      recovery: RecoveryService;
      logger?: JobLogger;
    },
  ) {}

  async tick(limit = 20): Promise<number> {
    if (this.ticking) return 0;
    this.ticking = true;
    try {
      const now = this.deps.clock.now();
      const claimed = await this.deps.db.transaction(async (tx) => {
        const result = await tx.query<JobRow>(
          `WITH due AS (
             SELECT id FROM jobs
             WHERE status='pending' AND run_at <= $1
             ORDER BY run_at ASC
             LIMIT $2
             FOR UPDATE SKIP LOCKED
           )
           UPDATE jobs j
           SET status='running', locked_at=$1, attempts=j.attempts+1, updated_at=now()
           FROM due
           WHERE j.id=due.id
           RETURNING j.*`,
          [now, limit],
        );
        return result.rows;
      });

      for (const job of claimed) {
        try {
          await this.handle(job);
          await this.deps.db.query(
            "UPDATE jobs SET status='done', last_error=NULL, updated_at=now() WHERE id=$1",
            [job.id],
          );
        } catch (error) {
          const appError = error instanceof AppError ? error : null;
          const permanent = appError ? appError.statusCode < 500 : false;
          const message = error instanceof Error ? error.message : 'Unknown job error';
          const exhausted = job.attempts >= job.max_attempts;
          if (permanent || exhausted) {
            await this.deps.db.query(
              "UPDATE jobs SET status=$1, last_error=$2, updated_at=now() WHERE id=$3",
              [permanent ? 'done' : 'failed', message.slice(0, 500), job.id],
            );
          } else {
            const retryAt = new Date(this.deps.clock.now().getTime() + Math.min(60_000, job.attempts * 5_000));
            await this.deps.db.query(
              "UPDATE jobs SET status='pending', last_error=$1, run_at=$2, updated_at=now() WHERE id=$3",
              [message.slice(0, 500), retryAt, job.id],
            );
          }
          (this.deps.logger ?? silentLogger).warn(
            { jobId: job.id, type: job.type, error: message, permanent },
            'Background job failed',
          );
        }
      }
      return claimed.length;
    } finally {
      this.ticking = false;
    }
  }

  private async handle(job: JobRow): Promise<void> {
    switch (job.type) {
      case 'message.send': {
        const messageId = String(job.payload.messageId ?? '');
        if (!messageId) return;
        await this.deps.messages.deliver(messageId);
        return;
      }
      case 'lesson.reminder': {
        const lessonId = String(job.payload.lessonId ?? '');
        const tenant = await this.tenantFor(job.tenant_id);
        if (!tenant || !lessonId) return;
        await this.deps.lessons.sendReminders(tenant, lessonId, null, false);
        return;
      }
      case 'lesson.complete': {
        const lessonId = String(job.payload.lessonId ?? '');
        const tenant = await this.tenantFor(job.tenant_id);
        if (!tenant || !lessonId) return;
        const lesson = await this.deps.db.query<LessonRow>(
          'SELECT * FROM lessons WHERE tenant_id=$1 AND id=$2',
          [tenant.id, lessonId],
        );
        if (!lesson.rows[0] || lesson.rows[0].status === 'cancelled') return;
        if (lesson.rows[0].status === 'completed') return;
        await this.deps.lessons.complete(tenant, lessonId, null);
        return;
      }
      case 'recovery.expire': {
        const offerId = String(job.payload.offerId ?? '');
        const tenant = await this.tenantFor(job.tenant_id);
        if (!tenant || !offerId) return;
        await this.deps.recovery.expireOffer(tenant, offerId);
        return;
      }
      default:
        (this.deps.logger ?? silentLogger).warn({ type: job.type }, 'Unknown job type');
    }
  }

  private async tenantFor(tenantId: string | null): Promise<TenantRow | null> {
    if (!tenantId) return null;
    const result = await this.deps.db.query<TenantRow>('SELECT * FROM tenants WHERE id=$1', [tenantId]);
    return result.rows[0] ?? null;
  }

  start(intervalMs = 1500): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick().catch((error) => {
        (this.deps.logger ?? silentLogger).error({ error }, 'Scheduler tick failed');
      });
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
