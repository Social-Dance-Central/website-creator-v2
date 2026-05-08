/**
 * @file server/lib/route-handlers.ts
 * @description Extracted route handler functions from server/index.ts for testability.
 */

import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { readFileSync } from "node:fs";
import { Resend } from "resend";
import { generateWebapp } from "./webapp-generator.js";
import { pushToGitHub } from "./github-push.js";
import { storeExport, getExport, deleteExport, getCacheStats } from "./export-cache.js";
import { escapeHtml, formatFieldValue } from "./htmlUtils.js";
import { RESEND_FROM_EMAIL } from "../config/env.js";
import { isDiskFile } from "../types.js";
import type { GenerateWebappInput, OutputFile } from "../types.js";

// ── Shared types ───────────────────────────────────────────────────────────

interface AuthenticatedRequest extends Request {
  user?: { id: string; email?: string };
}

interface GitHubPushRequest {
  exportId: string;
  repoName: string;
  branch?: string;
  commitMessage?: string;
  pageTitle?: string;
}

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

// ── Health ──────────────────────────────────────────────────────────────────

const isDev = process.env.NODE_ENV !== "production";

export function handleHealth(_req: Request, res: Response): void {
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
}

// ── Generate Webapp ─────────────────────────────────────────────────────────

export async function handleGenerateWebapp(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    console.log("[api] POST /api/generate-webapp");
    const input = req.body as GenerateWebappInput;
    console.log(`[api] Page title: ${(input.pageData as { title?: string })?.title || "unknown"}`);

    const exportId = randomUUID();
    const result = await generateWebapp(input, exportId);

    if (result.success && result.files) {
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
        errors: result.errors,
      });
    } else {
      res.status(500).json(result);
    }
  } catch (err) {
    console.error("[api/generate-webapp] Error:", err);
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── GitHub Push ─────────────────────────────────────────────────────────────

export async function handleGitHubPush(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    console.log("[api] POST /api/github-push");
    const { exportId, repoName, branch, commitMessage, pageTitle } = req.body as GitHubPushRequest;

    if (!exportId) {
      res.status(400).json({
        success: false,
        error: "Missing exportId. Call /api/generate-webapp first.",
      });
      return;
    }

    const cached = getExport(exportId);
    if (!cached) {
      res.status(404).json({
        success: false,
        error: "Export not found or expired. Please generate again.",
      });
      return;
    }

    const allFiles = [...cached.files, ...cached.mediaFiles];
    console.log(`[api] Pushing ${allFiles.length} files to ${repoName}`);

    const result = await pushToGitHub({
      files: allFiles,
      repoName,
      branch,
      commitMessage,
      pageTitle,
    });

    if (result.success) {
      deleteExport(exportId);
    }

    res.status(result.success ? 200 : 500).json(result);
  } catch (err) {
    console.error("[api/github-push] Error:", err);
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── Export Files ─────────────────────────────────────────────────────────────

export async function handleExportFiles(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const exportId = req.params.exportId as string;

    const cached = getExport(exportId);
    if (!cached) {
      res.status(404).json({
        success: false,
        error: "Export not found or expired. Please generate again.",
      });
      return;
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
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── Check Repo ──────────────────────────────────────────────────────────────

export async function handleCheckRepo(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { repoName } = req.body as { repoName: string };

    if (!repoName) {
      res.status(400).json({ error: "Missing repoName" });
      return;
    }

    const { getInstallationAccessToken, getInstallationOwner } = await import("./github-auth.js");

    const appId = process.env.GITHUB_APP_ID;
    const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
    const installationId = process.env.GITHUB_APP_INSTALLATION_ID;

    if (!appId || !privateKey || !installationId) {
      console.warn("[api/check-repo] GitHub App credentials not configured");
      res.json({ exists: false, error: "GitHub not configured" });
      return;
    }

    const token = await getInstallationAccessToken(appId, privateKey, installationId);
    const owner = await getInstallationOwner(token);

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
}

// ── Submit Form ─────────────────────────────────────────────────────────────

export async function handleSubmitForm(req: Request, res: Response): Promise<void> {
  try {
    console.log("[api] POST /api/submit-form");
    const { notificationEmail, emailSubject, formTitle, pageTitle, fields, formData }: FormSubmitRequest = req.body;

    if (!notificationEmail) {
      console.log("[api/submit-form] No notification email configured, form data:", formData);
      res.json({ success: true, message: "Form received (no email configured)" });
      return;
    }

    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    if (!RESEND_API_KEY) {
      console.warn("[api/submit-form] RESEND_API_KEY not configured");
      res.json({ success: true, warning: "Email not sent (no API key)" });
      return;
    }

    const resend = new Resend(RESEND_API_KEY);
    const fromEmail = RESEND_FROM_EMAIL;

    const fieldRows = (fields || [])
      .map((field) => {
        const value = formData?.[field.id];
        const formattedValue = escapeHtml(formatFieldValue(value, field.type));
        const escapedLabel = escapeHtml(field.label);
        return `
        <tr>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 500; color: #374151;">${escapedLabel}</td>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">${formattedValue}</td>
        </tr>
      `;
      })
      .join("");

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
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── Auth Middleware Factory ──────────────────────────────────────────────────

export function createRequireAuth(supabaseClient: {
  auth: {
    getUser: (token: string) => Promise<{
      data: { user: { id: string; email?: string } | null };
      error: { message: string } | null;
    }>;
  };
}) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Unauthorized: Missing or invalid authorization header" });
      return;
    }

    const token = authHeader.split(" ")[1];

    try {
      const {
        data: { user },
        error,
      } = await supabaseClient.auth.getUser(token);

      if (error || !user) {
        console.warn("[auth] Token validation failed:", error?.message || "No user");
        res.status(401).json({ error: "Unauthorized: Invalid token" });
        return;
      }

      req.user = { id: user.id, email: user.email };
      console.log(`[auth] Authenticated user: ${user.email || user.id}`);
      next();
    } catch (err) {
      console.error("[auth] Token validation error:", err);
      res.status(401).json({ error: "Unauthorized: Token validation failed" });
    }
  };
}
