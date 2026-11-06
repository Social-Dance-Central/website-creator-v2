import { describe, it, expect } from "vitest";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import type { Page } from "@/types";

// Focused coverage for the navbar layout resolution added with the navbar-layout
// feature. The rest of buildNavbarProps is exercised implicitly by the navbar
// render/adapter tests; here we pin the new navLayout default + passthrough so a
// missing field can't silently change today's "left" arrangement.
describe("buildNavbarProps navLayout", () => {
  it("defaults to 'left' when the page has no nav_layout", () => {
    expect(buildNavbarProps(undefined).navLayout).toBe("left");
    expect(buildNavbarProps(null).navLayout).toBe("left");
    expect(buildNavbarProps({} as Page).navLayout).toBe("left");
  });

  it("passes each supported layout through unchanged", () => {
    for (const layout of ["left", "split", "centered", "stacked"] as const) {
      expect(buildNavbarProps({ nav_layout: layout } as Page).navLayout).toBe(layout);
    }
  });
});

// SEC-PUB-1: every navbar colour goes through the shared colour sanitiser
// (toCssColor). The hover colour reaches CSS text, so a value that could close
// the rule must be dropped (undefined = the default look), never passed through.
describe("buildNavbarProps colour sanitising", () => {
  const PAYLOAD = "red}body{background:url(https://attacker.example/p.png)}a{color:red";
  const FIELDS = [
    ["color_nav_hover", "navLinkHoverColor"],
    ["color_nav_progress", "navProgressColor"],
    ["color_nav_cta", "navCtaBgColor"],
    ["color_nav_cta_text", "navCtaTextColor"],
  ] as const;
  const props = (field: string, value: string) =>
    buildNavbarProps({ [field]: value } as unknown as Page);

  it("drops a CSS break-out payload for every nav colour", () => {
    for (const [field, prop] of FIELDS) {
      expect(props(field, PAYLOAD)[prop]).toBeUndefined();
      expect(props(field, "url(https://attacker.example/p.png)")[prop]).toBeUndefined();
    }
  });

  it("keeps valid colours and wraps a legacy bare HSL triplet", () => {
    for (const [field, prop] of FIELDS) {
      expect(props(field, "#ff0066")[prop]).toBe("#ff0066");
      expect(props(field, " rgb(1, 2, 3) ")[prop]).toBe("rgb(1, 2, 3)");
      expect(props(field, "rebeccapurple")[prop]).toBe("rebeccapurple");
      expect(props(field, "25 33% 95%")[prop]).toBe("hsl(25 33% 95%)");
      expect(props(field, "  ")[prop]).toBeUndefined();
    }
  });
});
