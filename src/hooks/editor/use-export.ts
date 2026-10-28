import { useState, useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";
import { i18nextEditor } from "@/i18n/i18n";

// =============================================================================
// Types
// =============================================================================

type ExportStatus = "idle" | "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

interface ExportJobResult {
  commitUrl?: string;
  repoUrl?: string;
  commitSha?: string;
  fileCount?: number;
}

interface ExportJobResponse {
  id: string;
  status: ExportStatus;
  result: ExportJobResult | null;
  error: string | null;
  updated_at: string;
}

interface CreateExportResponse {
  jobId: string;
  /** Added by the current server; absent during old/new rolling overlap. */
  hasTargetRepo?: boolean;
}

// =============================================================================
// Helper
// =============================================================================

// `generated` is intermediate when a repo push follows; when no repo is
// targeted it is the terminal success state (handled in the hook below).
const IN_PROGRESS_STATUSES: ExportStatus[] = ["queued", "generating", "generated", "pushing"];

function isInProgress(status: ExportStatus): boolean {
  return IN_PROGRESS_STATUSES.includes(status);
}

export async function getAuthHeader(signal: AbortSignal): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = await awaitWithSignal(
    supabase.auth.getSession(),
    signal,
    i18nextEditor.t("Authentication timed out. Please try again."),
  );
  const token = data.session?.access_token;
  if (!token) throw new Error(i18nextEditor.t("Not authenticated"));
  return `Bearer ${token}`;
}

// =============================================================================
// Hook
// =============================================================================

export interface UseExportResult {
  startExport: (pageId: string, targetRepo?: string) => Promise<void>;
  status: ExportStatus;
  result: ExportJobResult | null;
  error: string | null;
  isExporting: boolean;
  jobId: string | null;
  isMonitoringPaused: boolean;
  checkAgain: () => void;
}

export function useExport(): UseExportResult {
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [result, setResult] = useState<ExportJobResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMonitoringPaused, setMonitoringPaused] = useState(false);
  const [monitoringStartedAt, setMonitoringStartedAt] = useState(0);
  // Whether the current export targets a GitHub repo. Without one, the backend
  // stops at `generated` and never advances to `pushing`/`done`.
  const hasTargetRepo = useRef(false);

  // Poll for job status while in-progress
  const { data: jobData, error: jobError, refetch } = useQuery({
    queryKey: ["export-job", jobId],
    queryFn: async ({ signal }): Promise<ExportJobResponse> => {
      if (!jobId) throw new Error(i18nextEditor.t("No job ID"));
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
      const authHeader = await getAuthHeader(deadline);
      const res = await fetch(`/api/v1/exports/${jobId}`, {
        headers: { Authorization: authHeader },
        signal: deadline,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }
      return res.json() as Promise<ExportJobResponse>;
    },
    enabled: jobId != null && isInProgress(status) && !isMonitoringPaused,
    retry: 2,
    retryDelay: attempt => Math.min(1000 * 2 ** attempt, 8000),
    refetchInterval: () => Math.min(2000 + Math.floor((Date.now() - monitoringStartedAt) / 30_000) * 2000, 15_000),
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!jobData) return;
    if (jobData.status === "done") {
      setStatus("done");
      setResult(jobData.result);
      setError(null);
    } else if (jobData.status === "failed") {
      setStatus("failed");
      setError(jobData.error);
      setResult(null);
    } else if (jobData.status === "generated" && !hasTargetRepo.current) {
      // No repo to push to — `generated` is terminal success.
      setStatus("done");
      setResult(jobData.result);
      setError(null);
    } else {
      setStatus(jobData.status);
    }
  }, [jobData]);

  useEffect(() => {
    if (!jobError) return;
    // A transient poll failure (token-refresh 401, the 15s fetch timeout, a brief
    // 503) must NOT stop monitoring: React Query keeps retrying and re-polling on
    // the refetch interval, and the 10-minute cap below remains the sole bound. If
    // we paused here, a job that reaches `done` moments later would never be
    // observed and the success toast would never fire (the reported "second
    // collaborator never sees Published" bug). Record the message for diagnostics
    // only; it self-clears on the next successful poll (`done`/`generated` reset it).
    const msg = jobError instanceof Error ? jobError.message : String(jobError);
    setError(msg);
  }, [jobError]);

  useEffect(() => {
    if (!jobId || !isInProgress(status) || isMonitoringPaused) return;
    const timer = setTimeout(() => {
      setMonitoringPaused(true);
      setError(i18nextEditor.t("Monitoring paused. Your publish may still be running; check again for its latest status."));
    }, Math.max(0, 10 * 60_000 - (Date.now() - monitoringStartedAt)));
    return () => { clearTimeout(timer); };
  }, [jobId, status, isMonitoringPaused, monitoringStartedAt]);

  const checkAgain = useCallback(() => {
    setMonitoringStartedAt(Date.now());
    setError(null);
    setMonitoringPaused(false);
    void refetch();
  }, [refetch]);

  const startExport = useCallback(async (pageId: string, targetRepo?: string) => {
    hasTargetRepo.current = Boolean(targetRepo);
    setMonitoringPaused(false);
    setMonitoringStartedAt(Date.now());
    setStatus("queued");
    setError(null);
    setResult(null);
    setJobId(null);

    try {
      const signal = AbortSignal.timeout(15_000);
      const authHeader = await getAuthHeader(signal);
      const res = await fetch("/api/v1/exports", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ pageId, targetRepo }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }

      const data = await res.json() as CreateExportResponse;
      if (typeof data.hasTargetRepo === "boolean") {
        hasTargetRepo.current = data.hasTargetRepo;
      }
      setJobId(data.jobId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("failed");
    }
  }, []);

  return {
    startExport,
    status,
    result,
    error,
    isExporting: isInProgress(status),
    jobId,
    isMonitoringPaused,
    checkAgain,
  };
}
