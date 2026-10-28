import type PgBoss from "pg-boss";
export const DEAD_LETTER_QUEUE = "failed-jobs";

/**
 * Canonical pg-boss queue names.
 *
 * Queue names are a cross-service contract: the web service and one-off scripts
 * enqueue, the worker creates the queues and drains them. A typo in any one of
 * those literals creates a NEW queue that nothing drains — the job just sits
 * there forever — so every producer and consumer spells the name through here.
 */
export const QUEUES = {
  generateExport: "generate-export",
  pushToGitHub: "push-to-github",
  transcodeVideo: "transcode-video",
  generateImageVariants: "generate-image-variants",
} as const;

/** Union of every job queue this app uses (the dead-letter sink is separate). */
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const JOB_QUEUES = [
  QUEUES.generateExport,
  QUEUES.pushToGitHub,
  QUEUES.transcodeVideo,
  QUEUES.generateImageVariants,
] as const;

/**
 * The one policy definition, applied in TWO places (never redefined):
 *  - by every producer as SEND options ({@link queuePolicy}), and
 *  - by the worker onto the QUEUE ROW at boot ({@link queueRowPolicy}).
 *
 * VERIFIED against pg-boss 10.4.2: `insertJob` resolves each value as
 * `COALESCE(job option, queue row, sender's constructor default, built-in)`
 * (node_modules/pg-boss/src/plans.js `insertJob`; built-ins are 2 retries and a
 * 15-minute expiry). The queue row is therefore the floor for any producer that
 * forgets to pass options — the worker's constructor config is NOT, because it
 * only defaults jobs that the worker itself sends.
 */
const RETRY_LIMIT = 3;
const RETRY_DELAY_SECONDS = 60;
const EXPIRE_IN_SECONDS = 3600;
const RETENTION_DAYS = 7;

/** Send-side options are essential: worker constructor defaults cannot affect web enqueues. */
export function queuePolicy(queue: string): PgBoss.SendOptions {
  if (!(JOB_QUEUES as readonly string[]).includes(queue)) throw new Error(`Unknown job queue: ${queue}`);
  return { retryLimit: RETRY_LIMIT, retryDelay: RETRY_DELAY_SECONDS, retryBackoff: true, expireInSeconds: EXPIRE_IN_SECONDS,
    retentionDays: RETENTION_DAYS, deadLetter: DEAD_LETTER_QUEUE };
}

/**
 * `boss.insert()` rows for many same-queue jobs, carrying the send-side policy
 * (insert() takes no SendOptions). Shared by the web's enqueueMany and the
 * worker's publish-time variant self-heal.
 */
export function jobInserts(queue: QueueName, items: readonly object[]): PgBoss.JobInsert[] {
  const policy = queuePolicy(queue);
  return items.map((data) => ({
    name: queue,
    data,
    retryLimit: policy.retryLimit,
    retryDelay: policy.retryDelay,
    retryBackoff: policy.retryBackoff,
    expireInSeconds: policy.expireInSeconds,
    deadLetter: policy.deadLetter,
  }));
}

/**
 * The same policy shaped for `createQueue`/`updateQueue`, plus the one setting
 * that CANNOT be sent per job: `policy`.
 *
 * `push-to-github` runs under `short` = at most one QUEUED job per
 * `singletonKey`, enforced at INSERT with `ON CONFLICT DO NOTHING` (the unique
 * index `job_i1` is partial on `state = 'created' AND policy = 'short'`,
 * plans.js `createIndexJobPolicyShort`). That dedupes the hand-off when a
 * generate-export job is retried or expires mid-run and re-enqueues the same
 * push. `singleton` (one ACTIVE job per key) was rejected deliberately: it
 * enforces at activation time, so a same-key job waiting behind a long push
 * would make every fetch raise a unique violation and block the whole queue.
 *
 * GOTCHA: that index keys on `COALESCE(singleton_key, '')`, so on a `short`
 * queue every send WITHOUT a singletonKey collapses onto one slot and the
 * second one is silently dropped. Producers for `push-to-github` must always
 * pass `singletonKey`.
 *
 * GOTCHA: `createQueue`/`updateQueue` destructure `retentionMinutes` and
 * `expireInSeconds` off the raw options (manager.js) — they never see the
 * normalized `keepUntil`/`expireIn` that `retentionDays`/`expireInMinutes`
 * produce, so those spellings would be silently dropped to a NULL queue row.
 */
export function queueRowPolicy(queue: QueueName): PgBoss.Queue {
  if (!(JOB_QUEUES as readonly string[]).includes(queue)) throw new Error(`Unknown job queue: ${queue}`);
  return {
    name: queue,
    policy: queue === QUEUES.pushToGitHub ? "short" : "standard",
    retryLimit: RETRY_LIMIT,
    retryDelay: RETRY_DELAY_SECONDS,
    retryBackoff: true,
    expireInSeconds: EXPIRE_IN_SECONDS,
    retentionMinutes: RETENTION_DAYS * 24 * 60,
    deadLetter: DEAD_LETTER_QUEUE,
  };
}

/**
 * Row policy for the dead-letter SINK itself.
 *
 * The worker also `work()`s this queue (to mark exhausted jobs failed), so it must
 * carry an EXPLICIT policy like every other queue — otherwise `createQueue` leaves
 * `retryLimit` NULL and pg-boss falls back to its built-in default of 2, silently
 * diverging from this app's RETRY_LIMIT. It has NO `deadLetter` of its own: this is
 * the terminal sink and must never dead-letter onto itself.
 */
export function deadLetterQueueRowPolicy(): PgBoss.Queue {
  return {
    name: DEAD_LETTER_QUEUE,
    policy: "standard",
    retryLimit: RETRY_LIMIT,
    retryDelay: RETRY_DELAY_SECONDS,
    retryBackoff: true,
    expireInSeconds: EXPIRE_IN_SECONDS,
    retentionMinutes: RETENTION_DAYS * 24 * 60,
  };
}
