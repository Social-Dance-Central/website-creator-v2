/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Sentry DSN for the editor SPA. Unset disables client error tracking. */
  readonly VITE_SENTRY_DSN?: string;
  /** Client performance-tracing sample rate (0–1). Defaults to 0 (errors only). */
  readonly VITE_SENTRY_TRACES_SAMPLE_RATE?: string;
  /**
   * Canonical editor origin (e.g. https://websitecreator.socialdancecentral.com).
   * Pins the magic-link auth flow to one host so the per-origin Supabase session
   * is not split across hostnames. Unset in local dev (falls back to
   * window.location.origin). See src/lib/editor/canonical-origin.ts.
   */
  readonly VITE_EDITOR_CANONICAL_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
