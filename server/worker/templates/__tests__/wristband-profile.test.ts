// @vitest-environment node
/**
 * Behaviour of the published app's wristband profile page (`/<wristband id>`). The
 * lookup + renderer are lifted verbatim out of the assembled server.js (between its
 * WRISTBAND_PROFILE markers) and run with a mocked fetch, so these tests exercise
 * the exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { EXPRESS_SERVER_TEMPLATE } from "../scaffold.js";

interface Profile { name: string; photoUrl: string; bio: string; instagram: string; website: string }
type Lookup = (config: object, id: string, deps: { fetch: typeof fetch }) => Promise<{ status: "ok" | "none" | "error"; profile?: Profile; http?: number }>;
type Render = (page: object, state: "ok" | "none" | "error", profile: Profile | null, id: string) => string;
type Normalize = (raw: unknown) => string;

// Cut from the assembled server.js (../server/wristband-profile.mjs; escapeHtml: ../server/forms.mjs).
const template = EXPRESS_SERVER_TEMPLATE;
const start = template.indexOf("// ---WRISTBAND_PROFILE_START---");
const end = template.indexOf("// ---WRISTBAND_PROFILE_END---");
// The renderer shares the template's single module-level `escapeHtml` (lifted verbatim, too).
const escapeStart = template.indexOf("function escapeHtml(value) {");
const escapeSource = template.slice(escapeStart, template.indexOf("\n}\n", escapeStart) + 3);
// The lookup reads the answer with the program's one capped reader (../server/core.mjs), lifted verbatim too.
const readCapped = template.slice(template.indexOf("// ---READ_CAPPED_START---"), template.indexOf("// ---READ_CAPPED_END---"));
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const block = new Function(`${escapeSource}\n${readCapped}\n${template.slice(start, end)}\nreturn { normalizeWristbandId, lookupPublicProfile, renderProfilePage };`)() as {
  normalizeWristbandId: Normalize;
  lookupPublicProfile: Lookup;
  renderProfilePage: Render;
};

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const config = { url: URL_, anonKey: "sb_publishable_anon" };
const page = { siteName: "Bachata Beyond", lang: "es", background: "hsl(25 33% 95%)", text: "hsl(0 0% 20%)", accent: "hsl(222 90% 53%)" };
// A valid id (check character included); src/lib/public/__tests__/wristband-id.sql-parity.test.ts
// proves this block and the app's module agree on every generated id.
const ID = "7K3M9QX2";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const href = (input: string | URL | Request): string => (input instanceof Request ? input.url : input.toString());

describe("normalizeWristbandId (server mirror of src/lib/public/wristband-id.ts)", () => {
  it("canonicalises case, spacing and the I/L/O aliases, and refuses bad check characters and page-like slugs", () => {
    expect(block.normalizeWristbandId(ID)).toBe(ID);
    expect(block.normalizeWristbandId(" 7k3m-9qx2 ")).toBe(ID);
    expect(block.normalizeWristbandId("7K3M9QX3")).toBe("");
    expect(block.normalizeWristbandId("ZZZZZZZF")).toBe("ZZZZZZZF");
    expect(block.normalizeWristbandId("partners")).toBe("");
    expect(block.normalizeWristbandId("schedule")).toBe("");
    expect(block.normalizeWristbandId(undefined)).toBe("");
  });
});

describe("lookupPublicProfile", () => {
  it("asks the public_profile RPC with the anon key and returns the public fields only", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(href(input)).toBe(`${URL_}/rest/v1/rpc/public_profile`);
      expect(init?.method).toBe("POST");
      expect(init?.redirect).toBe("manual");
      expect((init?.headers as Record<string, string>).apikey).toBe("sb_publishable_anon");
      expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
      expect(JSON.parse(typeof init?.body === "string" ? init.body : "")).toEqual({ p_wristband_id: ID });
      return json([{ name: "Ana", photo_url: "https://cdn.example/ana.jpg", bio: "Hi", instagram: "ana.dances", website: "https://ana.example", email: "leak@x" }]);
    });
    const result = await block.lookupPublicProfile(config, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(result).toEqual({
      status: "ok",
      profile: { name: "Ana", photoUrl: "https://cdn.example/ana.jpg", bio: "Hi", instagram: "ana.dances", website: "https://ana.example" },
    });
  });

  it("sends a Bearer header only for legacy JWT keys", async () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url") + ".sig";
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer " + jwt);
      return json([]);
    });
    await block.lookupPublicProfile({ url: URL_, anonKey: jwt }, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops unsafe or malformed field values instead of rendering them", async () => {
    const fetchMock = vi.fn(async () => json([{ name: "Ana", photo_url: "javascript:alert(1)", instagram: "<b>", website: "http://plain.example", bio: 42 }]));
    const result = await block.lookupPublicProfile(config, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(result.profile).toEqual({ name: "Ana", photoUrl: "", bio: "", instagram: "", website: "" });
  });

  it("reports none for an empty result or a row without a name, error for HTTP/network failures, none without a backend", async () => {
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => json([])) as unknown as typeof fetch })).status).toBe("none");
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => json([{ name: "" }])) as unknown as typeof fetch })).status).toBe("none");
    expect(await block.lookupPublicProfile(config, ID, { fetch: (async () => json({ message: "nope" }, 401)) as unknown as typeof fetch })).toEqual({ status: "error", http: 401 });
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => { throw new TypeError("network"); }) as unknown as typeof fetch })).status).toBe("error");
    const fetchMock = vi.fn();
    expect((await block.lookupPublicProfile({}, ID, { fetch: fetchMock as unknown as typeof fetch })).status).toBe("none");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops reading an answer past 64 KiB instead of buffering it whole, and reports an error (SEC-PUB-3)", async () => {
    let pulled = 0;
    const endless = async () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) { controller.close(); return; }
        controller.enqueue(new Uint8Array(16 * 1024).fill(0x20));
      },
    }), { status: 200, headers: { "content-type": "application/json" } });
    expect(await block.lookupPublicProfile(config, ID, { fetch: endless as unknown as typeof fetch })).toEqual({ status: "error" });
    // 64 KiB is 4 chunks of 16 KiB: it stopped a few chunks past the cap, not after 16 MB.
    expect(pulled).toBeLessThan(10);
    // A body that is not JSON is an error too.
    expect(await block.lookupPublicProfile(config, ID, { fetch: (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch })).toEqual({ status: "error" });
  });
});

describe("renderProfilePage", () => {
  const profile: Profile = { name: "Ana <Dancer>", photoUrl: "https://cdn.example/a.jpg?x=1&y=2", bio: "Line 1\nLine 2 \"quoted\"", instagram: "ana.dances", website: "https://ana.example/me" };

  it("renders the profile with escaped content, the photo, the links and the way into the app", () => {
    const html = block.renderProfilePage(page, "ok", profile, ID);
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("<title>Ana &lt;Dancer&gt; · Bachata Beyond</title>");
    expect(html).toContain("<h1>Ana &lt;Dancer&gt;</h1>");
    expect(html).toContain('src="https://cdn.example/a.jpg?x=1&amp;y=2"');
    expect(html).toContain("Line 1\nLine 2 &quot;quoted&quot;");
    expect(html).toContain('href="https://instagram.com/ana.dances">@ana.dances</a>');
    expect(html).toContain('href="https://ana.example/me">ana.example</a>');
    expect(html).toContain('<a class="app" href="/">Open Bachata Beyond</a>');
    expect(html).toContain(`<link rel="canonical" href="/${ID}" />`);
    expect(html).toContain('name="robots" content="noindex"');
    expect(html).not.toContain("<script");
    expect(html).toContain("background:hsl(25 33% 95%)");
  });

  it("falls back to an initial without a photo and omits empty sections", () => {
    const html = block.renderProfilePage(page, "ok", { name: "élodie", photoUrl: "", bio: "", instagram: "", website: "" }, ID);
    expect(html).toContain('<div class="photo initial" aria-hidden="true">É</div>');
    expect(html).not.toContain('class="bio"');
    expect(html).not.toContain('class="links"');
  });

  it("renders the not-found and error states without any profile data", () => {
    expect(block.renderProfilePage(page, "none", null, ID)).toContain("This wristband has no public profile.");
    expect(block.renderProfilePage(page, "error", null, ID)).toContain("could not be loaded right now");
    expect(block.renderProfilePage({}, "none", null, ID)).toContain("<title>App</title>");
  });

  it("escapes the site's own configuration too", () => {
    const html = block.renderProfilePage({ ...page, siteName: 'X"<s>', background: "red;}</style><script>" }, "none", null, ID);
    expect(html).not.toContain("<script>");
    expect(html).toContain("X&quot;&lt;s&gt;");
  });
});
