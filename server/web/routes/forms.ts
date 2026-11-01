/**
 * Owns: `POST /api/v1/submit-form` (base path `/api/v1`, mounted in
 * server/web/app.ts). Validates a public form submission against the page's
 * saved section configuration (the published form is the authority for
 * recipients/subject/labels, not the request body) and sends an
 * escaped-HTML notification email via Resend.
 */
import { Router } from "express";
import { z } from "zod";
import { Resend } from "resend";
import { validated } from "../middleware/validate.js";
import { formLimiter } from "../middleware/rate-limit.js";
import { formatFieldValue } from "../lib/html-utils.js";
import { escapeHtml } from "../../shared/html-escape.js";
import { getLogger } from "../../shared/logger.js";
import { loadPublishedFormConfig, type FormField } from "../services/form-config.js";
import { env } from "../config/env.js";

const router = Router();

// This route is public and accepts up to 10mb of JSON. Check sizes against
// `unknown` (which never fails per element) and only `pipe` into the real schema
// once in bounds, so a huge body of bad values cannot build a per-element issue
// list (GHSA-mrhx-c7xc-m3w5 class); a failed size check stops the pipe.
const boundedArray = <T extends z.ZodType>(item: T, max: number) =>
  z.array(z.unknown()).max(max).pipe(z.array(item));

// Legacy clients may still send email metadata; Zod strips it. The stored
// published form is the authority for recipients, subjects, titles, and labels.
const submitFormSchema = z.object({
  pageId: z.guid(),
  sectionId: z.guid(),
  formData: z.record(z.string(), z.unknown())
    .refine((data) => Object.keys(data).length <= 100)
    .pipe(z.record(z.string().max(100), z.union([
      z.string().max(10000), z.boolean(), z.number(),
      boundedArray(z.string().max(1000), 100), z.null(),
    ]))),
});


const DEFAULT_FROM_EMAIL = "noreply@socialdancecentral.com";
// Undici's default fetch timeout is ~300s; without a bound, a stalled Resend
// response would hold this request (and its rate-limit slot) open that long.
const RESEND_SEND_TIMEOUT_MS = 10_000;

/**
 * The deadline for this request. Production always uses RESEND_SEND_TIMEOUT_MS; a
 * test can shorten it by setting `app.locals.resendSendTimeoutMs` on its own app, so
 * the "Resend never settles" path runs in milliseconds instead of waiting 10 s.
 */
function resendTimeoutMs(app: { locals: Record<string, unknown> }): number {
  const override = app.locals.resendSendTimeoutMs;
  return typeof override === "number" && override > 0 ? override : RESEND_SEND_TIMEOUT_MS;
}

/**
 * Reject if `p` doesn't settle within `ms` (mirrors the `withDeadline` helper in
 * server/shared/pg-boss-lifecycle.ts). The Resend SDK's per-request options
 * don't accept an AbortSignal, so the send is raced against a timer instead;
 * the timer is unref'd so it never keeps the process alive on its own.
 */
function withDeadline<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error(`${label} timed out after ${String(ms)}ms`)); }, ms);
    timer.unref();
  });
  return Promise.race([p, deadline]).finally(() => { clearTimeout(timer); });
}

/**
 * Build the field-row HTML for the notification email.
 *
 * Render labels from the stored form configuration. Legacy stored forms without
 * field metadata fall back to submitted keys; every label/value is HTML-escaped.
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
  validated(submitFormSchema, async (req, res) => {
    const { pageId, sectionId, formData } = req.body;
    let config;
    try {
      config = await loadPublishedFormConfig(pageId, sectionId);
    } catch (err) {
      getLogger().error({ err }, "failed to resolve form configuration");
      res.status(500).json({ success: false, error: "Form unavailable" });
      return;
    }
    if (!config) {
      res.status(404).json({ success: false, error: "Form not available" });
      return;
    }
    const { notificationEmail, emailSubject, formTitle, fields } = config;
    // `fields` absent (legacy configs saved before field metadata existed) is
    // distinct from `fields: []`: buildFieldRows' fallback already treats the
    // submitted formData itself as the field set for those legacy configs, so
    // extra-key rejection only applies once we actually have field metadata
    // to validate against — otherwise every legacy submission would 400.
    // Values still go through escapeHtml either way, and the zod schema above
    // already bounds key count/size. An empty array in `[field.required &&
    // ...isMissing]` still counts as "missing" so a required multi-select
    // can't be satisfied by submitting `[]`.
    const isMissing = (value: unknown): boolean =>
      value == null || value === "" || value === false || (Array.isArray(value) && value.length === 0);
    if (
      fields &&
      (Object.keys(formData).some((key) => !fields.some((field) => field.id === key)) ||
        fields.some((field) => field.required && isMissing(formData[field.id])))
    ) {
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
    // behavior (log + success), never throw, never 500.
    const resendApiKey = env.RESEND_API_KEY;
    const fromEmail = env.RESEND_FROM_EMAIL ?? DEFAULT_FROM_EMAIL;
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
      const htmlContent = buildEmailHtml({ fieldRows, formTitle });
      const subject =
        emailSubject ?? `New Form Submission${escapedFormTitle ? `: ${escapedFormTitle}` : ""}`;

      getLogger().info({ pageId }, "sending submission email");

      const { error } = await withDeadline(
        resend.emails.send({
          from: `Form Notification <${fromEmail}>`,
          to: [notificationEmail],
          subject,
          html: htmlContent,
        }),
        resendTimeoutMs(req.app),
        "resend.emails.send",
      );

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
  }),
);

export { router as formRoutes };
