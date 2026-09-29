import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App.tsx";
import { initSentryClient } from "./sentry.client.ts";
import { installChunkReloadListener } from "./lib/lazy-with-reload.ts";
import { installLockRejectionSuppressor } from "./install-lock-rejection-suppressor.ts";
import { getEditorCanonicalOrigin } from "./lib/editor/canonical-origin.ts";
import "./index.css";
// Editor chrome (Layer A) tokens — scoped to [data-editor], never exported. See src/chrome.css.
import "./chrome.css";

// Canonical-host guard: consolidate every visit onto ONE origin before the auth
// flow (or anything else) runs. The editor is served on multiple hostnames; the
// Supabase session lives in per-origin localStorage, so a magic-link login that
// completes on a non-canonical host is lost the moment Cloudflare 301-redirects
// to canonical. Unlike that server 301, this client redirect preserves the URL
// #fragment (the implicit-flow access token), so it is safe mid-callback. No-op
// in local dev (var unset) or when already on the canonical origin.
const canonicalOrigin = getEditorCanonicalOrigin();
const isRedirectingToCanonical =
  !!canonicalOrigin && window.location.origin !== canonicalOrigin;
if (isRedirectingToCanonical) {
  window.location.replace(
    canonicalOrigin +
      window.location.pathname +
      window.location.search +
      window.location.hash,
  );
}

// Only boot the app when we are staying on this origin. When the guard above is
// redirecting to the canonical host, skip Sentry init and the React mount so the
// app does not briefly boot (and start its auth flow) on an origin we are about
// to leave. `window.location.replace` does not halt synchronous execution, so
// without this guard the app would mount for the split second before navigation.
if (!isRedirectingToCanonical) {
  // Editor-only error tracking. No-op without VITE_SENTRY_DSN; never exported.
  initSentryClient();

  // Recover from stale chunk hashes after a deploy: reload once (guarded) when a
  // modulepreload/dynamic import fails, instead of surfacing an unhandled error.
  installChunkReloadListener();

  // Silence the benign Supabase auth Web Locks "steal" rejection (background
  // token-refresh lock contention) so it stops polluting the console. Registered
  // before mount so it catches refresh-triggered rejections. See
  // install-lock-rejection-suppressor.ts.
  installLockRejectionSuppressor();

  const root = document.getElementById("root");
  if (!root) throw new Error("Root element not found");

  createRoot(root).render(
    <StrictMode>
      <Sentry.ErrorBoundary
        fallback={
          <div style={{ padding: "2rem", fontFamily: "sans-serif" }}>
            <h1>Something went wrong.</h1>
            <p>The editor hit an unexpected error. Try reloading the page.</p>
          </div>
        }
      >
        <App />
      </Sentry.ErrorBoundary>
    </StrictMode>,
  );
}
