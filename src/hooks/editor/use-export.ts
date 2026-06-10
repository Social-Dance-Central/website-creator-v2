import { useState, useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabase/client";

// =============================================================================
// Types
// =============================================================================

type ExportStatus = "idle" | "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

interface ExportJobResult {
  commitUrl?: string;
  repoUrl?: string;
  commitSha?: string;
  fileCount?: number;
  downloadUrl?: string;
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

// After this long in-progress, surface a "taking longer than expected" hint.
const SLOW_EXPORT_MS = 2 * 60_000;
// Hard cap: stop polling and show a timed-out state so the UI can't spin forever
// (the job may still finish in the background and can be re-checked).
const EXPORT_TIMEOUT_MS = 5 * 60_000;

async function getAuthHeader(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not authenticated");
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
  /** True once an in-progress export has run longer than expected (not failed). */
  isSlow: boolean;
}

export function useExport(): UseExportResult {
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [result, setResult] = useState<ExportJobResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSlow, setIsSlow] = useState(false);
  // Whether the current export targets a GitHub repo. Without one, the backend
  // stops at `generated` and never advances to `pushing`/`done`.
  const hasTargetRepo = useRef(false);
  // Wall-clock start of the current export, used for the slow/timeout caps.
  const startedAtRef = useRef<number | null>(null);

  // Poll for job status while in-progress
  const { data: jobData, error: jobError } = useQuery({
    queryKey: ["export-job", jobId],
    queryFn: async (): Promise<ExportJobResponse> => {
      if (!jobId) throw new Error("No job ID");
      const authHeader = await getAuthHeader();
      const res = await fetch(`/api/v1/exports/${jobId}`, {
        headers: { Authorization: authHeader },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }
      return res.json() as Promise<ExportJobResponse>;
    },
    enabled: jobId != null && isInProgress(status),
    refetchInterval: 2000,
  });

  useEffect(() => {
    if (!jobData) return;
    if (jobData.status === "done") {
      setStatus("done");
      setResult(jobData.result);
      setError(null);
      setIsSlow(false);
    } else if (jobData.status === "failed") {
      setStatus("failed");
      setError(jobData.error);
      setResult(null);
      setIsSlow(false);
    } else if (jobData.status === "generated" && !hasTargetRepo.current) {
      // No repo to push to — `generated` is terminal success.
      setStatus("done");
      setResult(jobData.result);
      setError(null);
      setIsSlow(false);
    } else {
      // Still in progress — enforce the slow hint and the hard timeout cap so
      // the UI can't spin "publishing" indefinitely.
      const startedAt = startedAtRef.current;
      const elapsed = startedAt != null ? Date.now() - startedAt : 0;
      if (elapsed > EXPORT_TIMEOUT_MS) {
        setStatus("failed");
        setError(
          "Export timed out after 5 minutes. It may still finish in the background — try again shortly.",
        );
        setResult(null);
        setIsSlow(false);
        return;
      }
      setIsSlow(elapsed > SLOW_EXPORT_MS);
      setStatus(jobData.status);
    }
  }, [jobData]);

  useEffect(() => {
    if (!jobError) return;
    const msg = jobError instanceof Error ? jobError.message : String(jobError);
    setError(msg);
    setStatus("failed");
  }, [jobError]);

  const startExport = useCallback(async (pageId: string, targetRepo?: string) => {
    hasTargetRepo.current = Boolean(targetRepo);
    startedAtRef.current = Date.now();
    setStatus("queued");
    setError(null);
    setResult(null);
    setIsSlow(false);
    setJobId(null);

    try {
      const authHeader = await getAuthHeader();
      const res = await fetch("/api/v1/exports", {
        method: "POST",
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
    isSlow,
  };
}
