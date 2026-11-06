/**
 * @file login-link-handoff.ts
 * @description The window variable a sign-in link's fragment (`#sdc-login=<token hash>`) is handed
 * over in by the exported app's head script (scaffold.ts `LOGIN_LINK_STRIP_JS`, SEC-APP-3), and the
 * one way to drop it. The Accounts chunk reads it once (`takeLoginLinkToken` in attendee-account.ts);
 * when that chunk never reads it (Accounts off, a non-app screen, the app chrome chunk failed to
 * load) the app chrome drops it, so the one-time secret does not stay readable for the page's
 * lifetime (SEC-APP-7). Tiny on purpose: PageChrome (startup bundle) imports it. Export-safe.
 */

/** The window variable the head script hands the sign-in fragment over in (pinned by sign-in-link.parity.test.ts). */
export const LOGIN_LINK_HANDOFF = "__sdcLoginHash";

/** Forget a sign-in fragment the head script handed over and nobody took. */
export function dropLoginLinkHandoff(win: object | undefined = typeof window === "undefined" ? undefined : window): void {
  if (win) Reflect.deleteProperty(win, LOGIN_LINK_HANDOFF);
}
