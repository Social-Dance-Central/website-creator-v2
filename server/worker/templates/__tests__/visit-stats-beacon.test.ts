// @vitest-environment node
// The published site's page-view beacon (VISIT_STATS_JS in scaffold.ts): baked only with a
// config, and what it sends from a page load, in-site navigations and /manage.
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));
vi.mock("../../config/env.js", () => ({ env: envMock }));

import { generateIndexHtml } from "../scaffold.js";
import { visitStatsConfig } from "../../services/webapp-generator.js";

const PAGE = "123e4567-e89b-12d3-a456-426614174000";
const ENDPOINT = "https://stats.example/hit";

function beaconScript(html: string): string {
  const match = /<script>\s*(window\.__SDC_STATS__[\s\S]*?)<\/script>/.exec(html);
  if (!match?.[1]) throw new Error("no beacon script");
  return match[1];
}

/** Runs the script against a minimal browser; returns what it sent and a navigate(). */
function run(html: string, { url = "https://site.example/", referrer = "", webdriver = false } = {}) {
  const sent: Array<Record<string, unknown>> = [];
  const timers: Array<() => void> = [];
  const listeners: Record<string, () => void> = {};
  let onClick: ((event: unknown) => void) | undefined;
  const location = new URL(url);
  const history = {
    pushState(_s: unknown, _t: string, next: string) { const u = new URL(next, location); location.pathname = u.pathname; location.search = u.search; },
    replaceState(_s: unknown, _t: string, next: string) { const u = new URL(next, location); location.pathname = u.pathname; location.search = u.search; },
  };
  const window: Record<string, unknown> = {
    addEventListener: (name: string, fn: () => void) => { listeners[name] = fn; },
  };
  runInNewContext(beaconScript(html), {
    window,
    location,
    history,
    document: {
      referrer,
      addEventListener: (name: string, fn: (event: unknown) => void) => { if (name === "click") onClick = fn; },
    },
    navigator: {
      language: "es-ES",
      maxTouchPoints: 5,
      webdriver,
      sendBeacon: (endpoint: string, body: string) => { sent.push({ endpoint, ...JSON.parse(body) as Record<string, unknown> }); return true; },
    },
    setTimeout: (fn: () => void) => { timers.push(fn); },
    URL,
    URLSearchParams,
    JSON,
    String,
  });
  const flush = () => { while (timers.length) timers.shift()?.(); };
  return {
    sent,
    navigate(path: string) { history.pushState(null, "", path); flush(); },
    back(path: string) { location.pathname = path; listeners.popstate?.(); flush(); },
    /** A tap on an <a href> (resolved like a browser does), possibly inside other elements. */
    tap(href: string) {
      const link = { tagName: "A", href: new URL(href, location).href };
      onClick?.({ composedPath: () => [{ tagName: "SPAN" }, link, { tagName: "DIV" }] });
    },
  };
}

const html = () => generateIndexHtml({ title: "Site", sections: [] }, {}, undefined, { endpoint: ENDPOINT, pageId: PAGE });

describe("visit stats beacon", () => {
  it("is left out without a config", () => {
    expect(generateIndexHtml({ title: "Site", sections: [] })).not.toContain("__SDC_STATS__");
  });

  it("sends the landing view with its external source, then each navigation", () => {
    const page = run(html(), { url: "https://site.example/?utm_source=ig_story&x=1", referrer: "https://www.instagram.com/p/123?igsh=secret" });
    page.navigate("/workshops");
    page.navigate("/workshops");
    page.back("/");
    expect(page.sent).toEqual([
      { endpoint: ENDPOINT, p: PAGE, u: "/", n: 1, r: "https://www.instagram.com", s: "ig_story", l: "es-ES", t: 1 },
      { endpoint: ENDPOINT, p: PAGE, u: "/workshops", n: 0, l: "es-ES", t: 1 },
      { endpoint: ENDPOINT, p: PAGE, u: "/", n: 0, l: "es-ES", t: 1 },
    ]);
  });

  it("does not report links within the site as a source, nor the staff screen", () => {
    const page = run(html(), { url: "https://site.example/manage", referrer: "https://site.example/" });
    page.navigate("/manage/door");
    expect(page.sent).toEqual([]);
    // The first counted view starts the visit; a same-site referrer is no source.
    page.navigate("/");
    expect(page.sent).toEqual([{ endpoint: ENDPOINT, p: PAGE, u: "/", n: 1, l: "es-ES", t: 1 }]);
  });

  it("counts a tap on a link that leaves the site as a click to its origin and path", () => {
    const page = run(html());
    page.sent.length = 0;
    page.tap("https://www.instagram.com/bachatabeyond/?igsh=secret");
    page.tap("/workshops"); // same site: not a click
    page.tap("mailto:team@fest.test"); // not http(s)
    expect(page.sent).toEqual([{ endpoint: ENDPOINT, p: PAGE, k: "https://www.instagram.com/bachatabeyond/" }]);
  });

  it("does not count link taps on the staff screen", () => {
    const page = run(html(), { url: "https://site.example/manage" });
    page.tap("https://www.instagram.com/bachatabeyond/");
    expect(page.sent).toEqual([]);
  });

  it("stays silent in automated browsers", () => {
    expect(run(html(), { webdriver: true }).sent).toEqual([]);
  });
});

describe("visitStatsConfig", () => {
  it("is on by default in production and off when the owner switched it off", () => {
    envMock.NODE_ENV = "production";
    envMock.VISIT_STATS_URL = undefined;
    expect(visitStatsConfig({ id: PAGE })).toEqual({
      endpoint: "https://statswebsitecreator.socialdancecentral.com/hit",
      pageId: PAGE,
    });
    expect(visitStatsConfig({ id: PAGE, visit_stats_enabled: false })).toBeUndefined();
  });

  it("needs VISIT_STATS_URL outside production, and 'off' turns it off", () => {
    envMock.NODE_ENV = "development";
    envMock.VISIT_STATS_URL = undefined;
    expect(visitStatsConfig({ id: PAGE })).toBeUndefined();
    envMock.VISIT_STATS_URL = ENDPOINT;
    expect(visitStatsConfig({ id: PAGE })).toEqual({ endpoint: ENDPOINT, pageId: PAGE });
    envMock.NODE_ENV = "production";
    envMock.VISIT_STATS_URL = "off";
    expect(visitStatsConfig({ id: PAGE })).toBeUndefined();
  });
});
