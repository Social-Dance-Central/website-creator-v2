import { describe, it, expect } from "vitest";
import {
  getFooterPaddingY,
  getFooterMaxWidth,
  getFooterBlockGap,
  getFooterColumns,
  getFooterJustifyClass,
  getFooterTextAlignClass,
  getFooterBottomAlignClass,
  getFooterHeadingSize,
  getFooterBodySize,
  getFooterLinkClass,
  getFooterSocialShapeRadius,
  getFooterBackgroundStyle,
} from "@/lib/public/footer-style";

describe("getFooterPaddingY", () => {
  it("defaults to the pre-Footbar py-12 when unset", () => {
    expect(getFooterPaddingY(undefined)).toBe("py-12");
  });

  it("maps every preset to its class", () => {
    expect(getFooterPaddingY("none")).toBe("py-0");
    expect(getFooterPaddingY("small")).toBe("py-6");
    expect(getFooterPaddingY("medium")).toBe("py-8");
    expect(getFooterPaddingY("large")).toBe("py-12");
    expect(getFooterPaddingY("xlarge")).toBe("py-20");
  });
});

describe("getFooterMaxWidth", () => {
  it("defaults to the pre-Footbar container mx-auto px-6 when unset", () => {
    expect(getFooterMaxWidth(undefined)).toBe("container mx-auto px-6");
  });

  it("maps every preset to its classes", () => {
    expect(getFooterMaxWidth("narrow")).toBe("max-w-3xl mx-auto px-6");
    expect(getFooterMaxWidth("normal")).toBe("container mx-auto px-6");
    expect(getFooterMaxWidth("wide")).toBe("max-w-6xl mx-auto px-6");
    expect(getFooterMaxWidth("full")).toBe("w-full px-6");
  });
});

describe("getFooterBlockGap", () => {
  it("defaults to the pre-Footbar mb-8 when unset", () => {
    expect(getFooterBlockGap(undefined)).toBe("mb-8");
  });

  it("maps every preset to its class", () => {
    expect(getFooterBlockGap("tight")).toBe("mb-4");
    expect(getFooterBlockGap("normal")).toBe("mb-8");
    expect(getFooterBlockGap("loose")).toBe("mb-12");
  });
});

describe("getFooterColumns", () => {
  it("defaults to the pre-Footbar md:grid-cols-2 when unset", () => {
    expect(getFooterColumns(undefined)).toBe("grid-cols-1 md:grid-cols-2");
  });

  it("collapses to a single column when set to 1", () => {
    expect(getFooterColumns("1")).toBe("grid-cols-1");
  });

  it("keeps the 2-column layout when set to 2", () => {
    expect(getFooterColumns("2")).toBe("grid-cols-1 md:grid-cols-2");
  });
});

describe("getFooterJustifyClass", () => {
  it("defaults to the pre-Footbar justify-center when unset", () => {
    expect(getFooterJustifyClass(undefined)).toBe("justify-center");
  });

  it("maps every alignment to its justify class", () => {
    expect(getFooterJustifyClass("left")).toBe("justify-start");
    expect(getFooterJustifyClass("center")).toBe("justify-center");
    expect(getFooterJustifyClass("right")).toBe("justify-end");
  });
});

describe("getFooterTextAlignClass", () => {
  it("defaults to the pre-Footbar left alignment when unset", () => {
    expect(getFooterTextAlignClass(undefined)).toBe("text-left");
  });

  it("maps every alignment to its text-align class", () => {
    expect(getFooterTextAlignClass("left")).toBe("text-left");
    expect(getFooterTextAlignClass("center")).toBe("text-center");
    expect(getFooterTextAlignClass("right")).toBe("text-right");
  });
});

describe("getFooterBottomAlignClass", () => {
  it("defaults to the pre-Footbar justify-between (split) when unset", () => {
    expect(getFooterBottomAlignClass(undefined)).toBe("justify-between");
  });

  it("maps every preset to its justify class", () => {
    expect(getFooterBottomAlignClass("split")).toBe("justify-between");
    expect(getFooterBottomAlignClass("center")).toBe("justify-center");
    expect(getFooterBottomAlignClass("left")).toBe("justify-start");
  });
});

describe("getFooterHeadingSize", () => {
  it("defaults to the pre-Footbar text-lg when unset", () => {
    expect(getFooterHeadingSize(undefined)).toBe("text-lg");
  });

  it("maps every preset to its text-size class", () => {
    expect(getFooterHeadingSize("sm")).toBe("text-sm");
    expect(getFooterHeadingSize("md")).toBe("text-base");
    expect(getFooterHeadingSize("lg")).toBe("text-lg");
    expect(getFooterHeadingSize("xl")).toBe("text-xl");
  });
});

describe("getFooterBodySize", () => {
  it("defaults to the pre-Footbar base size when unset", () => {
    expect(getFooterBodySize(undefined)).toBe("text-base");
  });

  it("maps sm/base to their text-size class", () => {
    expect(getFooterBodySize("sm")).toBe("text-sm");
    expect(getFooterBodySize("base")).toBe("text-base");
  });
});

describe("getFooterLinkClass", () => {
  it("defaults to the pre-Footbar hover:underline when unset", () => {
    expect(getFooterLinkClass(undefined)).toBe("hover:underline");
  });

  it("maps every preset to its class", () => {
    expect(getFooterLinkClass("underline")).toBe("underline");
    expect(getFooterLinkClass("hover-underline")).toBe("hover:underline");
    expect(getFooterLinkClass("plain")).toBe("");
  });
});

describe("getFooterSocialShapeRadius", () => {
  it("defaults to the pre-Footbar rounded-full when unset", () => {
    expect(getFooterSocialShapeRadius(undefined)).toBe("rounded-full");
  });

  it("maps every preset to its radius class", () => {
    expect(getFooterSocialShapeRadius("circle")).toBe("rounded-full");
    expect(getFooterSocialShapeRadius("square")).toBe("rounded-none");
    expect(getFooterSocialShapeRadius("rounded")).toBe("rounded-lg");
  });
});

describe("getFooterBackgroundStyle", () => {
  it("defaults to solid (the resolved footer background color) when bgType is unset", () => {
    expect(getFooterBackgroundStyle(undefined, undefined, undefined, "#1f2937")).toEqual({
      backgroundColor: "#1f2937",
    });
  });

  it("returns the resolved footer background color for solid", () => {
    expect(getFooterBackgroundStyle("solid", undefined, undefined, "#0f172a")).toEqual({
      backgroundColor: "#0f172a",
    });
  });

  it("builds a 135deg gradient from the two stops", () => {
    expect(getFooterBackgroundStyle("gradient", "#111111", "#222222", "#1f2937")).toEqual({
      background: "linear-gradient(135deg, #111111, #222222)",
    });
  });

  it("falls back to the resolved footer background for missing gradient stops", () => {
    expect(getFooterBackgroundStyle("gradient", undefined, undefined, "#1f2937")).toEqual({
      background: "linear-gradient(135deg, #1f2937, #1f2937)",
    });
  });

  it("returns no inline style for image (painted by BackgroundMedia instead)", () => {
    expect(getFooterBackgroundStyle("image", undefined, undefined, "#1f2937")).toEqual({});
  });
});
