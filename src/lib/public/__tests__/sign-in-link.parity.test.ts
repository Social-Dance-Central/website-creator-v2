// @vitest-environment node
/**
 * The attendee sign-in link is written in three places that cannot import each other at runtime: the
 * Supabase email template (`SIGN_IN_LINK`, typed by hand into every festival project), the text quoted in
 * supabase-app/README.md, and the app's reader (`readLoginLinkToken`). A rename on one side would make the
 * emailed links open the app and do nothing. This pins them together: the rendered template link, with
 * Supabase's placeholders filled in, must hand the token to the reader. The link starts at the admin-set
 * `{{ .SiteURL }}`, never the requester's `{{ .RedirectTo }}` (SEC-APP-8). The exported app's head script
 * (scaffold.ts) takes the fragment out of the address bar before any analytics runs and hands it over in
 * `window[LOGIN_LINK_HANDOFF]` (SEC-APP-3): its parameter and variable are pinned here too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { SIGN_IN_LINK } from "@/lib/editor/app-backend-email";
import { LOGIN_LINK_PARAM, readLoginLinkToken, takeLoginLinkToken } from "../attendee-account";
import { LOGIN_LINK_HANDOFF } from "../login-link-handoff";
import { generateIndexHtml } from "../../../../server/worker/templates/scaffold";

/** What Supabase does with the template: fills `{{ .SiteURL }}` and `{{ .TokenHash }}`. */
const render = (template: string, siteUrl: string, tokenHash: string) =>
  template.replace("{{ .SiteURL }}", siteUrl).replace("{{ .TokenHash }}", tokenHash);

describe("attendee sign-in link parity", () => {
  const TOKEN = "pkce_3f9a1c7e5d2b4a68c0e1f2a3b4c5d6e7";

  it("the rendered template link carries the token in the fragment the app reads", () => {
    for (const siteUrl of ["https://app.festival.test/", "https://app.festival.test/?lang=es", "https://app.festival.test"]) {
      const link = render(SIGN_IN_LINK, siteUrl, TOKEN);
      expect(readLoginLinkToken(new URL(link).hash)).toBe(TOKEN);
    }
  });

  it("is built from the admin-set Site URL and the parameter name the app reads", () => {
    expect(SIGN_IN_LINK).toBe(`{{ .SiteURL }}#${LOGIN_LINK_PARAM}={{ .TokenHash }}`);
    expect(SIGN_IN_LINK).not.toContain("RedirectTo");
  });

  it("is the link supabase-app/README.md tells the admin to paste", () => {
    const readme = readFileSync(join(process.cwd(), "supabase-app/README.md"), "utf8");
    expect(readme).toContain(`\`${SIGN_IN_LINK}\``);
    expect(readme).not.toContain("{{ .RedirectTo }}#");
  });
});

describe("the exported head hands the link over before any analytics runs (SEC-APP-3)", () => {
  const TOKEN = "pkce_3f9a1c7e5d2b4a68c0e1f2a3b4c5d6e7";
  const ANALYTICS = {
    title: "Fest",
    app_mode: true,
    posthog_enabled: true,
    posthog_api_key: "phc_abcdefghijklmnopqrstuvwxyz0123456789ABCDEF",
    meta_pixel_enabled: true,
    meta_pixel_id: "1234567890",
    google_tags_enabled: true,
    ga4_measurement_id: "G-ABCDEF1234",
  };
  const headScript = (html: string) => /<script>\s*(\(function \(\) \{\s*try \{\s*var hash = location\.hash;[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

  /** A browser for the inline script: the address bar, history and the window. */
  function browser(href: string) {
    const url = new URL(href);
    const win: Record<string, unknown> = {};
    const location = { get hash() { return url.hash; }, get pathname() { return url.pathname; }, get search() { return url.search; } };
    const history = {
      state: { idx: 3 },
      replaceState: (_state: unknown, _title: string, next: string) => {
        const moved = new URL(next, url);
        url.hash = moved.hash;
        url.pathname = moved.pathname;
        url.search = moved.search;
      },
    };
    win.location = location;
    win.history = history;
    return { url, win, sandbox: { window: win, location, history } };
  }

  it("runs first in <head>: before the PostHog, Meta and Google snippets", () => {
    const html = generateIndexHtml(ANALYTICS);
    const at = html.indexOf(headScript(html));
    expect(headScript(html)).not.toBe("");
    for (const marker of ["posthog.init(", "window.__metaPixelId", "Google tags"]) {
      expect(html).toContain(marker);
      expect(at).toBeLessThan(html.indexOf(marker));
    }
    expect(at).toBeLessThan(html.indexOf("<!--ROUTE_HEAD:START-->"));
    // Only the app shell carries it (the sign-in link opens the published app).
    expect(headScript(generateIndexHtml({ title: "Fest" }))).toBe("");
  });

  it("the rendered template link leaves the address bar at once, and the app takes the token from the handoff once", () => {
    const html = generateIndexHtml(ANALYTICS);
    const link = render(SIGN_IN_LINK, "https://app.festival.test/?lang=es", TOKEN);
    const { url, win, sandbox } = browser(link);
    runInNewContext(headScript(html), sandbox);
    // What analytics would read from now on: no token anywhere in the URL.
    expect(url.href).toBe("https://app.festival.test/?lang=es");
    expect(url.href).not.toContain(TOKEN);
    expect(win[LOGIN_LINK_HANDOFF]).toBe("#" + LOGIN_LINK_PARAM + "=" + TOKEN);
    const app = win as unknown as Pick<Window, "location" | "history">;
    expect(takeLoginLinkToken(app)).toBe(TOKEN);
    expect(takeLoginLinkToken(app)).toBeNull();
  });

  it("leaves every other address alone", () => {
    const html = generateIndexHtml(ANALYTICS);
    const { url, win, sandbox } = browser("https://app.festival.test/schedule#day-2");
    runInNewContext(headScript(html), sandbox);
    expect(url.href).toBe("https://app.festival.test/schedule#day-2");
    expect(win[LOGIN_LINK_HANDOFF]).toBeUndefined();
  });
});
