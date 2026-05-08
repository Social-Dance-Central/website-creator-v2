export type JobStatus = "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

// eslint-disable-next-line @typescript-eslint/require-await
export async function updateJobStatus(
  _jobId: string,
  status: JobStatus,
  extra?: { error?: string; result?: Record<string, unknown> },
): Promise<void> {
  // Stub: In full implementation, updates the export_jobs table
  console.log(`[job-status] Job status → ${status}`, extra ?? "");
}
