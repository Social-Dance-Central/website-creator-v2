/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Sentry DSN for the editor SPA. Unset disables client error tracking. */
  readonly VITE_SENTRY_DSN?: string;
  /** Client performance-tracing sample rate (0–1). Defaults to 0 (errors only). */
  readonly VITE_SENTRY_TRACES_SAMPLE_RATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
