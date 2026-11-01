// @ts-check
// server.js: the form-submission endpoint (POST /api/v1/submit-form: Resend email to an
// allow-listed recipient, per-IP limited) and the program's ONE HTML escaper, which the
// wristband profile page shares. It is the only route of server.js that reads a request
// body, so it mounts the program's only body parser. Assembly contract: core.mjs.
/** @import { Request, Response, NextFunction } from "express" */
/** @import { FormConfig, RateWindow } from "./types.js" */
import { app, express } from "./core.mjs";

// ---SERVER_PART:forms---
// The set of email addresses this site is allowed to notify — one per form section's
// configured recipient, baked in at export time. The submit-form handler will only send to
// an address in this set, so a crafted request cannot turn the customer's verified sending
// domain into an open relay to an arbitrary recipient. Empty = no form recipient configured.
/** @type {Set<string>} */
const ALLOWED_RECIPIENTS = new Set(/*SCAFFOLD:ALLOWED_RECIPIENTS*/ []);
/** @type {Record<string, FormConfig>} */
const FORM_CONFIGS = /*SCAFFOLD:FORM_CONFIGS*/ {};

// The ONE HTML escaper of this file (form notification email + wristband profile page).
// Escape user-controlled text before interpolating it into HTML, so a submitted field
// label/value, the form/page title or a profile field cannot inject markup.
// Mirrors server/shared/html-escape.ts (this template is untyped and shipped verbatim, so it
// cannot import it); server/shared/__tests__/html-escape.test.ts keeps the two identical.
/** @param {unknown} value @returns {string} */
export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const RESEND_TIMEOUT_MS = 10000;

// Minimal in-memory per-IP rate limiter (5 submissions / 15 min fixed window), mirroring
// the editor server's formLimiter. Store one bounded counter per active IP and periodically
// discard expired entries so blocked requests and one-time visitors cannot grow memory forever.
const FORM_WINDOW_MS = 15 * 60 * 1000;
const FORM_MAX = 5;
/** @type {Map<string, RateWindow>} */
const formHits = new Map();
let formRequestsSinceSweep = 0;

/** @param {number} now */
function sweepExpiredFormHits(now) {
  formRequestsSinceSweep += 1;
  if (formRequestsSinceSweep < 100) return;

  formRequestsSinceSweep = 0;
  for (const [key, entry] of formHits) {
    if (entry.resetAt <= now) formHits.delete(key);
  }
}

/** @param {string | undefined} ip @returns {boolean} */
function formRateLimited(ip) {
  const key = ip || "unknown";
  const now = Date.now();
  sweepExpiredFormHits(now);

  const entry = formHits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (formHits.size >= 10000 && !formHits.has(key)) return true;
    formHits.set(key, { count: 1, resetAt: now + FORM_WINDOW_MS });
    return false;
  }

  if (entry.count >= FORM_MAX) return true;

  entry.count += 1;
  return false;
}

// The submit-form body cap. A real form (a few fields, one long message) is a few kB;
// 64 kB leaves room for a long message in any script while keeping the worst case per
// request small. There is no global parser (core.mjs): only this route reads a body.
const FORM_BODY_LIMIT = "64kb";
const formJsonParser = express.json({ limit: FORM_BODY_LIMIT });

// Runs BEFORE the body is read, so a client over its budget costs no parsing.
/** @param {Request} req @param {Response} res @param {NextFunction} next */
function formRateLimit(req, res, next) {
  if (formRateLimited(req.ip)) {
    res.status(429).json({ error: "Too many form submissions" });
    return;
  }
  next();
}

// The JSON parser, answering its own failures (413 too large, 400 malformed) as JSON
// instead of Express's default HTML error page.
/** @param {Request} req @param {Response} res @param {NextFunction} next */
function parseFormBody(req, res, next) {
  formJsonParser(req, res, onParsed);
  /** @param {unknown} err */
  function onParsed(err) {
    if (!err) return next();
    /** @type {{ status?: unknown }} */
    const failure = Object(err);
    if (failure.status === 413) {
      res.status(413).json({ error: "Form submission too large" });
      return;
    }
    const status = typeof failure.status === "number" && failure.status >= 400 && failure.status < 500 ? failure.status : 400;
    res.status(status).json({ error: "Invalid request body" });
  }
}

app.post("/api/v1/submit-form", formRateLimit, parseFormBody, async (req, res) => {
  try {
    const { sectionId, formData } = req.body || {};
    const config = typeof sectionId === "string" && Object.hasOwn(FORM_CONFIGS, sectionId) ? FORM_CONFIGS[sectionId] : null;
    if (!config) return res.status(404).json({ error: "Form not found" });
    const { notificationEmail, emailSubject, formTitle, fields = [], pageTitle } = config;

    // Reject malformed payloads before doing any work.
    if (typeof formData !== "object" || formData === null || Array.isArray(formData)) {
      return res.status(400).json({ error: "Invalid form data" });
    }
    if (Object.keys(formData).length > 100 || Object.entries(formData).some(([key, value]) =>
      !fields.some(f => f.id === key) || !(value == null || typeof value === "boolean" ||
        (typeof value === "number" && Number.isFinite(value)) ||
        (typeof value === "string" && value.length <= 10000) ||
        (Array.isArray(value) && value.length <= 100 && value.every(v => typeof v === "string" && v.length <= 1000)))) ||
      fields.some(f => f.required && (formData[f.id] == null || formData[f.id] === "" || formData[f.id] === false))) {
      return res.status(400).json({ error: "Invalid form values" });
    }

    // Only ever send to an address this site configured. An empty allowlist means no form
    // recipient is configured, so we log and succeed without sending (same as before).
    const recipient = typeof notificationEmail === "string" ? notificationEmail.trim().toLowerCase() : "";
    if (!recipient || ALLOWED_RECIPIENTS.size === 0) {
      console.log("Form received without configured email");
      return res.json({ success: true });
    }
    if (!ALLOWED_RECIPIENTS.has(recipient)) {
      console.warn("Rejected form submission to non-allowlisted recipient");
      return res.status(403).json({ error: "Recipient not allowed" });
    }

    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "noreply@socialdancecentral.com";

    if (!RESEND_API_KEY) {
      console.warn("RESEND_API_KEY not configured - form data logged only");
      return res.status(503).json({ success: false, error: "Form delivery is temporarily unavailable" });
    }

    const rows = (fields && fields.length)
      ? fields.map(f => ({ label: f.label, value: formData?.[f.id] }))
      : Object.entries(formData || {}).map(([k, v]) => ({ label: k, value: v }));

    const emailBody = rows
      .map(({ label, value }) => {
        const displayValue = Array.isArray(value) ? value.join(", ") : (value || "N/A");
        return "<p><strong>" + escapeHtml(label) + ":</strong> " + escapeHtml(displayValue) + "</p>";
      })
      .join("");

    // The subject is a plain-text mail header (not HTML), so it is used unescaped; only the
    // HTML body below is escaped.
    const safeFormTitle = escapeHtml(formTitle || "Form Submission");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: recipient,
        subject: (typeof emailSubject === "string" && emailSubject) ? emailSubject : ("New submission: " + (formTitle || pageTitle || "Contact Form")),
        html: "<h2>" + safeFormTitle + "</h2>" +
          "<p>A new form submission was received:</p>" +
          emailBody +
          "<hr />" +
          "<p style=\"color: #666; font-size: 12px;\">Submitted at: " + new Date().toISOString() + "</p>",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Resend API error:", errorText);
      return res.status(500).json({ error: "Failed to send email notification" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Form submission error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

