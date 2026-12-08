// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateRobotsTxt } from "../../../../server/worker/templates/scaffold.ts";
import { normalizeSiteBaseUrl } from "../normalize-site-base-url.ts";

/**
 * `normalizeSiteBaseUrl` exists twice: the public lib (shipped into exports and used by
 * the SEO panel and route-head) and the server copy in `server/shared/site-base-url.ts`, used
 * by `server/worker/templates/scaffold.ts` (server code cannot import `src/`). The copies repair malformed input identically;
 * the scaffold copy additionally re-serializes through `URL` (origin + path), so a
 * `</script>` segment can never reach the inline script sink. The server copy is observed
 * through `generateRobotsTxt`, which prints `Sitemap: <base>/sitemap.xml`.
 */
function scaffoldBase(input: string): string {
  const robots = generateRobotsTxt({ canonical_url: input });
  return /Sitemap: (.*)\/sitemap\.xml/.exec(robots)?.[1] ?? "";
}

const REPAIRABLE = [
  "https://example.com",
  "https://example.com/",
  "https://example.com//",
  "https:/example.com",
  "http:/example.com/path/",
  "example.com",
  "example.com/sub/path/",
  "  https://example.com/blog  ",
  "HTTPS://example.com/a",
];
const REJECTED = ["", "   ", "/relative/path", "https://", "https:///", "http://:80"];

describe("normalizeSiteBaseUrl parity (public lib vs scaffold copy)", () => {
  it.each(REPAIRABLE)("repairs %j the same way", (input) => {
    const shared = normalizeSiteBaseUrl(input);
    expect(shared).not.toBe("");
    // Same repair, except the scaffold copy lower-cases the scheme/host via URL.
    expect(scaffoldBase(input)).toBe(new URL(shared).origin + new URL(shared).pathname.replace(/\/+$/, ""));
  });

  it.each(REJECTED)("rejects %j in both", (input) => {
    expect(normalizeSiteBaseUrl(input)).toBe("");
    expect(scaffoldBase(input)).toBe("");
  });

  it("only the scaffold copy re-serializes: a </script> path is percent-encoded there", () => {
    const hostile = "https://x.com/</script><script>alert(1)</script>";
    expect(scaffoldBase(hostile)).not.toMatch(/[<>]/);
    expect(scaffoldBase(hostile)).toBe(new URL(hostile).origin + new URL(hostile).pathname);
  });
});
