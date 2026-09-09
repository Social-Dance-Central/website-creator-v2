import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App.tsx";
import { initSentryClient } from "./sentry.client.ts";
import "./index.css";
// Editor chrome (Layer A) tokens — scoped to [data-editor], never exported. See src/chrome.css.
import "./chrome.css";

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
