/**
 * @file canonical-origin.ts
 * @description Resolves the editor's canonical origin so the magic-link auth flow
 * always completes on ONE host. The editor is reachable on multiple hostnames
 * (a legacy `websitecreator-v2.*` host that Cloudflare 301-redirects to the
 * canonical `websitecreator.*` host). Supabase persists the session in per-origin
 * `localStorage`; if login starts on one host and a 301 hops the browser to
 * another, the session is lost and the user is bounced to sign-in. Pinning the
 * magic-link redirect (and an on-load host guard) to this canonical origin keeps
 * the whole flow same-origin.
 *
 * Configured via the build-time `VITE_EDITOR_CANONICAL_ORIGIN` env var
 * (e.g. `https://websitecreator.socialdancecentral.com`). Unset in local dev, so
 * everything falls back to the current origin (`http://localhost:8095` etc.).
 */

/** The configured canonical origin, or `undefined` when unset (local dev). */
export function getEditorCanonicalOrigin(): string | undefined {
  const trimmed = import.meta.env.VITE_EDITOR_CANONICAL_ORIGIN?.trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : undefined;
}

/**
 * Base origin to use for the auth flow: the canonical origin when configured,
 * otherwise the current window origin (local dev / preview).
 */
export function getEditorBaseOrigin(): string {
  return getEditorCanonicalOrigin() ?? window.location.origin;
}
