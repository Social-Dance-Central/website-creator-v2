import { useState, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabase/client";

// =============================================================================
// Types
// =============================================================================

type ExportStatus = "idle" | "queued" | "generating" | "pushing" | "done" | "failed";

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
}

// =============================================================================
// Helper
// =============================================================================

const IN_PROGRESS_STATUSES: ExportStatus[] = ["queued", "generating", "pushing"];

function isInProgress(status: ExportStatus): boolean {
  return IN_PROGRESS_STATUSES.includes(status);
}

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
}

export function useExport(): UseExportResult {
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [result, setResult] = useState<ExportJobResult | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    setStatus(jobData.status);
    if (jobData.status === "done") {
      setResult(jobData.result);
      setError(null);
    } else if (jobData.status === "failed") {
      setError(jobData.error);
      setResult(null);
    }
  }, [jobData]);

  useEffect(() => {
    if (!jobError) return;
    const msg = jobError instanceof Error ? jobError.message : String(jobError);
    setError(msg);
    setStatus("failed");
  }, [jobError]);

  const startExport = useCallback(async (pageId: string, targetRepo?: string) => {
    setStatus("queued");
    setError(null);
    setResult(null);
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
  };
}
