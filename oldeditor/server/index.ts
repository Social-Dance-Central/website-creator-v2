/**
 * @file server/index.ts
 * @description Unified Express server for both development and production.
 * 
 * Development: Uses Vite middleware for HMR
 * Production: Serves static files from dist/
 * 
 * API routes work identically in both environments.
 */

import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { generateWebapp } from "./lib/webapp-generator.js";
import { pushToGitHub } from "./lib/github-push.js";
import { readFileSync } from "node:fs";
import { storeExport, getExport, deleteExport, getCacheStats } from "./lib/export-cache.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY, isUsingFallbackSupabase, RESEND_FROM_EMAIL } from "./config/env.js";
import { isDiskFile } from "./types.js";
import type { GenerateWebappInput, OutputFile } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 8080;
const isDev = process.env.NODE_ENV !== "production";

// Supabase client for JWT validation
if (isUsingFallbackSupabase) {
  console.warn('⚠️ Using fallback Supabase URL. Set VITE_SUPABASE_URL for production.');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Extend Express Request to include user
interface AuthenticatedRequest extends Request {
  user?: { id: string; email?: string };
}

/**
 * Authentication middleware - validates Supabase JWT tokens
 * Protects sensitive API endpoints from unauthorized access
 */
async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized: Missing or invalid authorization header" });
    return;
  }
  
  const token = authHeader.split(" ")[1];
  
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    
    if (error || !user) {
      console.warn("[auth] Token validation failed:", error?.message || "No user");
      res.status(401).json({ error: "Unauthorized: Invalid token" });
      return;
    }
    
    // Attach user to request for downstream handlers
    req.user = { id: user.id, email: user.email };
    console.log(`[auth] Authenticated user: ${user.email || user.id}`);
    next();
  } catch (err) {
    console.error("[auth] Token validation error:", err);
    res.status(401).json({ error: "Unauthorized: Token validation failed" });
  }
}

// Parse JSON with generous limit for page data
app.use(express.json({ limit: "50mb" }));

/**
 * RSS threshold above which we restart the process after a large export.
 *
 * Even with an empty V8 heap after global.gc(), V8 keeps reserved pages
 * mapped to the process on Linux — observed heap 27MB, RSS 2.5GB after a
 * big push. The only way to get RSS back to baseline is a restart.
 * Railway automatically restarts the container on process.exit, which
 * takes ~5-10s and only affects the single admin doing the export.
 */
const RESTART_RSS_THRESHOLD_BYTES = 500 * 1024 * 1024;

/**
 * Clean up after a large export operation.
 *
 * Two-step strategy: (1) force a GC to prove the heap is actually empty
 * (logs heap before/after so we can tell a leak from V8 page retention),
 * then (2) if RSS is still above RESTART_RSS_THRESHOLD_BYTES, schedule a
 * process restart so Railway recycles the container and RSS returns to
 * baseline. GC requires --expose-gc (set in npm start); safe no-op
 * otherwise so local dev and tests aren't affected.
 */
function cleanupAfterExport(label: string): void {
  const before = process.memoryUsage();
  const gc = (globalThis as { gc?: () => void }).gc;
  let after = before;
  if (typeof gc === "function") {
    gc();
    after = process.memoryUsage();
    console.log(
      `[cleanup:${label}] GC: rss ${(before.rss / 1024 / 1024).toFixed(0)}MB → ${(after.rss / 1024 / 1024).toFixed(0)}MB, ` +
      `heap ${(before.heapUsed / 1024 / 1024).toFixed(0)}MB → ${(after.heapUsed / 1024 / 1024).toFixed(0)}MB`
    );
  } else {
    console.log(
      `[cleanup:${label}] GC unavailable (--expose-gc not set). RSS ${(before.rss / 1024 / 1024).toFixed(0)}MB`
    );
  }

  // V8 holds reserved pages even when the heap is nearly empty. If RSS is
  // still high, only a process restart will return memory to the OS.
  // Delay long enough for the response to flush and logs to ship.
  if (after.rss > RESTART_RSS_THRESHOLD_BYTES && process.env.NODE_ENV === "production") {
    console.log(
      `[cleanup:${label}] RSS ${(after.rss / 1024 / 1024).toFixed(0)}MB > ${(RESTART_RSS_THRESHOLD_BYTES / 1024 / 1024).toFixed(0)}MB — restarting process`
    );
    setTimeout(() => {
      console.log(`[cleanup:${label}] process.exit(1) — forcing Railway restart`);
      process.exit(1);
    }, 1500).unref();
  }
}

// =============================================================================
// API Routes (identical in dev and prod)
// =============================================================================

/**
 * POST /api/generate-webapp
 * Generates webapp files from page data and stores them in cache.
 * Returns an exportId that can be used with /api/github-push.
 * 
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/generate-webapp", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    console.log("[api] POST /api/generate-webapp");
    const input = req.body as GenerateWebappInput;
    console.log(`[api] Page title: ${(input.pageData as { title?: string })?.title || "unknown"}`);
    
    const exportId = randomUUID();
    const result = await generateWebapp(input, exportId);

    if (result.success && result.files) {
      // Store text files in manifest, media already on disk
      storeExport(exportId, {
        files: result.files,
        mediaFiles: result.mediaFiles || [],
      });
      
      console.log(`[api] Stored export ${exportId}: ${result.files.length} files, ${result.mediaFiles?.length || 0} media files`);
      
      res.json({
        success: true,
        exportId,
        fileCount: result.files.length,
        mediaFileCount: result.mediaFiles?.length || 0,
        errors: result.errors, // Pass through any warnings
      });
    } else {
      res.status(500).json(result);
    }
  } catch (err) {
    console.error("[api/generate-webapp] Error:", err);
    res.status(500).json({ 
      success: false, 
      error: err instanceof Error ? err.message : String(err) 
    });
  }
});

interface GitHubPushRequest {
  exportId: string;
  repoName: string;
  branch?: string;
  commitMessage?: string;
  pageTitle?: string;
}

/**
 * POST /api/github-push
 * Retrieves files from cache by exportId and pushes to GitHub.
 * 
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/github-push", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    console.log("[api] POST /api/github-push");
    const { exportId, repoName, branch, commitMessage, pageTitle } = req.body as GitHubPushRequest;
    
    if (!exportId) {
      return res.status(400).json({ 
        success: false, 
        error: "Missing exportId. Call /api/generate-webapp first." 
      });
    }
    
    // Retrieve files from cache
    const cached = getExport(exportId);
    if (!cached) {
      return res.status(404).json({ 
        success: false, 
        error: "Export not found or expired. Please generate again." 
      });
    }
    
    // Combine files and push
    const allFiles = [...cached.files, ...cached.mediaFiles];
    console.log(`[api] Pushing ${allFiles.length} files to ${repoName}`);
    
    const result = await pushToGitHub({
      files: allFiles,
      repoName,
      branch,
      commitMessage,
      pageTitle,
    });
    
    // Clean up cache after successful push
    if (result.success) {
      deleteExport(exportId);
    }

    res.status(result.success ? 200 : 500).json(result);
    cleanupAfterExport("github-push");
  } catch (err) {
    console.error("[api/github-push] Error:", err);
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : String(err)
    });
    cleanupAfterExport("github-push:err");
  }
});

/**
 * GET /api/health
 * Health check endpoint
 */
app.get("/api/health", (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: "ok",
    mode: isDev ? "development" : "production",
    timestamp: new Date().toISOString(),
    memory: {
      rss: `${(mem.rss / 1024 / 1024).toFixed(1)}MB`,
      heapUsed: `${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB`,
      heapTotal: `${(mem.heapTotal / 1024 / 1024).toFixed(1)}MB`,
      external: `${(mem.external / 1024 / 1024).toFixed(1)}MB`,
    },
    exportCache: getCacheStats(),
  });
});

/**
 * GET /api/export-files/:exportId
 * Retrieves cached export files for ZIP download.
 *
 * PROTECTED: Requires valid Supabase JWT token
 */
app.get("/api/export-files/:exportId", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const exportId = req.params.exportId as string;

    const cached = getExport(exportId);
    if (!cached) {
      return res.status(404).json({
        success: false,
        error: "Export not found or expired. Please generate again."
      });
    }

    const allFiles: OutputFile[] = [...cached.files, ...cached.mediaFiles];
    console.log(`[api] Streaming ${allFiles.length} export files for ${exportId}`);

    // Stream files one at a time to avoid loading all media into RAM
    res.setHeader("Content-Type", "application/json");
    res.write('{"success":true,"files":[');
    for (let i = 0; i < allFiles.length; i++) {
      const file = allFiles[i];
      let content: string;
      let encoding: string;
      if (isDiskFile(file)) {
        const raw = readFileSync(file.diskPath);
        content = raw.toString("base64");
        encoding = "base64";
      } else {
        content = file.content;
        encoding = file.encoding;
      }
      if (i > 0) res.write(",");
      res.write(JSON.stringify({ path: file.path, content, encoding }));
    }
    res.write("]}");
    res.end();
  } catch (err) {
    console.error("[api/export-files] Error:", err);
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : String(err)
    });
  }
});

/**
 * POST /api/check-repo
 * Checks if a GitHub repository exists using the GitHub App installation token.
 * 
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/check-repo", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { repoName } = req.body as { repoName: string };
    
    if (!repoName) {
      return res.status(400).json({ error: "Missing repoName" });
    }
    
    // Import GitHub auth utilities
    const { getInstallationAccessToken, getInstallationOwner } = await import("./lib/github-auth.js");
    
    const appId = process.env.GITHUB_APP_ID;
    const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
    const installationId = process.env.GITHUB_APP_INSTALLATION_ID;
    
    if (!appId || !privateKey || !installationId) {
      console.warn("[api/check-repo] GitHub App credentials not configured");
      return res.json({ exists: false, error: "GitHub not configured" });
    }
    
    // Get installation token
    const token = await getInstallationAccessToken(appId, privateKey, installationId);
    const owner = await getInstallationOwner(token);
    
    // Check if repo exists
    const response = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "SocialDanceCentral-Export",
      },
    });
    
    const exists = response.ok;
    console.log(`[api/check-repo] ${owner}/${repoName} exists: ${exists}`);
    
    res.json({ exists, owner });
  } catch (err) {
    console.error("[api/check-repo] Error:", err);
    res.json({ exists: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// =============================================================================
// R2 Media Upload (presigned URLs for direct browser → R2 upload)
// =============================================================================

/**
 * POST /api/upload-url
 * Generates a presigned PUT URL for direct browser upload to R2.
 * Returns { uploadUrl, publicUrl, key }
 *
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/upload-url", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { pageId, filename, contentType } = req.body as {
      pageId: string;
      filename: string;
      contentType: string;
    };

    if (!pageId || !filename || !contentType) {
      return res.status(400).json({ error: "Missing pageId, filename, or contentType" });
    }

    const { isR2Available, generateUploadUrl } = await import("./lib/r2.js");
    if (!isR2Available()) {
      return res.status(503).json({ error: "R2 storage not configured" });
    }

    const result = await generateUploadUrl(pageId, filename, contentType);
    console.log(`[api/upload-url] Generated presigned URL for ${result.key}`);
    res.json(result);
  } catch (err) {
    console.error("[api/upload-url] Error:", err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/delete-media
 * Deletes media files from R2 by key.
 *
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/delete-media", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { keys } = req.body as { keys: string[] };

    if (!keys || !Array.isArray(keys) || keys.length === 0) {
      return res.status(400).json({ error: "Missing or empty keys array" });
    }

    const { isR2Available, deleteObjects } = await import("./lib/r2.js");
    if (!isR2Available()) {
      return res.status(503).json({ error: "R2 storage not configured" });
    }

    const deleted = await deleteObjects(keys);
    console.log(`[api/delete-media] Deleted ${deleted} files`);
    res.json({ success: true, deleted });
  } catch (err) {
    console.error("[api/delete-media] Error:", err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/cleanup-page-media
 * Deletes all media for a page (used when page is deleted).
 *
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/cleanup-page-media", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { pageId } = req.body as { pageId: string };

    if (!pageId) {
      return res.status(400).json({ error: "Missing pageId" });
    }

    const { isR2Available, deletePrefix } = await import("./lib/r2.js");
    if (!isR2Available()) {
      return res.json({ success: true, message: "R2 not configured, nothing to delete" });
    }

    const deleted = await deletePrefix(`pages/${pageId}/`);
    console.log(`[api/cleanup-page-media] Deleted ${deleted} files for page ${pageId}`);
    res.json({ success: true, deleted });
  } catch (err) {
    console.error("[api/cleanup-page-media] Error:", err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/migrate-media-to-r2
 * Migrates all Supabase Storage images for a page to R2.
 * Downloads from Supabase, uploads to R2, returns URL mapping.
 * The client is responsible for updating page data with new URLs.
 *
 * PROTECTED: Requires valid Supabase JWT token
 */
app.post("/api/migrate-media-to-r2", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { pageId, imageUrls } = req.body as {
      pageId: string;
      imageUrls: { originalUrl: string; filename: string }[];
    };

    if (!pageId || !imageUrls || !Array.isArray(imageUrls)) {
      return res.status(400).json({ error: "Missing pageId or imageUrls" });
    }

    const { isR2Available, migrateSupabaseToR2 } = await import("./lib/r2.js");
    if (!isR2Available()) {
      return res.status(503).json({ error: "R2 storage not configured" });
    }

    console.log(`[api/migrate] Starting migration of ${imageUrls.length} images for page ${pageId}`);

    const { urlMapping, errors } = await migrateSupabaseToR2(pageId, imageUrls);

    console.log(`[api/migrate] Done: ${urlMapping.size} migrated, ${errors.length} errors`);

    res.json({
      success: true,
      migrated: urlMapping.size,
      skipped: imageUrls.length - urlMapping.size - errors.length,
      errors,
      urlMapping: Object.fromEntries(urlMapping),
    });
  } catch (err) {
    console.error("[api/migrate-media-to-r2] Error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// =============================================================================
// Form Submission (Resend-only, no database)
// =============================================================================

interface FormField {
  id: string;
  label: string;
  type: string;
}

interface FormSubmitRequest {
  notificationEmail?: string;
  emailSubject?: string;
  formTitle?: string;
  pageTitle?: string;
  fields?: FormField[];
  formData?: Record<string, unknown>;
}

// HTML utility functions extracted to server/lib/htmlUtils.ts for testability
import { escapeHtml, formatFieldValue } from "./lib/htmlUtils.js";

/**
 * POST /api/submit-form
 * Handles form submissions by sending email via Resend.
 * No database writes, no Supabase edge functions.
 * 
 * PUBLIC: No authentication required (user-facing forms)
 */
app.post("/api/submit-form", async (req, res) => {
  try {
    console.log("[api] POST /api/submit-form");
    const { notificationEmail, emailSubject, formTitle, pageTitle, fields, formData }: FormSubmitRequest = req.body;
    
    // If no notification email, just log and return success
    if (!notificationEmail) {
      console.log("[api/submit-form] No notification email configured, form data:", formData);
      return res.json({ success: true, message: "Form received (no email configured)" });
    }
    
    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    if (!RESEND_API_KEY) {
      console.warn("[api/submit-form] RESEND_API_KEY not configured");
      return res.json({ success: true, warning: "Email not sent (no API key)" });
    }
    
    const resend = new Resend(RESEND_API_KEY);
    const fromEmail = RESEND_FROM_EMAIL;
    
    // Build email HTML
    const fieldRows = (fields || []).map((field) => {
      const value = formData?.[field.id];
      const formattedValue = escapeHtml(formatFieldValue(value, field.type));
      const escapedLabel = escapeHtml(field.label);
      return `
        <tr>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 500; color: #374151;">${escapedLabel}</td>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">${formattedValue}</td>
        </tr>
      `;
    }).join("");

    const submissionDate = new Date().toLocaleString("en-US", {
      dateStyle: "full",
      timeStyle: "short",
    });

    const escapedFormTitle = formTitle ? escapeHtml(formTitle) : "";
    const escapedPageTitle = pageTitle ? escapeHtml(pageTitle) : "";

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f9fafb; margin: 0; padding: 20px;">
          <div style="max-width: 600px; margin: 0 auto; background-color: white; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);">
            <div style="background: linear-gradient(135deg, #3b82f6, #8b5cf6); padding: 24px; text-align: center;">
              <h1 style="color: white; margin: 0; font-size: 24px;">New Form Submission</h1>
              ${escapedPageTitle ? `<p style="color: rgba(255, 255, 255, 0.9); margin: 8px 0 0 0; font-size: 14px;">${escapedPageTitle}</p>` : ""}
            </div>
            
            <div style="padding: 24px;">
              ${escapedFormTitle ? `<h2 style="margin: 0 0 16px 0; font-size: 18px; color: #111827;">${escapedFormTitle}</h2>` : ""}
              
              <table style="width: 100%; border-collapse: collapse;">
                ${fieldRows}
              </table>
              
              <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e5e7eb;">
                <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                  Submitted on ${submissionDate}
                </p>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;

    const subject = emailSubject || `New Form Submission${escapedFormTitle ? `: ${escapedFormTitle}` : ""}`;

    console.log(`[api/submit-form] Sending email to ${notificationEmail}`);
    
    await resend.emails.send({
      from: `Form Notification <${fromEmail}>`,
      to: [notificationEmail],
      subject,
      html: htmlContent,
    });

    console.log("[api/submit-form] Email sent successfully");
    res.json({ success: true });
  } catch (err) {
    console.error("[api/submit-form] Error:", err);
    res.status(500).json({ 
      success: false, 
      error: err instanceof Error ? err.message : String(err) 
    });
  }
});

// =============================================================================
// Server Startup
// =============================================================================

async function start() {
  console.log("[server] Starting server...");
  console.log(`[server] Environment: ${isDev ? "development" : "production"}`);
  console.log(`[server] Target port: ${PORT}`);
  console.log(`[server] __dirname: ${__dirname}`);
  
  if (isDev) {
    console.log("[server] Initializing Vite middleware for HMR...");
    const { createServer } = await import("vite");
    console.log("[server] Vite imported, creating dev server...");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    console.log("[server] Vite dev server created, attaching middleware...");
    app.use(vite.middlewares);
    console.log("[server] Vite middleware attached");
  } else {
    console.log("[server] Setting up static file serving...");
    const distPath = path.join(__dirname, "../dist");
    console.log(`[server] Static files path: ${distPath}`);
    app.use(express.static(distPath));
    
    // SPA fallback - serve index.html for all non-API routes
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("[server] Static file serving configured");
  }

  console.log("[server] Starting HTTP listener...");
  app.listen(PORT, () => {
    console.log(`[server] ✓ Server running on port ${PORT}`);
    console.log(`[server] ✓ Mode: ${isDev ? "development" : "production"}`);
    console.log("[server] ✓ Ready to accept connections");
  });
}

console.log("[server] Bootstrapping...");
start().catch((err) => {
  console.error("[server] ✗ Failed to start:", err);
  process.exit(1);
});
