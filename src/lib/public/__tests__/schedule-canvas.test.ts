import { describe, expect, it } from "vitest";
import { clearOf, colorAt, contain, corsImageUrl, imageSizes, wrapText } from "../schedule-canvas";

const measure = (text: string, font: string) => text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 10) * 0.5;

describe("corsImageUrl", () => {
  const doc = document;

  it("adds a cache-busting cors param to remote images so a pre-CORS cached copy is not reused", () => {
    expect(corsImageUrl("https://cdn.test/a.jpg", doc)).toBe("https://cdn.test/a.jpg?cors=1");
    expect(corsImageUrl("https://cdn.test/a.jpg?w=800", doc)).toBe("https://cdn.test/a.jpg?w=800&cors=1");
    expect(corsImageUrl("//cdn.test/a.jpg", doc)).toBe("//cdn.test/a.jpg?cors=1");
  });

  it("leaves same-origin, data and blob sources alone", () => {
    expect(corsImageUrl("/branding/sdc-symbol.png", doc)).toBe("/branding/sdc-symbol.png");
    expect(corsImageUrl(`${window.location.origin}/x.png`, doc)).toBe(`${window.location.origin}/x.png`);
    expect(corsImageUrl("data:image/png;base64,AAAA", doc)).toBe("data:image/png;base64,AAAA");
    expect(corsImageUrl("blob:http://localhost/1", doc)).toBe("blob:http://localhost/1");
  });
});

describe("canvas helpers", () => {
  it("wraps text greedily and keeps an over-long word whole", () => {
    expect(wrapText("one two three", 80, "20px X", measure)).toEqual(["one two", "three"]);
    expect(wrapText("incomprehensibilities", 60, "20px X", measure)).toEqual(["incomprehensibilities"]);
  });

  it("contains an image in a box keeping its aspect ratio", () => {
    expect(contain({ width: 400, height: 200 }, 100, 100)).toEqual({ width: 100, height: 50 });
  });

  it("builds rgba colours, and a transparent copy of the same colour", () => {
    expect(colorAt("rgb(10, 20, 30)", 0.5)).toBe("rgba(10, 20, 30, 0.5)");
    expect(clearOf("rgb(10, 20, 30)")).toBe("rgba(10, 20, 30, 0)");
    expect(colorAt("not a colour", 1)).toBe("transparent");
  });

  it("reads the sizes of loaded images only", () => {
    const img = { naturalWidth: 640, naturalHeight: 480 } as HTMLImageElement;
    expect(imageSizes({ logo: img, background: undefined })).toEqual({ logo: { width: 640, height: 480 } });
  });
});
