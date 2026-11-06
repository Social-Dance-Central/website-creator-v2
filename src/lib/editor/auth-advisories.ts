/**
 * @file auth-advisories.ts
 * @description Advisories for the festival project's Supabase Auth settings, shown under
 * Admin → App backend → Check setup (SEC-APP-4 / SEC-APP-6). The editor reads the project's PUBLIC
 * `GET /auth/v1/settings` (anon key only, what every client already does) and turns it into a short
 * list of things the owner should do before the festival. These are not setup failures, so they are
 * kept apart from the published app's own health checklist (server-side).
 *
 * What the settings endpoint exposes: `external.anonymous_users`, `external.email`, `disable_signup`.
 * The per-IP anonymous sign-in rate limit, the email rate limits, the email code's length and
 * expiry and "Secure email change" are NOT exposed, so those advisories are reminders shown whenever
 * the matching provider is on.
 */
export type AuthAdvisoryId = "signups_off" | "anonymous_ip_limit" | "email_abuse" | "otp_strength" | "secure_email_change";

export interface AuthSettings {
  anonymous: boolean;
  email: boolean;
  signupDisabled: boolean;
}

/** The settings the advisories need, or null when the answer is not a settings object. */
export function parseAuthSettings(body: unknown): AuthSettings | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const external = (typeof b.external === "object" && b.external !== null ? b.external : null) as Record<string, unknown> | null;
  if (!external) return null;
  return {
    anonymous: external.anonymous_users === true,
    email: external.email === true,
    signupDisabled: b.disable_signup === true,
  };
}

/** Which advisories apply to these settings, most urgent first. */
export function authAdvisories(settings: AuthSettings): AuthAdvisoryId[] {
  const out: AuthAdvisoryId[] = [];
  // "Allow new users to sign up" off also refuses anonymous sign-ins, which attendees depend on.
  if (settings.signupDisabled && settings.anonymous) out.push("signups_off");
  if (settings.anonymous) out.push("anonymous_ip_limit");
  if (settings.email) out.push("email_abuse");
  // The code's length and lifetime are not exposed either: Supabase's default is 6 digits for an hour (SEC-APP-9).
  if (settings.email) out.push("otp_strength");
  // Not exposed either. Off, a password session for an address can move its user to another address
  // with only the NEW address confirming: an attendee account's uid, bookmarks and devices (SEC-APP-7).
  if (settings.email) out.push("secure_email_change");
  return out;
}

/** Reads the project's public auth settings; any failure yields no advisories (they are optional guidance). */
export async function fetchAuthAdvisories(
  backend: { url: string; anonKey: string },
  doFetch: typeof fetch = fetch,
): Promise<AuthAdvisoryId[]> {
  try {
    const res = await doFetch(`${backend.url}/auth/v1/settings`, {
      headers: { apikey: backend.anonKey, Accept: "application/json" },
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const settings = parseAuthSettings(await res.json().catch(() => null));
    return settings ? authAdvisories(settings) : [];
  } catch {
    return [];
  }
}
