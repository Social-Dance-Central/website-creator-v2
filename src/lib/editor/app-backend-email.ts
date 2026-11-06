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
 * `{{ .Token }}` code the published app's /manage screen asks for.
 *
 * With the Accounts plugin on, attendees sign in with the same two templates, so
 * the email is addressed to everyone and carries the code AND a sign-in link
 * (`SIGN_IN_LINK`): `{{ .RedirectTo }}` is the app's home (attendee-account.ts asks
 * for it; Supabase falls back to the project's Site URL), and the link's fragment
 * `#sdc-login={{ .TokenHash }}` is read by the app's own script, so a mail
 * scanner that opens the link does not use it up. Organizers keep using the code.
 * Pure.
 */
import { escapeHtml } from "@shared/html-escape";
import { LOGIN_LINK_PARAM } from "@/lib/public/attendee-account";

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

/**
 * The Supabase template link that signs an attendee in to the app (see the file header). Built from the
 * same `LOGIN_LINK_PARAM` the app reads the fragment with; the template is pasted into every festival
 * project by hand (and quoted in supabase-app/README.md), so `sign-in-link.parity.test.ts` pins all three.
 */
export const SIGN_IN_LINK = `{{ .RedirectTo }}#${LOGIN_LINK_PARAM}={{ .TokenHash }}`;

/** "<App> · Social Dance Central", or just the platform name without an app name. */
export function signInSenderName(appName: string | null | undefined): string {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  return name ? `${name} · Social Dance Central` : "Social Dance Central";
}

/**
 * Subject and HTML body for both Supabase templates. The app name is escaped (it
 * is page content); `{{ .Token }}` (and `SIGN_IN_LINK`) are left for Supabase to
 * fill in. `accounts`: the Accounts plugin is on (attendees sign in too).
 */
export function signInCodeEmail(appName: string | null | undefined, { accounts = false }: { accounts?: boolean } = {}): { subject: string; body: string } {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  const subject = name ? `Your ${name} sign-in code` : "Your sign-in code";
  const html = escapeHtml(name);
  if (accounts) {
    const body = [
      `<h2>${name ? `Sign in to ${html}` : "Sign in"}</h2>`,
      "<p>Enter this code in the app to sign in:</p>",
      `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${SIGN_IN_TOKEN}</p>`,
      `<p>Or open this link on the phone you want to sign in on:</p>`,
      `<p><a href="${SIGN_IN_LINK}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#111;color:#fff;font-weight:bold;text-decoration:none">Sign in</a></p>`,
      "<p>Using the app from your home screen? Enter the code there: the link opens your browser.</p>",
      "<p>If you didn't ask for it, you can ignore this email.</p>",
      "<p style=\"color:#888;font-size:12px\">Sent by Social Dance Central</p>",
    ].join("\n");
    return { subject, body };
  }
  const body = [
    `<h2>${name ? `${html} organizer sign-in` : "Organizer sign-in"}</h2>`,
    "<p>Enter this code in the app to sign in:</p>",
    `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${SIGN_IN_TOKEN}</p>`,
    "<p>If you didn't ask for it, you can ignore this email.</p>",
    "<p style=\"color:#888;font-size:12px\">Sent by Social Dance Central</p>",
  ].join("\n");
  return { subject, body };
}
