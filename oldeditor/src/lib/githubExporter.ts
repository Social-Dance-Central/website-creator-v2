/**
 * GitHub Export Service
 *
 * Two-step flow using server-side caching:
 * 1. Call /api/generate-webapp → returns exportId (files cached on server)
 * 2. Call /api/github-push with exportId → server retrieves files from cache and pushes
 *
 * This avoids large payloads over HTTP by keeping files server-side between steps.
 */

import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase/externalClient";
import type { Page } from "@/types/page";
import type { BlogPost } from "@/types/blog";

/** Timeout for the generate-webapp step (3 minutes) */
const GENERATE_TIMEOUT_MS = 3 * 60 * 1000;

/** Timeout for the github-push step (5 minutes — blobs + tree can be slow) */
const PUSH_TIMEOUT_MS = 5 * 60 * 1000;

interface ExportToGitHubOptions {
  pageId: string;
  repoName: string;
  commitMessage?: string;
  onProgress?: (message: string) => void;
}

interface ExportResult {
  success: boolean;
  error?: string;
  commitUrl?: string;
}

interface GenerateWebappResponse {
  success: boolean;
  exportId: string;
  fileCount: number;
  mediaFileCount: number;
  errors?: string[];
}

/**
 * Fetch page data from Supabase
 */
async function fetchPageData(pageId: string): Promise<Page | null> {
  const { data, error } = await supabase
    .from("pages")
    .select("*")
    .eq("id", pageId)
    .single();

  if (error) {
    console.error("Failed to fetch page:", error);
    return null;
  }

  return data as unknown as Page;
}

/**
 * Fetch blog posts for a page
 */
async function fetchBlogData(pageId: string): Promise<BlogPost[]> {
  const { data, error } = await supabase
    .from("blog_posts")
    .select("*")
    .eq("page_id", pageId)
    .eq("published", true)
    .order("published_at", { ascending: false });

  if (error) {
    console.error("Failed to fetch blog posts:", error);
    return [];
  }

  return data as unknown as BlogPost[];
}

/**
 * Fetch with timeout using AbortController.
 * Throws a descriptive error on timeout instead of hanging.
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  stepName: string
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(
        `${stepName} timed out after ${Math.round(timeoutMs / 60000)} minutes. Your site may have too many images — try reducing media files.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Export website to GitHub repository
 *
 * Flow:
 * 1. Fetch page and blog data from Supabase
 * 2. Generate webapp files via /api/generate-webapp (returns exportId)
 * 3. Push to GitHub via /api/github-push (uses exportId to retrieve cached files)
 */
export async function exportToGitHub({
  pageId,
  repoName,
  commitMessage,
  onProgress
}: ExportToGitHubOptions): Promise<ExportResult> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      return { success: false, error: "You must be logged in" };
    }

    // Step 1: Fetch page and blog data
    onProgress?.("Fetching page data...");
    const pageData = await fetchPageData(pageId);
    if (!pageData) {
      return { success: false, error: "Page not found" };
    }

    const blogData = await fetchBlogData(pageId);

    // Step 2: Generate webapp files via local server (returns exportId, files stay on server)
    onProgress?.("Generating export files...");

    const generateResponse = await fetchWithTimeout(
      "/api/generate-webapp",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          pageData,
          blogData,
          mediaBaseUrl: SUPABASE_URL,
          supabaseUrl: SUPABASE_URL,
          supabaseAnonKey: SUPABASE_ANON_KEY,
          siteConfig: {
            canonicalUrl: pageData.canonical_url,
            favicon: pageData.favicon,
            ogImage: pageData.og_image,
          },
        }),
      },
      GENERATE_TIMEOUT_MS,
      "File generation"
    );

    if (!generateResponse.ok) {
      const errorText = await generateResponse.text();
      console.error("[exportToGitHub] /api/generate-webapp failed:", errorText);
      try {
        const errorJson = JSON.parse(errorText);
        return { success: false, error: errorJson.error || "Failed to generate files" };
      } catch {
        return { success: false, error: `Failed to generate files: ${errorText}` };
      }
    }

    const generated: GenerateWebappResponse = await generateResponse.json();

    if (!generated.success) {
      return { success: false, error: generated.errors?.join(", ") || "Generation failed" };
    }

    // Log any warnings
    if (generated.errors?.length) {
      console.warn("Generation warnings:", generated.errors);
    }

    const totalFiles = generated.fileCount + generated.mediaFileCount;
    onProgress?.(`Pushing ${totalFiles} files to GitHub...`);

    // Step 3: Push to GitHub via Express server (uses exportId to retrieve cached files)
    const pushResponse = await fetchWithTimeout(
      "/api/github-push",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          exportId: generated.exportId,
          repoName,
          branch: "main",
          commitMessage: commitMessage || `Update website - ${new Date().toLocaleString()}`,
          pageTitle: pageData.title,
        }),
      },
      PUSH_TIMEOUT_MS,
      "GitHub push"
    );

    if (!pushResponse.ok) {
      const error = await pushResponse.json().catch(() => ({}));
      return { success: false, error: error.error || "GitHub push failed" };
    }

    const pushResult = await pushResponse.json();

    if (!pushResult.success) {
      return { success: false, error: pushResult.error || "Push failed" };
    }

    onProgress?.("Successfully pushed to GitHub!");

    return {
      success: true,
      commitUrl: pushResult.commitUrl,
    };

  } catch (error) {
    console.error("GitHub export error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Export failed",
    };
  }
}
