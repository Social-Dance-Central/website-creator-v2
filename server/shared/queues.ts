/**
 * Canonical pg-boss queue names.
 *
 * Queue names are a cross-service contract: the web service enqueues, the
 * worker creates the queues (with their retry/expiry policy) and drains them,
 * and one-off scripts enqueue too. A typo in any one of those literals creates
 * a NEW queue that nothing drains — the job just sits there forever — so every
 * producer and consumer must spell the name through this module.
 *
 * The two `*-dlq` entries are dead-letter queues: pg-boss moves a job here once
 * it exhausts its retry limit (see `deadLetter` in server/worker/index.ts).
 * Nothing works them; they exist so exhausted jobs are inspectable instead of
 * being archived away silently.
 */
export const QUEUES = {
  generateExport: "generate-export",
  pushToGitHub: "push-to-github",
  transcodeVideo: "transcode-video",
  generateImageVariants: "generate-image-variants",
  generateExportDlq: "generate-export-dlq",
  pushToGitHubDlq: "push-to-github-dlq",
} as const;

/** Union of every queue name this app uses. */
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
