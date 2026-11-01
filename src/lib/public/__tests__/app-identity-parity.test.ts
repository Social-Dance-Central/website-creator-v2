// @vitest-environment node
/**
 * Parity of the app identity: the in-app config (resolveAppConfig), the manifest
 * (resolvePwaConfig), the exported index.html head (generateIndexHtml), the wristband
 * profile page (profilePageConfig) and the reminder fallback title all read ONE rule,
 * `resolveAppIdentity` (server/shared/app-identity.ts). Owner decisions of 2026-11-01
 * (Q7–Q10): no 12-character cut, plain text everywhere, trimmed names with blank values
 * ignored, one theme / splash colour rule. Every surface must show the same values.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ManageLayout } from "@/components/public/manage/ManageLayout";
import { resolveAppConfig } from "../app-config";
import { resolveAppIdentity, type AppIdentityPage } from "@shared/app-identity";
import { resolvePwaConfig } from "../../../../server/worker/services/pwa-assets";
import { generateIndexHtml, profilePageConfig } from "../../../../server/worker/templates/scaffold";
import { buildReminderPlan } from "../../../../server/worker/services/reminder-plan";
import type { Page } from "@/types";

const CASES: Record<string, AppIdentityPage> = {
  "title only": { title: "Bachata Beyond 2026" },
  "rich title": { title: "<b>Bachata</b> **Beyond** &amp; Friends  2026" },
  "no title": {},
  "app name": { title: "T", app_name: "  Bachata Beyond  " },
  "app + short name": { title: "T", app_name: "Bachata Beyond", app_short_name: " BB26 " },
  "blank names": { title: "Bachata Beyond 2026", app_name: "  ", app_short_name: " " },
  "markup-only names": { title: "Fest", app_name: "<b> </b>", app_short_name: "** **" },
  "html-unsafe names": { title: "T", app_name: `B&B "26" <x>`, app_short_name: `<B&B>` },
  "hex colours": { title: "T", app_theme_color: "#112233", app_splash_color: "#445566", color_background: "#ffffff" },
  "triplet colours": { title: "T", app_theme_color: " 10 50% 40% ", app_splash_color: "20 30% 40%", color_background: "25 33% 95%" },
  "unsafe colours": { title: "T", app_theme_color: "red;}body{x", app_splash_color: "url(x)", color_background: "#zzz" },
  "unsafe app colours, valid background": { title: "T", app_theme_color: "url(x)", app_splash_color: "red;}", color_background: "#000000" },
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

/** The reminder title of an untitled session (falls back to the app's name). */
function reminderFallbackTitle(page: AppIdentityPage): string | undefined {
  const plan = buildReminderPlan(
    {
      ...page,
      app_mode: true,
      app_notifications: true,
      app_timezone: "Europe/Madrid",
      sections: [{ id: "sched", type: "schedule", content: { days: [{ id: "d", date: "2027-03-26" }], sessions: [{ id: "s", dayId: "d", start: "18:00" }] } }],
    },
    { backendOk: true, pushKeyOk: true },
  );
  return plan.sessions[0]?.title;
}

describe("app identity: one rule, every surface agrees", () => {
  for (const [label, page] of Object.entries(CASES)) {
    it(`app, manifest, iOS head, profile page and reminders agree (${label})`, () => {
      const identity = resolveAppIdentity(page);

      const app = resolveAppConfig({ app_mode: true, ...(page as Partial<Page>) });
      const manifest = resolvePwaConfig(page as Record<string, unknown>);
      const h = head(page);

      // Names: one string per role on every surface.
      expect(app.name).toBe(identity.name);
      expect(manifest.name).toBe(identity.name);
      expect(profilePageConfig(page as Record<string, unknown>).siteName).toBe(identity.name);
      expect(reminderFallbackTitle(page)).toBe(identity.name);
      expect(app.shortName).toBe(identity.shortName);
      expect(manifest.shortName).toBe(identity.shortName);
      expect(unescape(h.iosTitle)).toBe(identity.shortName);

      // Colours: the same theme / splash colour in the app, the manifest and the head.
      expect(app.themeColor).toBe(identity.themeColor);
      expect(manifest.themeColor).toBe(identity.themeColor);
      expect(h.themeColor).toBe(identity.themeColor);
      expect(app.splashColor).toBe(identity.splashColor);
      expect(manifest.splashColor).toBe(identity.splashColor);
      expect(manifest.backgroundColor).toBe(identity.backgroundColor);

      expect(app.icon).toBe(identity.icon);
      expect(manifest.iconRef).toBe(identity.iconRef);
    });
  }
});

describe("app identity: the surfaces outside the config / manifest / head chain read the same rule", () => {
  it("/manage header shows resolveAppIdentity(page).name for every case", () => {
    for (const [label, page] of Object.entries(CASES)) {
      const html = renderToStaticMarkup(
        createElement(ManageLayout, { page: page as Partial<Page>, session: null, onSignOut: () => undefined, children: null }),
      );
      const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
      expect(unescape(h1), label).toBe(resolveAppIdentity(page).name);
    }
  });

  // The editor-only surfaces are heavy components (their behaviour is covered in their own
  // tests); guard them here at the source: each resolves the name through the resolver and
  // never re-derives it with a bare `||` / `??`.
  const SURFACES = [
    "src/components/public/manage/ManageLayout.tsx",
    "src/components/editor/panels/advanced/app-backend-group.tsx", // sign-in email sender / subject
    "src/components/editor/panels/notifications/NotificationsPanel.tsx", // print-sheet title
  ];
  for (const file of SURFACES) {
    it(`${file} resolves the app name with resolveAppIdentity`, () => {
      const source = readFileSync(resolve(__dirname, "../../../../", file), "utf8");
      expect(source).toContain("resolveAppIdentity(page)");
      expect(source).not.toMatch(/app_name\s*(\|\||\?\?)\s*(page\.)?title/);
    });
  }
});

describe("app identity rules (owner decisions 2026-11-01)", () => {
  it("Q7: the short name is never cut (app_short_name, else the full name)", () => {
    expect(resolveAppIdentity({ title: "Bachata Beyond Festival 2026" }).shortName).toBe("Bachata Beyond Festival 2026");
    expect(resolveAppIdentity({ title: "T", app_name: "Bachata Beyond Festival" }).shortName).toBe("Bachata Beyond Festival");
    expect(resolveAppIdentity({ title: "T", app_name: "Bachata Beyond", app_short_name: "BB26" }).shortName).toBe("BB26");
  });

  it("Q8: every name is plain text (tags, inline markdown and entities stripped)", () => {
    const id = resolveAppIdentity({ title: "<b>Bachata</b> **Beyond** &amp; Co" });
    expect(id.name).toBe("Bachata Beyond & Co");
    expect(id.shortName).toBe("Bachata Beyond & Co");
    expect(resolveAppIdentity({ title: "T", app_name: "<i>Fest</i>", app_short_name: "*BB*" })).toMatchObject({ name: "Fest", shortName: "BB" });
  });

  it("Q9: names are trimmed and blank values fall through to the next candidate", () => {
    expect(resolveAppIdentity({ title: "  Fest  " }).name).toBe("Fest");
    expect(resolveAppIdentity({ title: "Fest", app_name: "   " })).toMatchObject({ name: "Fest", shortName: "Fest" });
    expect(resolveAppIdentity({ title: "Fest", app_name: "  Beyond  ", app_short_name: "\t \n" })).toMatchObject({ name: "Beyond", shortName: "Beyond" });
    expect(resolveAppIdentity({ title: "   " }).name).toBe("App");
    expect(resolveAppIdentity({ title: "Fest", app_name: "<b> </b>" }).name).toBe("Fest");
  });

  it("Q10: theme = app theme colour || page background || hsl(25 33% 95%); splash = app splash colour || page background || #ffffff", () => {
    expect(resolveAppIdentity({ app_theme_color: "10 50% 40%", app_splash_color: "#123456" })).toMatchObject({
      themeColor: "hsl(10 50% 40%)",
      splashColor: "#123456",
    });
    // Invalid app colours fall back to the (validated) page background.
    expect(resolveAppIdentity({ app_theme_color: "url(x)", app_splash_color: "red;}", color_background: "#000000" })).toMatchObject({
      themeColor: "#000000",
      splashColor: "#000000",
      backgroundColor: "#000000",
    });
    // No usable colour at all: the defaults.
    expect(resolveAppIdentity({ app_theme_color: "  ", color_background: "#zzz" })).toMatchObject({
      themeColor: "hsl(25 33% 95%)",
      splashColor: "#ffffff",
      backgroundColor: "#ffffff",
    });
    expect(resolveAppIdentity({})).toMatchObject({ themeColor: "hsl(25 33% 95%)", splashColor: "#ffffff" });
  });
});
