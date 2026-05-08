/**
 * Website Export Client
 * Handles triggering full website backup exports via Express endpoint.
 */

import { supabase } from "@/lib/supabase/externalClient";
import JSZip from "jszip";
import type { Page } from "@/types/page";

interface ExportOptions {
  page: Page;
  blogPosts?: unknown[];
  childPages?: unknown[];
  includeMedia?: boolean;
  onProgress?: (message: string) => void;
}

interface ExportResult {
  success: boolean;
  error?: string;
}

interface GenerateResult {
  success: boolean;
  exportId?: string;
  fileCount?: number;
  error?: string;
}

interface ExportedFile {
  path: string;
  content: string;
  encoding: "utf8" | "base64";
}

interface ExportFilesResponse {
  success: boolean;
  files?: ExportedFile[];
  error?: string;
}

/**
 * Generates a full website export and downloads as a ZIP file.
 * Uses the Express /api/generate-webapp endpoint.
 */
export async function exportWebsiteToZip({
  page,
  blogPosts = [],
  childPages = [],
  includeMedia = true,
  onProgress
}: ExportOptions): Promise<ExportResult> {
  try {
    onProgress?.("Preparing export...");

    // Get current session for auth
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      return { success: false, error: "You must be logged in to export" };
    }

    onProgress?.("Generating website files...");

    // Call Express endpoint to generate files
    const response = await fetch("/api/generate-webapp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`
      },
      body: JSON.stringify({
        pageData: page,
        blogPosts,
        childPages,
        includeMedia
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { 
        success: false, 
        error: errorData.error || `Export failed: ${response.status}` 
      };
    }

    const result = await response.json() as GenerateResult;
    if (!result.success || !result.exportId) {
      return { success: false, error: result.error || "Failed to generate export" };
    }

    onProgress?.(`Generated ${result.fileCount} files, fetching for ZIP...`);

    // Retrieve actual generated files from the server cache
    const filesResponse = await fetch(`/api/export-files/${result.exportId}`, {
      headers: {
        "Authorization": `Bearer ${session.access_token}`
      }
    });

    const zip = new JSZip();

    if (filesResponse.ok) {
      const filesData = await filesResponse.json() as ExportFilesResponse;
      if (filesData.success && filesData.files) {
        for (const file of filesData.files) {
          if (file.encoding === "base64") {
            zip.file(file.path, file.content, { base64: true });
          } else {
            zip.file(file.path, file.content);
          }
        }
      }
    } else {
      // Fallback: include raw page data if file retrieval fails
      console.warn("Failed to fetch export files, falling back to JSON export");
      zip.file("page-data.json", JSON.stringify(page, null, 2));
      if (page.sections && Array.isArray(page.sections)) {
        zip.file("sections.json", JSON.stringify(page.sections, null, 2));
      }
    }

    // Always include supplementary data
    if (blogPosts.length > 0) {
      zip.file("data/blog-posts.json", JSON.stringify(blogPosts, null, 2));
    }
    if (childPages.length > 0) {
      zip.file("data/child-pages.json", JSON.stringify(childPages, null, 2));
    }

    onProgress?.("Creating download...");

    // Generate and download ZIP
    const blob = await zip.generateAsync({ type: "blob" });
    const filename = `${page.title || "website"}-backup-${new Date().toISOString().split("T")[0]}.zip`;
    
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onProgress?.("Export complete!");
    return { success: true };

  } catch (error) {
    console.error("Export error:", error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : "Export failed" 
    };
  }
}
