import type PgBoss from "pg-boss";
export const DEAD_LETTER_QUEUE = "failed-jobs";
export const JOB_QUEUES = ["generate-export", "push-to-github", "transcode-video", "generate-image-variants"] as const;
/** Send-side options are essential: worker constructor defaults cannot affect web enqueues. */
export function queuePolicy(queue: string): PgBoss.SendOptions {
  if (!(JOB_QUEUES as readonly string[]).includes(queue)) throw new Error(`Unknown job queue: ${queue}`);
  return { retryLimit: 3, retryDelay: 60, retryBackoff: true, expireInSeconds: 3600,
    retentionDays: 7, deadLetter: DEAD_LETTER_QUEUE };
}
