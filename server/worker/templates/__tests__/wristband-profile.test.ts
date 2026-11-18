// @vitest-environment node
/**
 * Behaviour of the published app's wristband profile page (`/<wristband id>`). The
 * lookup + renderer are lifted verbatim out of the assembled server.js (between its
 * WRISTBAND_PROFILE markers) and run with a mocked fetch, so these tests exercise
 * the exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { EXPRESS_SERVER_TEMPLATE } from "../scaffold.js";

interface Profile { name: string; photoUrl: string; bio: string; instagram: string; website: string; linkImage: string; team: string }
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
const page = { siteName: "Bachata Beyond", lang: "es", accent: "hsl(222 90% 53%)" };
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
  it("asks the public_profile_card RPC with the anon key and returns the public fields only (never points)", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(href(input)).toBe(`${URL_}/rest/v1/rpc/public_profile_card`);
      expect(init?.method).toBe("POST");
      expect(init?.redirect).toBe("manual");
      expect((init?.headers as Record<string, string>).apikey).toBe("sb_publishable_anon");
      expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
      expect(JSON.parse(typeof init?.body === "string" ? init.body : "")).toEqual({ p_wristband_id: ID });
      return json({ name: "Ana", photo_url: "https://cdn.example/ana.jpg", bio: "Hi", instagram: "ana.dances", website: "https://ana.example", link_image: "https://cdn.example/promo.png", team: "Piroufae", email: "leak@x", points: 12 });
    });
    const result = await block.lookupPublicProfile(config, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(result).toEqual({
      status: "ok",
      profile: { name: "Ana", photoUrl: "https://cdn.example/ana.jpg", bio: "Hi", instagram: "ana.dances", website: "https://ana.example", linkImage: "https://cdn.example/promo.png", team: "Piroufae" },
    });
  });

  it("falls back to the schema-2 public_profile on a project without the card (404), and reads null as none", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      calls.push(href(input));
      return href(input).endsWith("/public_profile_card") ? json({ code: "PGRST202" }, 404) : json([{ name: "Ana", instagram: "ana.dances" }]);
    });
    const result = await block.lookupPublicProfile(config, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(calls).toEqual([`${URL_}/rest/v1/rpc/public_profile_card`, `${URL_}/rest/v1/rpc/public_profile`]);
    expect(result).toEqual({ status: "ok", profile: { name: "Ana", photoUrl: "", bio: "", instagram: "ana.dances", website: "", linkImage: "", team: "" } });
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => json(null)) as unknown as typeof fetch })).status).toBe("none");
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
    const fetchMock = vi.fn(async () => json({ name: "Ana", photo_url: "javascript:alert(1)", instagram: "<b>", website: "http://plain.example", link_image: "http://plain.example/x.png", bio: 42, team: 7 }));
    const result = await block.lookupPublicProfile(config, ID, { fetch: fetchMock as unknown as typeof fetch });
    expect(result.profile).toEqual({ name: "Ana", photoUrl: "", bio: "", instagram: "", website: "", linkImage: "", team: "" });
  });

  it("reports none for an empty result or a row without a name, error for HTTP/network failures, none without a backend", async () => {
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => json(null)) as unknown as typeof fetch })).status).toBe("none");
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => json({ name: "" })) as unknown as typeof fetch })).status).toBe("none");
    expect(await block.lookupPublicProfile(config, ID, { fetch: (async () => json({ message: "nope" }, 401)) as unknown as typeof fetch })).toEqual({ status: "error", http: 401 });
    expect((await block.lookupPublicProfile(config, ID, { fetch: (async () => { throw new TypeError("network"); }) as unknown as typeof fetch })).status).toBe("error");
    const fetchMock = vi.fn();
    expect((await block.lookupPublicProfile({}, ID, { fetch: fetchMock as unknown as typeof fetch })).status).toBe("none");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops reading an answer past 64 KiB instead of buffering it whole, and reports an error", async () => {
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
    // A body that is not JSON is an error too (only the card's JSON null means "none").
    expect(await block.lookupPublicProfile(config, ID, { fetch: (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch })).toEqual({ status: "error" });
  });
});

describe("renderProfilePage", () => {
  const profile: Profile = { name: "Ana <Dancer>", photoUrl: "https://cdn.example/a.jpg?x=1&y=2", bio: "Line 1\nLine 2 \"quoted\"", instagram: "ana.dances", website: "https://ana.example/me", linkImage: "", team: "" };

  it("renders the profile with escaped content, the photo, the links and the way into the app", () => {
    const html = block.renderProfilePage(page, "ok", profile, ID);
    expect(html).toContain('<html lang="es">');
    // The profile shows the first name only (the photo still matches on the full name; see the alt below).
    expect(html).toContain("<title>Ana · Bachata Beyond</title>");
    expect(html).toContain("<h1>Ana</h1>");
    expect(html).toContain('src="https://cdn.example/a.jpg?x=1&amp;y=2"');
    // The circular portrait anchors to the top so a full-body cutout still shows the face.
    expect(html).toContain("object-fit:cover;object-position:top");
    expect(html).toContain("Line 1\nLine 2 &quot;quoted&quot;");
    expect(html).toMatch(/href="https:\/\/instagram\.com\/ana\.dances"><svg[^]*?<\/svg>@ana\.dances<\/a>/);
    expect(html).toContain('href="https://ana.example/me">ana.example</a>');
    expect(html).toContain('<a class="app" href="/">Open Bachata Beyond</a>');
    expect(html).toContain(`<link rel="canonical" href="/${ID}" />`);
    expect(html).toContain('name="robots" content="noindex"');
    expect(html).not.toContain("<script");
    // Full screen in the site's accent without a team, the site's name on top.
    expect(html).toContain(".backdrop{position:fixed;inset:0;z-index:-1;background:color-mix(in srgb,hsl(222 90% 53%) 22%,#0a0a0f)}");
    expect(html).toContain('<p class="brand">Bachata Beyond</p>');
  });

  it("falls back to an initial without a photo and omits empty sections", () => {
    const html = block.renderProfilePage(page, "ok", { name: "élodie", photoUrl: "", bio: "", instagram: "", website: "", linkImage: "", team: "" }, ID);
    expect(html).toContain('<div class="photo initial" aria-hidden="true">É</div>');
    expect(html).not.toContain('class="bio"');
    expect(html).not.toContain('class="links"');
  });

  it("renders an artist's link image as a box that opens the website, in place of the plain website link", () => {
    const html = block.renderProfilePage(page, "ok", { ...profile, linkImage: "https://cdn.example/promo (v2).png" }, ID);
    // The image (escaped on output: spaces and parentheses in the name are fine) opens the website.
    expect(html).toMatch(/<a class="imgbox" rel="noopener nofollow" href="https:\/\/ana\.example\/me"><img src="https:\/\/cdn\.example\/promo \(v2\)\.png" alt="Ana &lt;Dancer&gt;" \/><\/a>/);
    expect(html).toContain(".imgbox{");
    // The box stands in for the plain hostname link.
    expect(html).not.toContain('>ana.example</a>');
  });

  it("uses the schedule/poster artist photo when the profile has no photo of its own", () => {
    // Matched on the profile name against the baked keys (name + aliases), like the schedule.
    const artistsPage = { ...page, artists: [{ keys: ["ana <dancer>", "ana"], photo: "https://media.example/ana.jpg" }] };
    const borrowed = block.renderProfilePage(artistsPage, "ok", { ...profile, photoUrl: "" }, ID);
    expect(borrowed).toContain('<span class="photo"><img src="https://media.example/ana.jpg"');
    // The profile's own photo still wins when it has one.
    const own = block.renderProfilePage(artistsPage, "ok", profile, ID);
    expect(own).toContain('src="https://cdn.example/a.jpg?x=1&amp;y=2"');
    expect(own).not.toContain("media.example/ana.jpg");
    // A name that matches no artist shows the initial, never someone else's photo.
    const noMatch = block.renderProfilePage(artistsPage, "ok", { name: "Zed", photoUrl: "", bio: "", instagram: "", website: "", linkImage: "", team: "" }, ID);
    expect(noMatch).toContain('class="photo initial"');
    expect(noMatch).not.toContain("media.example/ana.jpg");
  });

  it("matches an artist listed by a short name to the full profile name (lenient, like schedule.ts artistByName)", () => {
    // The roster lists the artist as "Aaron"; the wristband profile name is the full ticket name.
    const artistsPage = { ...page, artists: [{ keys: ["aaron"], photo: "https://media.example/aaron.webp" }] };
    const base = { photoUrl: "", bio: "", instagram: "", website: "", linkImage: "", team: "" };
    const full = block.renderProfilePage(artistsPage, "ok", { ...base, name: "Aaron Bradley-Bevan" }, ID);
    expect(full).toContain('<span class="photo"><img src="https://media.example/aaron.webp"');
    // The heading shows only the first name, though the photo matched on the full name.
    expect(full).toContain("<h1>Aaron</h1>");
    expect(full).not.toContain("Bradley-Bevan");
    // A different leading name never borrows the photo.
    const other = block.renderProfilePage(artistsPage, "ok", { ...base, name: "Aaronson Pike" }, ID);
    expect(other).not.toContain("media.example/aaron.webp");
  });

  it("uses the artist's own link card (Schedule → Artists) over the attendee's, matched by name", () => {
    const artistsPage = { ...page, artists: [{ keys: ["ana"], photo: "https://media.example/ana.webp", linkImage: "https://media.example/ana-card.webp", linkUrl: "https://ana.example/getaway" }] };
    // The profile also carries its own (attendee) website + link image; the artist's card wins.
    const html = block.renderProfilePage(artistsPage, "ok", { ...profile, linkImage: "https://cdn.example/own.png" }, ID);
    expect(html).toMatch(/<a class="imgbox" rel="noopener nofollow" href="https:\/\/ana\.example\/getaway"><img src="https:\/\/media\.example\/ana-card\.webp"/);
    expect(html).not.toContain("cdn.example/own.png");
    // With only an image (no link url) the artist card does not show; it falls back to the attendee's box.
    const noUrl = { ...page, artists: [{ keys: ["ana"], photo: "https://media.example/ana.webp", linkImage: "https://media.example/ana-card.webp", linkUrl: "" }] };
    const fallback = block.renderProfilePage(noUrl, "ok", { ...profile, linkImage: "https://cdn.example/own.png" }, ID);
    expect(fallback).toContain('href="https://ana.example/me"><img src="https://cdn.example/own.png"');
  });

  it("shows no link box without both an image and a website", () => {
    expect(block.renderProfilePage(page, "ok", { ...profile, linkImage: "https://cdn.example/promo.png", website: "" }, ID)).not.toContain('class="imgbox"');
    expect(block.renderProfilePage(page, "ok", { ...profile, linkImage: "" }, ID)).not.toContain('class="imgbox"');
    // Without a box the plain website link stays.
    expect(block.renderProfilePage(page, "ok", { ...profile, linkImage: "" }, ID)).toContain('>ana.example</a>');
  });

  it("puts the site's logo on top (https only; the name in text without one) and fits every size to the screen's height", () => {
    const withLogo = { ...page, logo: "https://media.example/logo.png" };
    const html = block.renderProfilePage(withLogo, "ok", profile, ID);
    expect(html).toContain('<img class="logo" src="https://media.example/logo.png" alt="Bachata Beyond" />');
    expect(html).not.toContain('class="brand"');
    expect(html).toContain("height:clamp(64px,17dvh,150px)");
    expect(html).toContain("-webkit-line-clamp:3");
    // Pinned to the visible screen, never sized in vh (the installed app's vh is taller than the screen).
    expect(html).toContain("body{margin:0;position:fixed;inset:0;overflow-y:auto;");
    expect(html).not.toMatch(/min-height:100d?vh/);
    expect(block.renderProfilePage(withLogo, "none", null, ID)).toContain('<img class="logo hero" src="https://media.example/logo.png" alt="Bachata Beyond" />');
    expect(block.renderProfilePage(withLogo, "none", null, ID)).not.toContain("<h1>");
    for (const bad of ["/branding/sdc-logo.png", "javascript:alert(1)", "http://plain.example/logo.png"]) {
      const out = block.renderProfilePage({ ...page, logo: bad }, "ok", profile, ID);
      expect(out).not.toContain('class="logo"');
      expect(out).toContain('<p class="brand">Bachata Beyond</p>');
    }
  });

  it("renders the not-found and error states without any profile data", () => {
    expect(block.renderProfilePage(page, "none", null, ID)).toContain("This wristband has no public profile.");
    expect(block.renderProfilePage(page, "error", null, ID)).toContain("could not be loaded right now");
    expect(block.renderProfilePage({}, "none", null, ID)).toContain("<title>App</title>");
    expect(block.renderProfilePage(page, "none", null, ID)).not.toContain('class="brand"');
  });

  it("escapes the site's own configuration too", () => {
    const html = block.renderProfilePage({ ...page, siteName: 'X"<s>', background: "red;}</style><script>" }, "none", null, ID);
    expect(html).not.toContain("<script>");
    expect(html).toContain("X&quot;&lt;s&gt;");
  });

  it("dresses the profile in its team: artwork, emblem, colour, full name, the heading font", () => {
    const teams = [{ name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", emblem: "https://media.example/emblem.webp", background: "https://media.example/quarters.webp" }];
    const html = block.renderProfilePage({ ...page, fontHeading: "Orbitron", teams }, "ok", { ...profile, team: "piroufae", photoUrl: "" }, ID);
    expect(html).toContain("background-image:url('https://media.example/quarters.webp')");
    expect(html).toContain('<img class="emblem" src="https://media.example/emblem.webp" alt="" />');
    expect(html).toContain('<p class="team">The Piroufae Collective</p>');
    expect(html).toContain("background:color-mix(in srgb,#1FAF7B 22%,#0a0a0f)");
    expect(html).toContain("border:1.5px solid #1FAF7B");
    expect(html).toContain("family=Orbitron:wght@700;900");
    expect(html).toContain("font-family:'Orbitron',system-ui");
    expect(html).not.toMatch(/points/i);
    // With a photo, the emblem is pinned to it.
    const withPhoto = block.renderProfilePage({ ...page, teams }, "ok", { ...profile, team: "Piroufae" }, ID);
    expect(withPhoto).toContain('<span class="photo"><img src="https://cdn.example/a.jpg?x=1&amp;y=2" alt="" width="136" height="136" /></span><img class="badge" src="https://media.example/emblem.webp" alt="" />');
  });

  it("shows an emblem whose file name has spaces, parentheses or quotes (escaped in the img, never in CSS)", () => {
    const teams = [{ name: "Spin", color: "#E040FB", emblem: "https://media.example/Spin emblem (1)'s.webp", background: "" }];
    const html = block.renderProfilePage({ ...page, teams }, "ok", { ...profile, team: "Spin", photoUrl: "" }, ID);
    expect(html).toContain('<img class="emblem" src="https://media.example/Spin emblem (1)&#039;s.webp" alt="" />');
    expect(block.renderProfilePage({ ...page, teams: [{ name: "Spin", emblem: 'https://x.example/a"onerror="alert(1)' }] }, "ok", { ...profile, team: "Spin", photoUrl: "" }, ID)).not.toContain("onerror");
  });

  it("never lets a team's colour, artwork or the font break out of the page's CSS", () => {
    const teams = [{ name: "X", color: "red;}</style><script>", emblem: "javascript:alert(1)", background: "https://evil.example/a.webp') no-repeat;}body{display:none" }];
    const html = block.renderProfilePage({ ...page, fontHeading: "Evil';}<x>", teams }, "ok", { ...profile, team: "X" }, ID);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("border:1.5px solid hsl(222 90% 53%)");
    expect(html).toContain("family=Evilx:wght");
  });
});
