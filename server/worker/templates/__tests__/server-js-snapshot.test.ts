// @vitest-environment node
/**
 * @file server/worker/templates/__tests__/server-js-snapshot.test.ts
 *
 * The exported site's server.js, pinned byte for byte. `__snapshots__/server.default.js.txt`
 * is the unsubstituted program generateServerJs() ships (every export's server.js is this
 * text with the ten `/*SCAFFOLD:...*\/` values filled in), so a refactor of how the
 * template is authored or assembled cannot change what customer sites run without this
 * test failing. A deliberate change to the shipped program: update with
 * `npx vitest run server/worker/templates/__tests__/server-js-snapshot.test.ts -u` and
 * review the snapshot diff — it IS the diff of what every exported site will run.
 */
import { describe, expect, it } from "vitest";
import { generateServerJs } from "../scaffold.js";
import { EXPECTED_APP_SCHEMA_VERSION } from "../../../shared/app-backend.js";

/** Lines of `generated` that differ from `baseline` (same line count: substituted values are single-line JSON). */
function changedLines(generated: string, baseline: string): string[] {
  const a = generated.split("\n");
  const b = baseline.split("\n");
  expect(a.length).toBe(b.length);
  return a.filter((line, i) => line !== b[i]);
}

describe("exported server.js", () => {
  it("ships exactly the pinned program", async () => {
    await expect(generateServerJs()).toMatchFileSnapshot("./__snapshots__/server.default.js.txt");
  });

  it("differs from the default only in the ten substituted lines", () => {
    const configured = generateServerJs(
      "www.example.com",
      ["/ads-landing"],
      [" Owner@Example.com ", "owner@example.com"],
      { "form-1": { notificationEmail: "owner@example.com", formTitle: "Price in $'s", fields: [{ id: "name", label: "Name", required: true }] } },
      "https://media.example.com/live-scores/abc.json",
      { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "anon", pushPublicKey: "pub", notifications: true, liveScores: false, expectedSchemaVersion: EXPECTED_APP_SCHEMA_VERSION, tables: ["attendees"] },
      { siteName: "Fest", logo: "https://media.example.com/logo.png", lang: "en", accent: "#f00", fontHeading: "Orbitron", teams: [{ name: "Reds", fullName: "The Reds", color: "#f00", emblem: "", background: "" }], artists: [{ keys: ["dj spark", "spark"], photo: "https://media.example.com/dj.jpg", linkImage: "https://media.example.com/dj-card.jpg", linkUrl: "https://dj.example.com" }] },
      { leadMinutes: 10, sessions: [{ key: "s/1", at: 1767225600000, title: "Workshop", body: "Starts at 10:00", url: "/schedule" }] },
      "staff.example.com",
      [{ slug: "later", at: 1767225600000, post: { slug: "later", title: "Later" }, sitemap: "  <url>…</url>", llms: "- [Later](/blog/later)" }],
    );
    // The schema version is the current constant, not a pinned literal: mask it so
    // bumping EXPECTED_APP_SCHEMA_VERSION never needs a snapshot update.
    const masked = changedLines(configured, generateServerJs()).map((line) =>
      line.replace(`"expectedSchemaVersion":${String(EXPECTED_APP_SCHEMA_VERSION)},`, '"expectedSchemaVersion":"<EXPECTED_APP_SCHEMA_VERSION>",'),
    );
    expect(masked).toMatchSnapshot();
  });
});
