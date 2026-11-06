/**
 * The attendee sign-in link is written in three places that cannot import each other at runtime: the
 * Supabase email template (`SIGN_IN_LINK`, typed by hand into every festival project), the text quoted in
 * supabase-app/README.md, and the app's reader (`readLoginLinkToken`). A rename on one side would make the
 * emailed links open the app and do nothing. This pins them together: the rendered template link, with
 * Supabase's placeholders filled in, must hand the token to the reader. The link starts at the admin-set
 * `{{ .SiteURL }}`, never the requester's `{{ .RedirectTo }}` (SEC-APP-8).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SIGN_IN_LINK } from "@/lib/editor/app-backend-email";
import { LOGIN_LINK_PARAM, readLoginLinkToken } from "../attendee-account";

/** What Supabase does with the template: fills `{{ .SiteURL }}` and `{{ .TokenHash }}`. */
const render = (template: string, siteUrl: string, tokenHash: string) =>
  template.replace("{{ .SiteURL }}", siteUrl).replace("{{ .TokenHash }}", tokenHash);

describe("attendee sign-in link parity", () => {
  const TOKEN = "pkce_3f9a1c7e5d2b4a68c0e1f2a3b4c5d6e7";

  it("the rendered template link carries the token in the fragment the app reads", () => {
    for (const siteUrl of ["https://app.festival.test/", "https://app.festival.test/?lang=es", "https://app.festival.test"]) {
      const link = render(SIGN_IN_LINK, siteUrl, TOKEN);
      expect(readLoginLinkToken(new URL(link).hash)).toBe(TOKEN);
    }
  });

  it("is built from the admin-set Site URL and the parameter name the app reads", () => {
    expect(SIGN_IN_LINK).toBe(`{{ .SiteURL }}#${LOGIN_LINK_PARAM}={{ .TokenHash }}`);
    expect(SIGN_IN_LINK).not.toContain("RedirectTo");
  });

  it("is the link supabase-app/README.md tells the admin to paste", () => {
    const readme = readFileSync(join(process.cwd(), "supabase-app/README.md"), "utf8");
    expect(readme).toContain(`\`${SIGN_IN_LINK}\``);
    expect(readme).not.toContain("{{ .RedirectTo }}#");
  });
});
