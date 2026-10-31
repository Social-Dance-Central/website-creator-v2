/**
 * @file app-backend-email.ts
 * @description What an admin pastes into a festival's Supabase project so
 * organizers get their sign-in CODE by email from Social Dance Central (Admin →
 * App backend → "Organizer sign-in emails"): the custom SMTP settings for
 * Social Dance Central's Resend account, and the code email for the
 * "Confirm signup" (first sign-in) and "Magic Link" (later sign-ins) templates.
 *
 * Supabase's built-in email only reaches members of the Supabase organization
 * and sends 2 emails per hour, and its default templates carry a link, not the
 * `{{ .Token }}` code the published app's /manage screen asks for. Pure.
 */

/** Resend's SMTP relay (password = a Resend API key, entered in Supabase only). */
export const SIGN_IN_EMAIL_SMTP = {
  host: "smtp.resend.com",
  port: "465",
  username: "resend",
  /** Verified Social Dance Central sender, the same one form notifications use. */
  senderEmail: "noreply@socialdancecentral.com",
} as const;

/** The Supabase template variable that becomes the one-time code. */
export const SIGN_IN_TOKEN = "{{ .Token }}";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** "<App> · Social Dance Central", or just the platform name without an app name. */
export function signInSenderName(appName: string | null | undefined): string {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  return name ? `${name} · Social Dance Central` : "Social Dance Central";
}

/**
 * Subject and HTML body for both Supabase templates. The app name is escaped (it
 * is page content); `{{ .Token }}` is left for Supabase to fill in.
 */
export function signInCodeEmail(appName: string | null | undefined): { subject: string; body: string } {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  const subject = name ? `Your ${name} sign-in code` : "Your sign-in code";
  const html = escapeHtml(name);
  const body = [
    `<h2>${name ? `${html} organizer sign-in` : "Organizer sign-in"}</h2>`,
    "<p>Enter this code in the app to sign in:</p>",
    `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${SIGN_IN_TOKEN}</p>`,
    "<p>If you didn't ask for it, you can ignore this email.</p>",
    "<p style=\"color:#888;font-size:12px\">Sent by Social Dance Central</p>",
  ].join("\n");
  return { subject, body };
}
