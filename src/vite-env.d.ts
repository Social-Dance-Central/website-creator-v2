/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Sentry DSN for the editor SPA. Unset disables client error tracking. */
  readonly VITE_SENTRY_DSN?: string;
  /** Client performance-tracing sample rate (0–1). Defaults to 0 (errors only). */
  readonly VITE_SENTRY_TRACES_SAMPLE_RATE?: string;
  /**
   * Git short SHA identifying this build, injected at build time via
   * vite.config.ts `define`. Shared with @sentry/vite-plugin's
   * `release.name` so uploaded sourcemaps match the reported release.
   */
  readonly VITE_SENTRY_RELEASE?: string;
  /**
   * Canonical editor origin (e.g. https://websitecreator.socialdancecentral.com).
   * Pins the magic-link auth flow to one host so the per-origin Supabase session
   * is not split across hostnames. Unset in local dev (falls back to
   * window.location.origin). See src/lib/editor/canonical-origin.ts.
   */
  readonly VITE_EDITOR_CANONICAL_ORIGIN?: string;
  /**
   * When exactly `"true"`, mounts the Y.Doc-backed collaborative editor store
   * instead of the default Immer store. Default OFF. See
   * src/lib/editor/yjs/flag.ts.
   */
  readonly VITE_YJS_EDITOR?: string;
  /**
   * Websocket URL of the C3b Hocuspocus collab service (e.g.
   * wss://collab.example.com). Only consumed in the flag-ON provider path;
   * unset falls back to `ws://localhost:1234` for local dev. See
   * src/lib/editor/yjs/collab-provider.ts.
   */
  readonly VITE_COLLAB_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
