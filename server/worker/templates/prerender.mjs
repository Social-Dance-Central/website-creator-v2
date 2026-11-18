// Build-time program copied unchanged into each exported website. Its relative
// imports/files resolve inside the GENERATED project, not this repository.
// The root build also copies this asset beside compiled scaffold.js so production
// workers can read it. Exercise changes with generated-project.test.ts.
import { JSDOM } from "jsdom";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = join(__dirname, "dist");
// Scheduled blog posts (published with a future date) are prerendered here, OUTSIDE dist/ so
// they are never served as static files: server.js serves each page once its time has come.
// Always created (the Dockerfile copies it).
const scheduledDir = join(__dirname, "dist-scheduled");

/**
 * Join `route` under `distDir`, refusing to escape it. Routes derive from
 * untrusted content (child_pages/blog slugs); a slug like `../x` must not be
 * able to write outside the build's dist directory (mirrors local-fs-sink's
 * safeJoin in server/worker/services/local-fs-sink.ts).
 */
function safeRouteDir(route, baseDir = distDir) {
  const abs = join(baseDir, route);
  const rel = relative(baseDir, abs);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Refusing to write outside dist dir for route: ${route}`);
  }
  return abs;
}

// Install the DOM globals BEFORE importing the SSR bundle (see file header).
const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
  url: "https://example.com/",
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.self = dom.window;
try {
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
} catch {
  // Node exposes a read-only global 'navigator' on some versions — ignore if unsettable.
}

const { render, getRoutes, getScheduledRoutes } = await import("./dist-ssr/entry-server.js");

// Read the built client shell ONCE, up front — the "/" route overwrites it below.
const template = readFileSync(join(distDir, "index.html"), "utf8");
const ROOT_RE = /(<div id="root">)([\s\S]*?)(<\/div>)/;
// Per-route SEO region + <html lang> — replaced for EVERY route so inner pages stop
// inheriting the home page's <head> / lang.
const HEAD_RE = /(<!--ROUTE_HEAD:START-->)([\s\S]*?)(<!--ROUTE_HEAD:END-->)/;
const HTML_LANG_RE = /<html lang="[^"]*"/;

// The staff app (QR code wristbands plugin, pwa-assets.ts): the organizer screen installs
// as its own app, so dist/manage/index.html points at manage.webmanifest, its icon and
// its home-screen title instead of the attendee app's. Absent file = no staff app.
const MANAGE_MANIFEST = join(distDir, "manage.webmanifest");
const escapeAttr = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function withStaffAppHead(html) {
  if (!existsSync(MANAGE_MANIFEST)) return html;
  const manifest = JSON.parse(readFileSync(MANAGE_MANIFEST, "utf8"));
  const name = escapeAttr(manifest.short_name);
  return html
    .replace(/(<link rel="manifest" href=")[^"]*(")/, (_m, open, close) => open + "/manage.webmanifest" + close)
    .replace(/(<link rel="apple-touch-icon"[^>]*? href=")[^"]*(")/, (_m, open, close) => open + "/manage-icons/apple-touch-icon.png" + close)
    .replace(/(<meta name="apple-mobile-web-app-title" content=")[^"]*(")/, (_m, open, close) => open + name + close);
}

const routes = getRoutes();
const scheduledRoutes = typeof getScheduledRoutes === "function" ? getScheduledRoutes() : [];
const failedRoutes = [];
let prerendered = 0;
mkdirSync(scheduledDir, { recursive: true });
for (const route of [...routes, ...scheduledRoutes]) {
  const scheduled = scheduledRoutes.includes(route) && !routes.includes(route);
  let html;
  try {
    const { html: appHtml, head, lang } = await render(route);
    // Function replacers so `$` in appHtml/head is not treated as a special pattern.
    html = template
      .replace(ROOT_RE, (_m, open, _inner, close) => open + appHtml + close)
      .replace(HEAD_RE, (_m, open, _inner, close) => open + "\n    " + head + "\n    " + close)
      .replace(HTML_LANG_RE, '<html lang="' + String(lang).replace(/"/g, "") + '"');
    prerendered++;
  } catch (err) {
    console.error("[prerender] Failed to render " + route + " — writing CSR shell:", err);
    failedRoutes.push(route);
    html = template;
  }
  let outDir;
  try {
    outDir = route === "/" ? distDir : safeRouteDir(route, scheduled ? scheduledDir : distDir);
  } catch (err) {
    console.error("[prerender] Refusing to write route " + route + " — path escapes dist dir:", err);
    if (!failedRoutes.includes(route)) failedRoutes.push(route);
    continue;
  }
  if (route === "/manage") html = withStaffAppHead(html);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "index.html"), html);
}

// Prerender dist/404.html — the hard 404 body served by server.js for unknown paths.
// A multi-segment sentinel path is guaranteed to fall through to the <Route path="*">
// NotFound route, so we always render the real 404 page (not a /:slug placeholder).
// NotFound reads no route params, so this markup matches whatever the client hydrates.
try {
  const { html: appHtml, head, lang } = await render("/__404__/__");
  const html404 = template
    .replace(ROOT_RE, (_m, open, _inner, close) => open + appHtml + close)
    .replace(HEAD_RE, (_m, open, _inner, close) => open + "\n    " + head + "\n    " + close)
    .replace(HTML_LANG_RE, '<html lang="' + String(lang).replace(/"/g, "") + '"');
  writeFileSync(join(distDir, "404.html"), html404);
} catch (err) {
  console.error("[prerender] Failed to render 404.html — writing CSR shell:", err);
  failedRoutes.push("404.html");
  writeFileSync(join(distDir, "404.html"), template);
}

console.log(
  "[prerender] Wrote " + (routes.length + scheduledRoutes.length) + " route(s), " + prerendered + " prerendered" +
    (scheduledRoutes.length > 0 ? " (" + scheduledRoutes.length + " scheduled, in dist-scheduled/)." : "."),
);

// A route that fell back to the client-rendered shell ships a page with an empty
// #root: crawlers and first paint see nothing, and per-route <head> SEO is gone.
// That is a broken build, so fail it here rather than deploying a site that only
// looks fine to a browser with JavaScript enabled.
if (failedRoutes.length > 0) {
  console.error(
    "[prerender] BUILD FAILED — " + failedRoutes.length + " of " + (routes.length + scheduledRoutes.length + 1) +
      " page(s) fell back to the CSR shell: " + failedRoutes.join(", ") +
      ". Fix the render error above; a shell-only page has an empty #root and no SEO head."
  );
  process.exit(1);
}
