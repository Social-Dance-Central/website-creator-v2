import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@shared": path.resolve(import.meta.dirname, "./server/shared"),
    },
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
});
