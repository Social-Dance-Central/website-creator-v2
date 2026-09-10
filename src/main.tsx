import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App.tsx";
import { initSentryClient } from "./sentry.client.ts";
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
if (canonicalOrigin && window.location.origin !== canonicalOrigin) {
  window.location.replace(
    canonicalOrigin +
      window.location.pathname +
      window.location.search +
      window.location.hash,
  );
}

// Editor-only error tracking. No-op without VITE_SENTRY_DSN; never exported.
initSentryClient();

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
