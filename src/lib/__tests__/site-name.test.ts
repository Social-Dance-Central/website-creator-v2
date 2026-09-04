import { defaultSiteTitleFromEmail } from "@/lib/site-name";

describe("defaultSiteTitleFromEmail", () => {
  it("derives a possessive title from a simple email", () => {
    expect(defaultSiteTitleFromEmail("rodrigo@rodrigomompo.com")).toBe("Rodrigo's Website");
  });

  it("splits dotted local parts into multiple words", () => {
    expect(defaultSiteTitleFromEmail("john.doe@x.com")).toBe("John Doe's Website");
  });

  it("handles underscores and hyphens as word separators", () => {
    expect(defaultSiteTitleFromEmail("mary_jane@x.com")).toBe("Mary Jane's Website");
    expect(defaultSiteTitleFromEmail("ann-lee@x.com")).toBe("Ann Lee's Website");
  });

  it("keeps a plain 's suffix for names ending in s", () => {
    expect(defaultSiteTitleFromEmail("chris@x.com")).toBe("Chris's Website");
  });

  it("preserves already-capitalized and all-caps local parts", () => {
    expect(defaultSiteTitleFromEmail("Rodrigo@x.com")).toBe("Rodrigo's Website");
    expect(defaultSiteTitleFromEmail("ABC@x.com")).toBe("ABC's Website");
  });

  it("falls back to 'My Website' for empty or missing emails", () => {
    expect(defaultSiteTitleFromEmail("")).toBe("My Website");
    expect(defaultSiteTitleFromEmail(undefined)).toBe("My Website");
    expect(defaultSiteTitleFromEmail(null)).toBe("My Website");
  });

  it("falls back to 'My Website' when the local part has no usable characters", () => {
    expect(defaultSiteTitleFromEmail("@x.com")).toBe("My Website");
    expect(defaultSiteTitleFromEmail("___@x.com")).toBe("My Website");
  });
});
