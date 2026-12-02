// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    R2_ENDPOINT: "",
    R2_ACCESS_KEY: "",
    R2_SECRET_KEY: "",
  } as Record<string, string | undefined>,
}));

import {
  sanitizeForExport,
  extractChildPages,
  extractFormRecipients,
  stripFormSubmitOnlyFields,
  stripPollAnswerKeys,
  generateWebapp,
  withPublicAppBackendFields,
  withoutHiddenPages,
} from "../webapp-generator.js";

describe("sanitizeForExport", () => {
  it("converts a bare null to undefined", () => {
    expect(sanitizeForExport(null)).toBeUndefined();
  });

  it("preserves primitives", () => {
    expect(sanitizeForExport("hi")).toBe("hi");
    expect(sanitizeForExport(42)).toBe(42);
    expect(sanitizeForExport(true)).toBe(true);
  });

  it("prunes null keys from objects and recurses into nested objects/arrays", () => {
    const input = { a: null, b: { c: null, e: 2 }, d: [null, 1] };
    const result = sanitizeForExport(input);

    // `a` is dropped (null → undefined → pruned); nested `c` dropped too.
    expect(result).toEqual({ b: { e: 2 }, d: [undefined, 1] });
    expect(result).not.toHaveProperty("a");
    expect((result as { b: Record<string, unknown> }).b).not.toHaveProperty("c");
  });
});

describe("extractFormRecipients", () => {
  it("returns an empty array when there are no sections", () => {
    expect(extractFormRecipients({})).toEqual([]);
  });

  it("collects notificationEmail from form sections, normalized and deduped", () => {
    const pageData = {
      sections: [
        { type: "form", content: { notificationEmail: "  Owner@Example.com " } },
        { type: "form", content: { notificationEmail: "owner@example.com" } },
        { type: "form", content: { notificationEmail: "sales@example.com" } },
        { type: "hero", content: { notificationEmail: "ignored@nope.com" } },
        { type: "form", content: {} },
        { type: "form", content: { notificationEmail: "" } },
      ],
    };
    expect(extractFormRecipients(pageData).sort()).toEqual([
      "owner@example.com",
      "sales@example.com",
    ]);
  });

  it("includes translated recipients only for sections that are forms", () => {
    const pageData = {
      sections: [
        { id: "contact", type: "form", content: { notificationEmail: "owner@example.com" } },
        { id: "hero", type: "hero", content: {} },
      ],
      translations: {
        es: {
          sections: {
            contact: { content: { notificationEmail: "  ES@Example.com " } },
            hero: { content: { notificationEmail: "ignored@example.com" } },
            missing: { content: { notificationEmail: "also-ignored@example.com" } },
          },
        },
        fr: {
          sections: {
            contact: { content: { notificationEmail: "OWNER@example.com" } },
          },
        },
      },
    };

    expect(extractFormRecipients(pageData).sort()).toEqual([
      "es@example.com",
      "owner@example.com",
    ]);
  });
});

describe("stripPollAnswerKeys", () => {
  const quiz = {
    poll_id: "quiz",
    question: "When did they meet?",
    explanation: "They met in 2020.",
    text_points: 1,
    options: [
      { id: "y2019", label: "2019", points: 0, team_bonuses: [] },
      { id: "y2020", label: "2020", points: 1, team_bonuses: [{ team: "Eledancers", points: 2 }] },
    ],
  };

  it("drops every option's points and team bonuses from poll sections, keeping ids, labels and other sections", () => {
    const pageData = {
      sections: [
        { id: "p1", type: "poll", content: quiz },
        { id: "s1", type: "store", content: { options: [{ id: "x", points: 5 }] } },
      ],
    };
    const result = stripPollAnswerKeys(pageData) as { sections: Array<{ content: Record<string, unknown> }> };
    expect(result.sections[0]?.content).toEqual({
      poll_id: "quiz",
      question: "When did they meet?",
      options: [{ id: "y2019", label: "2019" }, { id: "y2020", label: "2020" }],
    });
    // A non-poll section that happens to have `options[].points` is untouched.
    expect(result.sections[1]?.content).toEqual({ options: [{ id: "x", points: 5 }] });
    // The input is not mutated (the editor's copy keeps its weights).
    expect(quiz.options[1]?.points).toBe(1);
  });

  it("strips translated overrides and child_pages copies of poll sections", () => {
    const pageData = {
      sections: [{ id: "p1", type: "poll", content: quiz }],
      translations: { es: { sections: { p1: { content: quiz }, other: { content: quiz } } } },
      child_pages: [{ slug: "quiz", section: { id: "p1", type: "poll", content: quiz } }],
    };
    const result = stripPollAnswerKeys(pageData) as {
      translations: { es: { sections: Record<string, { content: { options: Array<Record<string, unknown>> } }> } };
      child_pages: Array<{ section: { content: { options: Array<Record<string, unknown>> } } }>;
    };
    expect(result.translations.es.sections.p1?.content.options[1]).toEqual({ id: "y2020", label: "2020" });
    // A translation for a section that is not a poll keeps its content as-is.
    expect(result.translations.es.sections.other?.content.options[1]?.points).toBe(1);
    expect(result.child_pages[0]?.section.content.options[1]).toEqual({ id: "y2020", label: "2020" });
  });
});

describe("stripFormSubmitOnlyFields", () => {
  it("strips notificationEmail and emailSubject from form sections, leaves other content intact", () => {
    const pageData = {
      sections: [
        {
          id: "contact",
          type: "form",
          content: { notificationEmail: "owner@example.com", emailSubject: "New lead", formTitle: "Contact us" },
        },
        { id: "hero", type: "hero", content: { notificationEmail: "should-stay@example.com" } },
      ],
    };

    const result = stripFormSubmitOnlyFields(pageData);
    const sections = result.sections as Array<Record<string, unknown>>;

    expect(sections[0]!.content).toEqual({ formTitle: "Contact us" });
    // non-form sections are untouched, even if they happen to share a field name
    expect(sections[1]!.content).toEqual({ notificationEmail: "should-stay@example.com" });
  });

  it("strips translated overrides for form sections only, and does not mutate the input", () => {
    const pageData = {
      sections: [
        { id: "contact", type: "form", content: { notificationEmail: "owner@example.com" } },
        { id: "hero", type: "hero", content: {} },
      ],
      translations: {
        es: {
          sections: {
            contact: { content: { notificationEmail: "es@example.com", formTitle: "Contáctanos" } },
            hero: { content: { notificationEmail: "ignored@example.com" } },
          },
        },
      },
    };
    const before = JSON.parse(JSON.stringify(pageData));

    const result = stripFormSubmitOnlyFields(pageData);
    const translations = result.translations as Record<string, { sections: Record<string, { content: unknown }> }>;

    expect(translations.es!.sections.contact!.content).toEqual({ formTitle: "Contáctanos" });
    expect(translations.es!.sections.hero!.content).toEqual({ notificationEmail: "ignored@example.com" });
    // original input object is untouched
    expect(pageData).toEqual(before);
  });

  it("strips fields from a form section carried onto child_pages", () => {
    const pageData = {
      child_pages: [
        { id: 1, slug: "contact", section: { type: "form", content: { notificationEmail: "owner@example.com" } } },
      ],
    };

    const result = stripFormSubmitOnlyFields(pageData);
    const childPages = result.child_pages as Array<{ section: { content: unknown } }>;
    expect(childPages[0]!.section.content).toEqual({});
  });
});

describe("withoutHiddenPages", () => {
  const pageData = {
    id: "site",
    sections: [
      { id: "home-text", type: "about", show: true, navigation_mode: "menu" },
      { id: "info", type: "metadata", show: false, navigation_mode: "page", page_slug: "info" },
      { id: "info-text", type: "about", show: true, navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "info" },
      { id: "venue", type: "metadata", show: true, navigation_mode: "page", page_slug: "venue", parent_section_id: "info" },
      { id: "faq", type: "metadata", show: true, navigation_mode: "page", page_slug: "faq" },
    ],
    translations: {
      es: { title: "Sitio", sections: { "info-text": { content: { title: "Info" } }, faq: { label: "Preguntas" } } },
    },
  };

  it("drops hidden pages, their nested pages, their sections and those translations", () => {
    const out = withoutHiddenPages(pageData);
    expect((out.sections as Array<{ id: string }>).map((s) => s.id)).toEqual(["home-text", "faq"]);
    expect(out.translations).toEqual({ es: { title: "Sitio", sections: { faq: { label: "Preguntas" } } } });
    expect(extractChildPages(out).map((p) => p.slug)).toEqual(["faq"]);
    // The input is not mutated (the GitHub recovery JSON keeps hidden pages).
    expect(pageData.sections).toHaveLength(5);
  });

  it("returns the page data itself when nothing is hidden", () => {
    const visible = { sections: [{ id: "a", type: "metadata", show: true, navigation_mode: "page" }] };
    expect(withoutHiddenPages(visible)).toBe(visible);
    expect(withoutHiddenPages({})).toEqual({});
  });
});

describe("generateWebapp form data leak (W-H1)", () => {
  it("keeps notificationEmail/emailSubject out of the client pageData.ts while server.js still gets them", async () => {
    const project = mkdtempSync(join(tmpdir(), "form-leak-"));
    try {
      const output = await generateWebapp(
        {
          pageData: {
            id: "site",
            slug: "site",
            title: "Form leak fixture",
            default_language: "en",
            sections: [
              {
                id: "contact",
                type: "form",
                show: true,
                layout: "full",
                label: "Contact",
                content: {
                  notificationEmail: "owner@example.com",
                  emailSubject: "New lead",
                  formTitle: "Contact us",
                  fields: [],
                },
              },
            ],
          },
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "fixture",
        },
        project,
      );

      expect(output.success).toBe(true);
      const pageDataFile = output.files.find((f) => f.path === "src/data/pageData.ts");
      const serverFile = output.files.find((f) => f.path === "server.js");

      expect(pageDataFile?.content).not.toContain("notificationEmail");
      expect(pageDataFile?.content).not.toContain("owner@example.com");
      expect(pageDataFile?.content).not.toContain("emailSubject");
      expect(pageDataFile?.content).toContain("Contact us");

      // server.js's baked-in allowlist/config is unaffected — it is built separately
      // from the un-stripped page data (see Step 2b in generateWebapp).
      expect(serverFile?.content).toContain("owner@example.com");
      expect(serverFile?.content).toContain("New lead");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("generateWebapp public pageData.ts carries no editor-only fields", () => {
  it("drops owner_id / github_repo_name / version / status and shrinks child_pages to what the routes read", async () => {
    const project = mkdtempSync(join(tmpdir(), "public-page-data-"));
    try {
      const output = await generateWebapp(
        {
          pageData: {
            id: "site",
            slug: "site",
            title: "Public fixture",
            default_language: "en",
            owner_id: "11111111-aaaa-4bbb-8ccc-222222222222",
            github_repo_name: "private-owner/site-repo",
            version: 41,
            status: "published",
            sections: [
              {
                id: "9f0b7a52-0000-4000-8000-000000000001",
                type: "text",
                show: true,
                layout: "full",
                label: "About us",
                navigation_mode: "page",
                page_slug: "about",
                content: { title: "About body marker" },
              },
            ],
          },
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "fixture",
        },
        project,
      );
      expect(output.success).toBe(true);
      const content = output.files.find((f) => f.path === "src/data/pageData.ts")?.content ?? "";
      const shipped = JSON.parse(content.slice(content.indexOf("= {") + 2, content.lastIndexOf("}") + 1)) as Record<string, unknown>;
      for (const field of ["owner_id", "github_repo_name", "version", "status"]) expect(shipped).not.toHaveProperty(field);
      expect(content).not.toContain("11111111-aaaa-4bbb-8ccc-222222222222");
      expect(content).not.toContain("private-owner/site-repo");
      // The routes / 404 gate still read the slug; no raw section copy, no id (it was NaN → null).
      expect(shipped.child_pages).toEqual([{ slug: "about", title: "About us", label: "About us", noindex: false }]);
      expect(shipped.id).toBe("site");
      // The section itself is still rendered from `sections`.
      expect(content.match(/About body marker/g)).toHaveLength(1);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("generateWebapp Railway deploy config (IaC, not legacy CaC)", () => {
  it("emits .railway/railway.ts and no longer ships railway.toml / railpack.json", async () => {
    const project = mkdtempSync(join(tmpdir(), "railway-iac-"));
    try {
      const output = await generateWebapp(
        {
          pageData: { id: "site", slug: "site", title: "IaC fixture", default_language: "en", sections: [] },
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "fixture",
        },
        project,
      );

      expect(output.success).toBe(true);
      const paths = output.files.map((f) => f.path);
      expect(paths).toContain(".railway/railway.ts");
      expect(paths).not.toContain("railway.toml");
      expect(paths).not.toContain("railpack.json");

      const iac = output.files.find((f) => f.path === ".railway/railway.ts");
      expect(iac?.content).toContain('from "railway/iac"');
      expect(iac?.content).toContain("defineRailway");
      // Every env var the exported server.js reads is set by hand in Railway, so each
      // must be preserved on apply — an unlisted one is DELETED by `railway config apply`
      // (RESEND_API_KEY once was). PORT and RAILWAY_ENVIRONMENT_ID are injected by Railway itself.
      const serverJs = output.files.find((f) => f.path === "server.js")?.content ?? "";
      const read = new Set(
        [...serverJs.matchAll(/(?:process\.env|\benv)(?:\.([A-Z][A-Z0-9_]+)|\["([A-Z][A-Z0-9_]+)"\])/g)]
          .map((m) => m[1] ?? m[2])
          .filter((name): name is string => Boolean(name) && name !== "PORT" && name !== "RAILWAY_ENVIRONMENT_ID"),
      );
      expect([...read].sort()).toEqual(expect.arrayContaining(["APP_SUPABASE_SERVICE_KEY", "RESEND_API_KEY", "VAPID_PRIVATE_KEY"]));
      for (const name of read) expect(iac?.content).toContain(name + ": preserve()");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("generateWebapp app backend (public settings only)", () => {
  const REF_URL = "https://abcdefghijklmnopqrst.supabase.co";
  /** A valid VAPID public key: an uncompressed P-256 point (0x04 + 64 bytes), base64url. */
  const VAPID = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
  async function exportFiles(page: Record<string, unknown>) {
    const project = mkdtempSync(join(tmpdir(), "app-backend-"));
    try {
      const output = await generateWebapp(
        {
          pageData: { id: "site", slug: "site", title: "App fixture", default_language: "en", sections: [], ...page },
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "fixture",
        },
        project,
      );
      expect(output.success).toBe(true);
      return output.files;
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }
  async function serverJs(page: Record<string, unknown>): Promise<string> {
    return (await exportFiles(page)).find((f) => f.path === "server.js")?.content ?? "";
  }

  it("bakes the festival project's public URL + anon key for app sites", async () => {
    const js = await serverJs({ app_mode: true, app_notifications: true, app_backend_url: REF_URL + "/", app_backend_anon_key: "sb_publishable_abc", app_push_public_key: VAPID });
    expect(js).toContain('"url":"' + REF_URL + '"');
    expect(js).toContain('"anonKey":"sb_publishable_abc"');
    expect(js).toContain('"notifications":true');
    expect(js).toContain("const PROFILE_PAGE = {};");
  });

  it("tells server.js and sw.js \"notifications on\" only when the plugin is ready: a valid push key too (Q1/Q2)", async () => {
    const app = { app_mode: true, app_notifications: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" };
    type Files = Awaited<ReturnType<typeof exportFiles>>;
    const swOf = (files: Files) => files.find((f) => f.path === "public/sw.js")?.content ?? "";
    const srvOf = (files: Files) => files.find((f) => f.path === "server.js")?.content ?? "";

    const ready = await exportFiles({ ...app, app_push_public_key: VAPID });
    expect(srvOf(ready)).toContain('"notifications":true');
    expect(swOf(ready)).toContain('addEventListener("push"');

    // No push key, a regex-shaped key that is not a P-256 point, or no valid backend: off everywhere.
    for (const off of [
      app,
      { ...app, app_push_public_key: "BQ" + "A".repeat(85) },
      { ...app, app_push_public_key: VAPID, app_backend_url: "https://example.com" },
    ]) {
      const files = await exportFiles(off);
      expect(srvOf(files)).not.toContain('"notifications":true');
      expect(swOf(files)).not.toContain('addEventListener("push"');
    }
  });

  it("ships the wristband profile page only with the QR code wristbands plugin on", async () => {
    const js = await serverJs({ app_mode: true, app_wristbands: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" });
    expect(js).toContain('const PROFILE_PAGE = {"siteName":"App fixture","logo":"","lang":"en"');
    // The site name is the app's name (the one identity rule): trimmed, plain text, blank ignored.
    expect(await serverJs({ app_mode: true, app_wristbands: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc", app_name: "   ", title: "<b>Fest</b> 26" }))
      .toContain('const PROFILE_PAGE = {"siteName":"Fest 26","logo":"","lang":"en"');
    // Plugin on but no valid backend: nothing to ask, so nothing ships.
    expect(await serverJs({ app_mode: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" })).toContain("const PROFILE_PAGE = {};");
    expect(await serverJs({ app_mode: true, app_wristbands: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_secret_leak" })).toContain("const PROFILE_PAGE = {};");
  });

  it("bakes the staff app address only with the organizer screen", async () => {
    const wristbands = { app_mode: true, app_wristbands: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" };
    const STAFF = 'const STAFF_HOST = (process.env.STAFF_HOST || "staff.fest.example").toLowerCase();';
    expect(await serverJs({ ...wristbands, app_manage_url: "https://staff.fest.example" })).toContain(STAFF);
    // Unset, not an https origin, or no organizer screen: /manage stays where it is.
    expect(await serverJs(wristbands)).toContain('process.env.STAFF_HOST || ""');
    expect(await serverJs({ ...wristbands, app_manage_url: "http://staff.fest.example" })).toContain('process.env.STAFF_HOST || ""');
    expect(await serverJs({ ...wristbands, app_wristbands: false, app_manage_url: "https://staff.fest.example" })).toContain('process.env.STAFF_HOST || ""');
  });

  it("bakes the site's own Ticket store database only with the plugin on (websites too)", async () => {
    const DB = 'const TICKET_DB_URL = "libsql://sdc-tickets-abc-org.aws-eu-west-1.turso.io";';
    const url = "libsql://sdc-tickets-abc-org.aws-eu-west-1.turso.io";
    expect(await serverJs({ app_mode: false, app_tickets: true, ticket_db_url: url })).toContain(DB);
    expect(await serverJs({ app_mode: true, app_tickets: true, ticket_db_url: url })).toContain(DB);
    // Plugin off, or not a Turso database: nothing baked.
    expect(await serverJs({ app_mode: false, ticket_db_url: url })).toContain('const TICKET_DB_URL = "";');
    expect(await serverJs({ app_mode: false, app_tickets: true, ticket_db_url: "libsql://evil.example.com" })).toContain('const TICKET_DB_URL = "";');
  });

  it("bakes the site's Ticket store sections only with the plugin on", async () => {
    const tickets = {
      id: "33333333-3333-4333-8333-333333333333",
      type: "ticket_store",
      sort_order: 1,
      content: { ticket_event_name: "Tickets", ticket_passes: [{ id: "full", name: "Full pass", price: 15000 }], ticket_roles: ["Leader", "Follower"] },
    };
    const on = await serverJs({ app_mode: false, app_tickets: true, sections: [tickets] });
    expect(on).toContain('const TICKET_STORES = {"33333333-3333-4333-8333-333333333333":{"storeId":"33333333-3333-4333-8333-333333333333","currency":"eur","passes":[{"id":"full","name":"Full pass","price":15000}],"mode":"direct","title":"Tickets"');
    expect(await serverJs({ app_mode: false, sections: [tickets] })).toContain("const TICKET_STORES = {};");
  });

  it("bakes the bookmark-reminder plan only with Notifications, a backend and a festival time zone", async () => {
    const scheduleSection = {
      id: "sched-1",
      type: "schedule",
      sort_order: 1,
      content: {
        days: [{ id: "fri", label: "Friday", date: "2026-11-27" }],
        sessions: [{ id: "s1", dayId: "fri", title: "Bachata basics", start: "18:00" }],
      },
    };
    const app = { app_mode: true, app_notifications: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc", app_push_public_key: VAPID, sections: [scheduleSection] };
    const on = await serverJs({ ...app, app_timezone: "Europe/Madrid" });
    const baked = /const APP_REMINDERS = (.*);/.exec(on)?.[1] ?? "";
    expect(JSON.parse(baked)).toEqual({
      leadMinutes: 10,
      sessions: [{ key: "sched-1/s1", at: Date.parse("2026-11-27T17:00:00Z"), title: "Bachata basics", body: "Starts at 18:00 · Main Room", url: "/" }],
    });
    // Reminders off: no zone, Notifications off, My schedule off, no valid backend, or
    // no valid push key (the app never subscribes without one, Q3).
    for (const off of [
      app,
      { ...app, app_timezone: "Europe/Madrid", app_notifications: false },
      { ...app, app_timezone: "Europe/Madrid", app_my_schedule: false },
      { ...app, app_timezone: "Europe/Madrid", app_backend_anon_key: "sb_secret_leak" },
      { ...app, app_timezone: "Europe/Madrid", app_push_public_key: "" },
      { ...app, app_timezone: "Europe/Madrid", app_push_public_key: "BQ" + "A".repeat(85) },
    ]) expect(await serverJs(off)).toContain("const APP_REMINDERS = {};");
  });

  it("never bakes a secret-shaped key, an invalid URL, or anything for a non-app site", async () => {
    expect(await serverJs({ app_mode: true, app_backend_url: REF_URL, app_backend_anon_key: "sb_secret_leak" })).toContain("const APP_BACKEND = {};");
    expect(await serverJs({ app_mode: true, app_backend_url: "https://evil.example", app_backend_anon_key: "sb_publishable_abc" })).toContain("const APP_BACKEND = {};");
    expect(await serverJs({ app_mode: false, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" })).toContain("const APP_BACKEND = {};");
    expect(await serverJs({ app_mode: false, app_backend_url: REF_URL, app_backend_anon_key: "sb_publishable_abc" })).toContain("const PROFILE_PAGE = {};");
  });
});

describe("withPublicAppBackendFields (client pageData)", () => {
  const url = "https://abcdefghijklmnopqrst.supabase.co";
  it("keeps only validated public app-backend values", () => {
    expect(withPublicAppBackendFields({ title: "x", app_backend_url: url + "/", app_backend_anon_key: "sb_publishable_a", app_push_public_key: "bad" }))
      .toEqual({ title: "x", app_backend_url: url, app_backend_anon_key: "sb_publishable_a" });
  });

  it("drops every app-backend field when the key is secret-shaped", () => {
    expect(withPublicAppBackendFields({ title: "x", app_backend_url: url, app_backend_anon_key: "sb_secret_leak" })).toEqual({ title: "x" });
  });
});

describe("extractChildPages", () => {
  it("returns [] when there is no sections array", () => {
    expect(extractChildPages({})).toEqual([]);
  });

  it("includes page-mode and hidden/page sections, excludes others", () => {
    const pageData = {
      sections: [
        { id: 1, navigation_mode: "page", page_slug: "about", label: "About" },
        {
          id: 2,
          navigation_mode: "hidden",
          hidden_location: "page",
          page_slug: "secret",
          content: { title: "Secret Page" },
        },
        // excluded: scroll navigation_mode
        { id: 3, navigation_mode: "scroll", page_slug: "contact", label: "Contact" },
        // excluded: show === false
        { id: 4, navigation_mode: "page", page_slug: "hiddenshow", label: "Nope", show: false },
        // excluded: no page_slug
        { id: 5, navigation_mode: "page", label: "NoSlug" },
        // included but missing title → falls back to "Page"
        { id: 6, navigation_mode: "page", page_slug: "untitled" },
      ],
    };

    const result = extractChildPages(pageData);

    expect(result.map((p) => p.slug)).toEqual(["about", "secret", "untitled"]);

    const about = result[0]!;
    // No `id`: section ids are UUIDs, so Number(id) was NaN (serialised as null).
    expect(about).not.toHaveProperty("id");
    expect(about.title).toBe("About");
    expect(about.label).toBe("About");

    // content.title fallback when no label
    expect(result[1]!.title).toBe("Secret Page");

    // missing label + missing content.title → "Page"
    expect(result[2]!.title).toBe("Page");

    // noindex defaults to false when the flag is absent
    result.forEach((p) => { expect(p.noindex).toBe(false); });
  });

  it("propagates the per-subpage noindex flag from content", () => {
    const pageData = {
      sections: [
        { id: 1, navigation_mode: "page", page_slug: "about", label: "About" },
        {
          id: 2,
          navigation_mode: "hidden",
          hidden_location: "page",
          page_slug: "ads-landing",
          label: "Landing",
          content: { noindex: true },
        },
      ],
    };

    const result = extractChildPages(pageData);
    expect(result.find((p) => p.slug === "about")!.noindex).toBe(false);
    expect(result.find((p) => p.slug === "ads-landing")!.noindex).toBe(true);
  });
});
