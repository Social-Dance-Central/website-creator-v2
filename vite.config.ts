import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const editorStoreRuntime = env.VITE_YJS_EDITOR === "true"
    ? "./src/store/editor-store-runtime.yjs.ts"
    : "./src/store/editor-store-runtime.ts";

  return {
    plugins: [react(), tailwindcss()],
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
