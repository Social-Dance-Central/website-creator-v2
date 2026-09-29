import { defineConfig, loadEnv, type PluginOption } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { execSync } from "child_process";
import path from "path";

/**
 * The short commit SHA used as the Sentry release id. Prefers the CI/Railway
 * build-time env var (declared as an ARG in the Dockerfile build stage); falls
 * back to a local `git` call for dev builds; returns "dev" when neither is
 * available so `defineConfig` never throws inside the container.
 */
function resolveSentryRelease(): string {
  const railwaySha = process.env.RAILWAY_GIT_COMMIT_SHA?.trim();
  if (railwaySha) return railwaySha.slice(0, 7);

  try {
    return execSync("git rev-parse --short HEAD").toString().trim();
  } catch {
    return "dev";
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const editorStoreRuntime = env.VITE_YJS_EDITOR === "true"
    ? "./src/store/editor-store-runtime.yjs.ts"
    : "./src/store/editor-store-runtime.ts";

  // Sentry release id: the git short SHA, shared between the client init
  // (VITE_SENTRY_RELEASE) and the upload plugin's `release.name` below, so
  // uploaded sourcemaps match the release reported by the running app.
  //
  // Resolve env-var first (mirrors server/shared/sentry.ts): Railway injects
  // RAILWAY_GIT_COMMIT_SHA at build time. The Docker build stage has no git
  // binary and .dockerignore excludes .git/, so `git rev-parse` would throw
  // there — fall back to it only for local dev, and to "dev" as a last resort
  // so config load never fails.
  const sentryRelease = resolveSentryRelease();

  // EXPORT-SAFETY: @sentry/vite-plugin is a devDependency used only to upload
  // sourcemaps for THIS editor build. It must never run (or be present) when
  // building an exported customer site — see src/sentry.client.ts. Gate it on
  // a production build (`command === "build"` + mode === "production") AND a
  // present SENTRY_AUTH_TOKEN, so it's a no-op (absent from the plugins array)
  // for local/dev builds and for contributors without the token.
  const sentryPlugin: PluginOption[] =
    command === "build" && mode === "production" && process.env.SENTRY_AUTH_TOKEN
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG ?? "socialdance",
            project: process.env.SENTRY_PROJECT ?? "editor",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: sentryRelease },
            sourcemaps: { filesToDeleteAfterUpload: ["**/*.map"] },
          }),
        ]
      : [];

  return {
    define: {
      "import.meta.env.VITE_SENTRY_RELEASE": JSON.stringify(sentryRelease),
    },
    build: {
      sourcemap: true,
    },
    plugins: [react(), tailwindcss(), ...sentryPlugin],
    resolve: {
      alias: [
        {
          find: "@/store/editor-store-runtime",
          replacement: path.resolve(import.meta.dirname, editorStoreRuntime),
        },
        { find: "@", replacement: path.resolve(import.meta.dirname, "./src") },
        { find: "@shared", replacement: path.resolve(import.meta.dirname, "./server/shared") },
      ],
    },
    server: {
      port: 8080,
      host: "::",
      // Poll the filesystem for changes. Native fs events are unreliable in some
      // sandboxed / containerized dev environments (the watcher never fires, so
      // HMR goes stale and edits require a manual server restart). Polling detects
      // changes regardless, which also bumps each module's URL so the browser
      // refetches instead of serving a cached copy.
      watch: { usePolling: true, interval: 300 },
    },
  };
});
