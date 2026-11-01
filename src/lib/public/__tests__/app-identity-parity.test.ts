// @vitest-environment node
/**
 * 3-way parity of the app identity (Wave 1.2 of the 2026-10-31 quality audit): the
 * in-app config (resolveAppConfig), the manifest (resolvePwaConfig) and the exported
 * index.html head (generateIndexHtml) all read `resolveAppIdentity`
 * (server/shared/app-identity.ts). Each surface must show exactly its identity field,
 * and the places where the three still DISAGREE are pinned below so a change to any of
 * them is a deliberate, reviewed decision (owner questions in the PR).
 */
import { describe, expect, it } from "vitest";
import { resolveAppConfig } from "../app-config";
import { resolveAppIdentity, type AppIdentityPage } from "@shared/app-identity";
import { resolvePwaConfig } from "../../../../server/worker/services/pwa-assets";
import { generateIndexHtml } from "../../../../server/worker/templates/scaffold";
import type { Page } from "@/types";

const CASES: Record<string, AppIdentityPage> = {
  "title only": { title: "Bachata Beyond 2026" },
  "rich title": { title: "<b>Bachata</b> **Beyond** &amp; Friends  2026" },
  "no title": {},
  "app name": { title: "T", app_name: "  Bachata Beyond  " },
  "app + short name": { title: "T", app_name: "Bachata Beyond", app_short_name: " BB26 " },
  "blank names": { title: "Bachata Beyond 2026", app_name: "  ", app_short_name: " " },
  "html-unsafe names": { title: "T", app_name: `B&B "26" <x>`, app_short_name: `<B&B>` },
  "hex colours": { title: "T", app_theme_color: "#112233", app_splash_color: "#445566", color_background: "#ffffff" },
  "triplet colours": { title: "T", app_theme_color: " 10 50% 40% ", app_splash_color: "20 30% 40%", color_background: "25 33% 95%" },
  "unsafe colours": { title: "T", app_theme_color: "red;}body{x", app_splash_color: "url(x)", color_background: "#zzz" },
  "blank colours": { title: "T", app_theme_color: "  ", app_splash_color: "", color_background: "" },
  "icon + logo": { title: "T", app_icon: " https://cdn.test/icon.png ", logo: "https://cdn.test/logo.png" },
  "logo only": { title: "T", logo: " https://cdn.test/logo.png " },
};

function head(page: AppIdentityPage) {
  const html = generateIndexHtml({ ...page, app_mode: true } as Record<string, unknown>).split("\n");
  const attr = (needle: string) => html.find((l) => l.includes(needle))?.match(/content="([^"]*)"/)?.[1];
  return { themeColor: attr('name="theme-color"'), iosTitle: attr("apple-mobile-web-app-title") };
}

const unescape = (s: string | undefined) =>
  s?.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

describe("app identity: one resolver, three surfaces", () => {
  for (const [label, page] of Object.entries(CASES)) {
    it(`every surface shows its identity field (${label})`, () => {
      const identity = resolveAppIdentity(page);

      const app = resolveAppConfig({ app_mode: true, ...(page as Partial<Page>) });
      expect({ name: app.name, shortName: app.shortName, icon: app.icon, themeColor: app.themeColor, splashColor: app.splashColor })
        .toEqual(identity.inApp);

      expect(resolvePwaConfig(page as Record<string, unknown>)).toEqual(identity.manifest);

      const h = head(page);
      expect(h.themeColor).toBe(identity.head.themeColor);
      expect(unescape(h.iosTitle)).toBe(identity.head.iosTitle);
    });
  }

  it("pins where the surfaces disagree today (owner questions, see app-identity.ts)", () => {
    const view = (page: AppIdentityPage) => {
      const id = resolveAppIdentity(page);
      return {
        inAppName: id.inApp.name,
        manifestName: id.manifest.name,
        inAppShortName: id.inApp.shortName,
        manifestShortName: id.manifest.shortName,
        iosTitle: id.head.iosTitle,
        inAppThemeColor: id.inApp.themeColor,
        manifestThemeColor: id.manifest.themeColor,
        headThemeColor: id.head.themeColor,
      };
    };
    // Short name: the manifest cuts the name to 12 characters, the iOS title never does.
    expect(view({ title: "Bachata Beyond 2026" })).toMatchObject({
      manifestShortName: "Bachata Beyo",
      iosTitle: "Bachata Beyond 2026",
    });
    // Title markup: plain text in the app, tags-only stripping in the manifest, raw on iOS.
    expect(view({ title: "<b>Bachata</b> **Beyond** &amp; Co" })).toMatchObject({
      inAppName: "Bachata Beyond & Co",
      manifestName: "Bachata **Beyond** &amp; Co",
      iosTitle: "<b>Bachata</b> **Beyond** &amp; Co",
    });
    // A blank app name of spaces: ignored by the app and the manifest, shown on iOS.
    expect(view({ title: "Fest", app_name: "   " })).toMatchObject({ inAppName: "Fest", manifestName: "Fest", iosTitle: "   " });
    // Theme colour: raw in the app (editor picker default), toCssColor elsewhere with different fallbacks.
    expect(view({ title: "T", app_theme_color: "10 50% 40%" })).toMatchObject({
      inAppThemeColor: "10 50% 40%",
      manifestThemeColor: "hsl(10 50% 40%)",
      headThemeColor: "hsl(10 50% 40%)",
    });
    expect(view({ title: "T", app_theme_color: "url(x)", color_background: "#000000" })).toMatchObject({
      manifestThemeColor: "hsl(25 33% 95%)", // the default page colour, not the page background
      headThemeColor: "#000000", // the page background
    });
    expect(view({ title: "T" })).toMatchObject({
      inAppThemeColor: undefined,
      manifestThemeColor: "#ffffff",
      headThemeColor: "hsl(25 33% 95%)",
    });
  });
});
