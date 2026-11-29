import { describe, it, expect } from "vitest";
import { resolveAppConfig, showsPageTitle } from "../app-config";
import type { Page } from "@/types";

const page = (overrides: Partial<Page> = {}) => ({ title: "Bachata Beyond 2026", ...overrides }) as Partial<Page>;

describe("resolveAppConfig", () => {
  it("turns session reminders on only with notifications, My schedule and a real festival time zone", () => {
    const live = page({
      app_mode: true,
      app_notifications: true,
      app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
      app_backend_anon_key: "sb_publishable_abc",
      app_push_public_key: "B" + "A".repeat(86),
      app_timezone: "Europe/Madrid",
    });
    expect(resolveAppConfig(live).reminders).toBe(true);
    expect(resolveAppConfig({ ...live, app_timezone: undefined }).reminders).toBe(false);
    expect(resolveAppConfig({ ...live, app_timezone: "Mars/Olympus" }).reminders).toBe(false);
    expect(resolveAppConfig({ ...live, app_my_schedule: false }).reminders).toBe(false);
    expect(resolveAppConfig({ ...live, app_push_public_key: "" }).reminders).toBe(false);
    expect(resolveAppConfig({ ...live, app_notifications: false }).reminders).toBe(false);
  });

  it("goes live with Notifications only with a valid backend and a valid VAPID key (one validator, Q4/Q5)", () => {
    const live = page({
      app_mode: true,
      app_notifications: true,
      app_wristbands: true,
      app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
      app_backend_anon_key: "sb_publishable_abc",
      app_push_public_key: "B" + "A".repeat(86),
    });
    expect(resolveAppConfig(live)).toMatchObject({ notifications: true, wristbands: true });
    // Right length and leading "B", but not an uncompressed P-256 point (first byte 0x05): the old regex let it through.
    const notAPoint = "BQ" + "A".repeat(85);
    expect(resolveAppConfig({ ...live, app_push_public_key: notAPoint })).toMatchObject({ notifications: false, pushPublicKey: "", wristbands: true });
    // A present but malformed backend: no backend, so neither backend plugin is live.
    expect(resolveAppConfig({ ...live, app_backend_url: "https://example.com/" })).toMatchObject({ backend: null, notifications: false, wristbands: false });
    expect(resolveAppConfig({ ...live, app_backend_anon_key: "sb_secret_abc" })).toMatchObject({ backend: null, notifications: false, wristbands: false });
  });

  it("is disabled unless app_mode is exactly true", () => {
    expect(resolveAppConfig(page()).enabled).toBe(false);
    expect(resolveAppConfig(page({ app_mode: true })).enabled).toBe(true);
  });

  it("applies app-like defaults", () => {
    const app = resolveAppConfig(page({ app_mode: true, color_background: "#080B17" }));
    expect(app).toMatchObject({
      homeLayout: "stacked",
      menuStyle: "theme",
      menuDepth: "all",
      headerStyle: "app",
      footerStyle: "compact",
      footerLinks: "icons",
      titleGlow: false,
      name: "Bachata Beyond 2026",
      shortName: "Bachata Beyond 2026",
      themeColor: "#080B17",
    });
    expect(app.icon).toBeUndefined();
  });

  it("uses stored values and ignores unknown enum values", () => {
    const app = resolveAppConfig(
      page({
        app_mode: true,
        app_home_layout: "overlay",
        app_menu_style: "bogus" as never,
        app_header_style: "site",
        app_footer_style: "full",
        app_footer_links: "contact",
        app_title_glow: true,
        app_name: "  BB26  ",
        app_short_name: "BB 2026",
        app_icon: "https://cdn.example/icon.png",
        app_theme_color: "#000000",
      }),
    );
    expect(app).toMatchObject({
      homeLayout: "overlay",
      menuStyle: "theme",
      headerStyle: "site",
      footerStyle: "full",
      footerLinks: "contact",
      titleGlow: true,
      name: "BB26",
      shortName: "BB 2026",
      icon: "https://cdn.example/icon.png",
      themeColor: "#000000",
    });
  });

  it("turns Teams & scores on only for app-mode pages that opt in", () => {
    expect(resolveAppConfig(page({ app_mode: true })).teams).toBe(false);
    expect(resolveAppConfig(page({ app_mode: true, app_teams: true })).teams).toBe(true);
    expect(resolveAppConfig(page({ app_mode: false, app_teams: true })).teams).toBe(false);
  });

  it("hides the scoreboard points only when Teams & scores is on and the page opts in", () => {
    expect(resolveAppConfig(page({ app_mode: true, app_teams: true })).scoresHidden).toBe(false);
    expect(resolveAppConfig(page({ app_mode: true, app_teams: true, app_scores_hidden: true })).scoresHidden).toBe(true);
    // No effect without the plugin on (nothing to hide).
    expect(resolveAppConfig(page({ app_mode: true, app_scores_hidden: true })).scoresHidden).toBe(false);
    expect(resolveAppConfig(page({ app_mode: false, app_teams: true, app_scores_hidden: true })).scoresHidden).toBe(false);
  });

  it("passes the saved hidden order only while the points are hidden", () => {
    const on = { app_mode: true, app_teams: true, app_scores_hidden_order: ["b", "a"] };
    expect(resolveAppConfig(page({ ...on, app_scores_hidden: true })).scoresHiddenOrder).toEqual(["b", "a"]);
    expect(resolveAppConfig(page(on)).scoresHiddenOrder).toEqual([]);
    expect(resolveAppConfig(page({ ...on, app_teams: false, app_scores_hidden: true })).scoresHiddenOrder).toEqual([]);
  });

  it("passes the image over hidden points only while the points are hidden", () => {
    const image = "https://cdn.example.com/cover.png";
    const on = { app_mode: true, app_teams: true, app_scores_hidden_image: ` ${image} ` };
    expect(resolveAppConfig(page({ ...on, app_scores_hidden: true })).scoresHiddenImage).toBe(image);
    // Points showing, or the plugin off: no image.
    expect(resolveAppConfig(page(on)).scoresHiddenImage).toBe("");
    expect(resolveAppConfig(page({ ...on, app_teams: false, app_scores_hidden: true })).scoresHiddenImage).toBe("");
  });

  it("strips markup from the title for the app name", () => {
    expect(resolveAppConfig(page({ title: "<strong>Neon</strong> Fest" })).name).toBe("Neon Fest");
  });

  it("reads the title glow for websites too (page titles are site-wide)", () => {
    expect(resolveAppConfig(page({ app_title_glow: true }))).toMatchObject({ enabled: false, titleGlow: true });
  });

  it("reads the home menu depth", () => {
    expect(resolveAppConfig(page({ app_mode: true, app_menu_depth: "top" })).menuDepth).toBe("top");
  });
});

describe("showsPageTitle", () => {
  it("follows the page's own setting, else app mode", () => {
    const web = resolveAppConfig(page());
    const app = resolveAppConfig(page({ app_mode: true }));
    expect(showsPageTitle(web, {})).toBe(false);
    expect(showsPageTitle(app, undefined)).toBe(true);
    expect(showsPageTitle(web, { show_page_title: true })).toBe(true);
    expect(showsPageTitle(app, { show_page_title: false })).toBe(false);
  });
});
