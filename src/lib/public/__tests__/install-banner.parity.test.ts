// @vitest-environment node
/**
 * @file install-banner.parity.test.ts
 * Two small hand mirrors around the install banner that live in files that cannot import each other:
 *  - the exported index.html captures Chrome's `beforeinstallprompt` (it can fire before React loads)
 *    exactly when the app shows the banner (`resolveAppConfig().installBanner`); scaffold.ts spells
 *    the rule as `isApp && app_install_banner !== false`;
 *  - the banner's default icon is the 192px home-screen icon the export writes
 *    (`PWA_ICON_PATHS.icon192`, server/worker/services/pwa-assets.ts).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveAppConfig } from "../app-config";
import { PWA_ICON_PATHS } from "../../../../server/worker/services/pwa-assets";
import { generateIndexHtml } from "../../../../server/worker/templates/scaffold";
import type { Page } from "@/types";

const CASES: Record<string, Record<string, unknown>> = {
  "website (no app mode)": { title: "T" },
  "website with the banner flag set": { title: "T", app_install_banner: true },
  "app, banner unset": { title: "T", app_mode: true },
  "app, banner on": { title: "T", app_mode: true, app_install_banner: true },
  "app, banner off": { title: "T", app_mode: true, app_install_banner: false },
  "app, banner null": { title: "T", app_mode: true, app_install_banner: null },
  "app mode as a string": { title: "T", app_mode: "true" },
};

describe("install banner: index.html capture <-> in-app banner", () => {
  for (const [label, page] of Object.entries(CASES)) {
    it(`captures beforeinstallprompt iff the app shows the banner (${label})`, () => {
      const html = generateIndexHtml(page);
      const captured = html.includes('addEventListener("beforeinstallprompt"');
      expect(captured).toBe(resolveAppConfig(page as Partial<Page>).installBanner);
    });
  }
});

describe("install banner default icon <-> exported home-screen icon", () => {
  it("AppInstallBanner defaults to PWA_ICON_PATHS.icon192", () => {
    const source = readFileSync(join(process.cwd(), "src/components/public/AppInstallBanner.tsx"), "utf8");
    expect(/iconUrl = "([^"]+)"/.exec(source)?.[1]).toBe(PWA_ICON_PATHS.icon192);
  });
});
