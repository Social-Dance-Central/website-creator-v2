/**
 * The floating button's icon form: `buildFloatingCtaProps` decides whether the button shows a
 * network's logo instead of its label (`icon`) and hands that to every public shell together
 * with the label that names the icon for screen readers.
 */
import { describe, expect, it } from "vitest";
import { buildFloatingCtaProps, type FloatingCtaOverride } from "../cta-props";
import type { EffectiveColors, Page, StyleSettings } from "@/types";

const colors = { accent: "#0F766E", buttonText: "#FFFFFF", gradientStart: "#111111", gradientEnd: "#222222" } as unknown as EffectiveColors;
const styles = { animationStyle: "smooth", buttonStyle: "solid", gradientDirection: "diagonal", floatingCtaAnimationType: "pulse-glow" } as unknown as StyleSettings;

function page(fields: Record<string, unknown>): Page {
  return { id: "page-1", sections: [], ...fields } as unknown as Page;
}

/** The icon the shells are handed for this page (and this sub-page override). */
function iconOf(site: Page, override?: FloatingCtaOverride) {
  return buildFloatingCtaProps(site, colors, styles, override).icon;
}

/** A floating button that chats on WhatsApp, with the icon switch on. */
const WHATSAPP = {
  floating_cta_social_icon: true,
  floating_cta_label: "Chat with us",
  floating_cta_type: "whatsapp",
  floating_cta_target: "+34 600 000 000",
};

describe("buildFloatingCtaProps: which icon", () => {
  it("is the network of the button's own link when the switch is on", () => {
    expect(iconOf(page(WHATSAPP))).toBe("whatsapp");
    expect(
      iconOf(page({ ...WHATSAPP, floating_cta_type: "url", floating_cta_target: "https://instagram.com/aurorafest" })),
    ).toBe("instagram");
  });

  it("is undefined while the switch is off or unset, whatever the link", () => {
    expect(iconOf(page({ ...WHATSAPP, floating_cta_social_icon: false }))).toBeUndefined();
    expect(iconOf(page({ ...WHATSAPP, floating_cta_social_icon: undefined }))).toBeUndefined();
  });

  it("is undefined when the link is not a network, so the button keeps its label", () => {
    expect(
      iconOf(page({ ...WHATSAPP, floating_cta_type: "url", floating_cta_target: "https://example.com/tickets" })),
    ).toBeUndefined();
    expect(
      iconOf(page({ ...WHATSAPP, floating_cta_type: "scroll-to-section", floating_cta_target: "section-1" })),
    ).toBeUndefined();
  });

  it("follows the main button's link when the floating button has none of its own", () => {
    const inherited = page({
      floating_cta_social_icon: true,
      main_cta_type: "url",
      main_cta_target: "https://t.me/aurorafest",
    });
    expect(iconOf(inherited)).toBe("telegram");
  });

  describe("with a sub-page's own floating button", () => {
    it("uses the sub-page's link", () => {
      expect(iconOf(page(WHATSAPP), { type: "url", target: "https://instagram.com/aurorafest" })).toBe("instagram");
    });

    it("inherits the site switch until the sub-page sets its own", () => {
      const site = page(WHATSAPP);
      expect(iconOf(site, {})).toBe("whatsapp");
      expect(iconOf(site, { socialIcon: false })).toBeUndefined();
      expect(iconOf(page({ ...WHATSAPP, floating_cta_social_icon: false }), { socialIcon: true })).toBe("whatsapp");
    });
  });
});

describe("buildFloatingCtaProps: icon form", () => {
  it("passes the icon next to the unchanged label, link and look", () => {
    const withIcon = buildFloatingCtaProps(page(WHATSAPP), colors, styles);
    const withoutIcon = buildFloatingCtaProps(page({ ...WHATSAPP, floating_cta_social_icon: false }), colors, styles);
    expect(withIcon.icon).toBe("whatsapp");
    expect(withoutIcon.icon).toBeUndefined();
    // The switch changes nothing else: same label, same link, same colours and style.
    expect({ ...withIcon, icon: undefined }).toEqual(withoutIcon);
  });

  it("names an unlabelled icon after its network, so the callers' label gate still shows it", () => {
    const unlabelled = page({ ...WHATSAPP, floating_cta_label: "" });
    expect(buildFloatingCtaProps(unlabelled, colors, styles).label).toBe("WhatsApp");
    // The same page without the icon has no label, and the callers leave the button out.
    expect(buildFloatingCtaProps({ ...unlabelled, floating_cta_social_icon: false }, colors, styles).label).toBe("");
  });

  it("prefers a typed label, then the main button's, over the network's name", () => {
    expect(buildFloatingCtaProps(page(WHATSAPP), colors, styles).label).toBe("Chat with us");
    const mainLabel = page({ ...WHATSAPP, floating_cta_label: "", main_cta_label: "Get tickets" });
    expect(buildFloatingCtaProps(mainLabel, colors, styles).label).toBe("Get tickets");
  });
});
