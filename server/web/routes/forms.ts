import { Router } from "express";
import { z } from "zod";
import { Resend } from "resend";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { validate } from "../middleware/validate.js";
import { formLimiter } from "../middleware/rate-limit.js";
import { escapeHtml, formatFieldValue } from "../lib/html-utils.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const formFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
});

// Notification metadata is loaded from the saved section, never from visitors.
const submitFormSchema = z.object({
  pageId: z.string().uuid(),
  sectionId: z.string().uuid(),
  formData: z.record(z.string().max(100), z.union([
    z.string().max(10000), z.boolean(), z.number().finite(),
    z.array(z.string().max(1000)).max(100), z.null(),
  ])).refine((data) => Object.keys(data).length <= 100),
});

type SubmitFormBody = z.infer<typeof submitFormSchema>;
type FormField = z.infer<typeof formFieldSchema>;

const DEFAULT_FROM_EMAIL = "noreply@socialdancecentral.com";

/**
 * Build the field-row HTML for the notification email.
 *
 * Ports v1's logic: when explicit `fields` metadata is provided, render one row
 * per field using its label and formatted value. The v2 live client does not
 * send `fields`, so fall back to rendering each submitted formData entry.
 */
function buildFieldRows(
  fields: FormField[] | undefined,
  formData: Record<string, unknown>,
): string {
  const rows: { label: string; type: string; value: unknown }[] =
    fields && fields.length > 0
      ? fields.map((field) => ({
          label: field.label,
          type: field.type,
          value: formData[field.id],
        }))
      : Object.entries(formData).map(([key, value]) => ({
          label: key,
          type: typeof value === "boolean" ? "checkbox" : "text",
          value,
        }));

  return rows
    .map(({ label, type, value }) => {
      const formattedValue = escapeHtml(formatFieldValue(value, type));
      const escapedLabel = escapeHtml(label);
      return `
        <tr>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; font-weight: 500; color: #374151;">${escapedLabel}</td>
          <td style="padding: 12px; border-bottom: 1px solid #e5e7eb; color: #6b7280;">${formattedValue}</td>
        </tr>
      `;
    })
    .join("");
}

function buildEmailHtml(params: {
  fieldRows: string;
  formTitle?: string;
  pageTitle?: string;
}): string {
  const submissionDate = new Date().toLocaleString("en-US", {
    dateStyle: "full",
    timeStyle: "short",
  });

  const escapedFormTitle = params.formTitle ? escapeHtml(params.formTitle) : "";
  const escapedPageTitle = params.pageTitle ? escapeHtml(params.pageTitle) : "";

  return `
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
                ${params.fieldRows}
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
}

router.post(
  "/submit-form",
  formLimiter,
  validate(submitFormSchema),
  async (req, res) => {
    const { pageId, sectionId, formData } = req.body as SubmitFormBody;
    if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      res.status(503).json({ error: "Form service unavailable" }); return;
    }
    const client = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: section, error: lookupError } = await client.from("sections")
      .select("content, label").eq("id", sectionId).eq("page_id", pageId)
      .eq("type", "form").eq("visible", true).abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
    if (lookupError) { res.status(503).json({ error: "Form service unavailable" }); return; }
    if (!section) { res.status(404).json({ error: "Form not found" }); return; }
    const config = z.object({
      notificationEmail: z.string().email().optional().or(z.literal("")),
      emailSubject: z.string().max(200).optional(),
      formTitle: z.string().max(200).optional(),
      fields: z.array(formFieldSchema.extend({ required: z.boolean().optional() })).max(100),
    }).safeParse(section.content);
    if (!config.success) { res.status(503).json({ error: "Form configuration unavailable" }); return; }
    const { notificationEmail, emailSubject, formTitle, fields } = config.data;
    const pageTitle = undefined;
    if (Object.keys(formData).some((key) => !fields.some((field) => field.id === key)) ||
        fields.some((field) => field.required && (formData[field.id] == null || formData[field.id] === "" || formData[field.id] === false))) {
      res.status(400).json({ error: "Invalid form values" }); return;
    }

    // v1 parity: with no recipient configured, log and succeed (no email sent).
    if (!notificationEmail) {
      getLogger().info(
        { pageId },
        "submission received: no notification email configured, skipping send",
      );
      res.json({ success: true, message: "Form received (no email configured)" });
      return;
    }

    // Degrade gracefully when Resend is not configured: keep today's stub
    // behavior (log + success), never throw, never 500. Read straight from
    // process.env to match how other optional secrets (e.g. SUPABASE_SERVICE_ROLE_KEY)
    // are accessed in this codebase.
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL ?? DEFAULT_FROM_EMAIL;
    if (!resendApiKey) {
      getLogger().warn(
        "RESEND_API_KEY not configured - form submission logged only, email not sent",
      );
      res.status(503).json({ success: false, error: "Form delivery is temporarily unavailable" });
      return;
    }

    try {
      const resend = new Resend(resendApiKey);

      const fieldRows = buildFieldRows(fields, formData);
      const escapedFormTitle = formTitle ? escapeHtml(formTitle) : "";
      const htmlContent = buildEmailHtml({ fieldRows, formTitle, pageTitle });
      const subject =
        emailSubject ?? `New Form Submission${escapedFormTitle ? `: ${escapedFormTitle}` : ""}`;

      getLogger().info({ pageId }, "sending submission email");

      const { error } = await resend.emails.send({
        from: `Form Notification <${fromEmail}>`,
        to: [notificationEmail],
        subject,
        html: htmlContent,
      });

      if (error) {
        getLogger().error({ err: error }, "resend returned an error");
        res.status(500).json({ success: false, error: "Failed to send notification email" });
        return;
      }

      getLogger().info("submission email sent successfully");
      res.json({ success: true });
    } catch (err) {
      // Don't leak secrets/internal detail to the client.
      getLogger().error({ err }, "error sending submission email");
      res.status(500).json({ success: false, error: "Failed to send notification email" });
    }
  },
);

export { router as formRoutes };
