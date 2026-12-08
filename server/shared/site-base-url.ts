/**
 * @file server/shared/site-base-url.ts
 * @description The server's `normalizeSiteBaseUrl`: a site address (`canonical_url`) as an
 * absolute origin + path without a trailing slash, re-serialized through `URL`. Moved verbatim
 * out of the export scaffold so the Claude connector reads a saved address ("example.com",
 * "https:/example.com") the same way the export does. Held equal to the editor's copy
 * (`src/lib/public/normalize-site-base-url.ts`) by `normalize-site-base-url.parity.test.ts`.
 * Node-only callers; not allow-listed for the editor.
 */

/**
 * Normalize a site base URL to an absolute, well-formed origin (+path) with no
 * trailing slash; returns "" when there is no usable host. Repairs a collapsed
 * protocol (`https:/host` → `https://host`) and a bare host (`host` →
 * `https://host`).
 *
 * NOTE: derived from (but NOT byte-identical to) `src/lib/public/normalize-site-base-url.ts`
 * (`normalizeSiteBaseUrl`), duplicated because server code (rootDir `server`, no
 * `@/*` path alias) cannot import from `src`. The export scaffold
 * (`server/worker/templates/scaffold.ts`) and the Claude connector's search setup review
 * (`server/web/mcp`) use it. This copy additionally returns the
 * *parsed and re-serialized* URL (`origin + pathname`) rather than the raw input
 * string — the raw string can still contain literal `<`/`>` (e.g. a `canonical_url`
 * crafted with a `</script>` path segment), which would break out of the inline
 * `<script>` this value gets injected into at generateIndexHtml's `var base = ...`
 * sink. `URL#pathname` percent-encodes those characters, so re-serializing through
 * it neutralizes the injection. Keep both copies' repair behavior in sync — both
 * tested — but do not re-collapse this one back to returning the raw string.
 */
export function normalizeSiteBaseUrl(url: string | null | undefined): string {
  if (typeof url !== "string") return "";
  let value = url.trim();
  if (!value) return "";

  value = value.replace(/^(https?):\/(?!\/)/i, "$1://");
  if (!/^https?:\/\//i.test(value)) {
    if (value.startsWith("/")) return "";
    value = `https://${value}`;
  }
  value = value.replace(/\/+$/, "");

  try {
    const parsed = new URL(value);
    if (!parsed.hostname) return "";
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}
