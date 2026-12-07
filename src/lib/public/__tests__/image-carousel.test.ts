import { describe, expect, it } from "vitest";
import {
  CAROUSEL_DEFAULTS,
  CAROUSEL_LIMITS,
  EMPTY_GEOMETRY,
  carouselImageSizes,
  centredPosition,
  clonesNeeded,
  easeInOut,
  glideSpeed,
  initialCloneCount,
  nearestTarget,
  remapPosition,
  resolveCarouselSettings,
  revealPosition,
  stepTarget,
  storedRatio,
  toCarouselImages,
  wrapPosition,
  type CarouselGeometry,
} from "../image-carousel";

/**
 * The strip the section is modelled on, as measured at 1440 px: five posters 498 / 564 / 1058 /
 * 470 / 470 px wide, 26 px apart, in a 1425 px viewport.
 */
const WIDTHS = [498, 564, 1058, 470, 470];
const GAP = 26;
const OFFSETS = WIDTHS.map((_, i) => WIDTHS.slice(0, i).reduce((sum, w) => sum + w + GAP, 0));
const CYCLE = WIDTHS.reduce((sum, w) => sum + w + GAP, 0);
const STRIP: CarouselGeometry = { viewport: 1425, cycle: CYCLE, offsets: OFFSETS, widths: WIDTHS };

describe("resolveCarouselSettings", () => {
  it("gives the reference look when nothing is stored", () => {
    expect(resolveCarouselSettings({})).toEqual(CAROUSEL_DEFAULTS);
    expect(CAROUSEL_DEFAULTS).toMatchObject({
      movement: "steps",
      fit: "whole",
      interval: 4,
      direction: "left",
      gap: 26,
      roundness: "none",
      showArrows: true,
      autoplay: true,
      pauseOnHover: false,
    });
  });

  it("keeps valid stored values", () => {
    expect(
      resolveCarouselSettings({
        movement: "continuous",
        fit: "tiles",
        tileShape: "landscape",
        interval: 9,
        direction: "right",
        height: 300,
        heightMobile: 200,
        gap: 0,
        roundness: "lg",
        showArrows: false,
        autoplay: false,
        pauseOnHover: true,
      }),
    ).toEqual({
      movement: "continuous",
      fit: "tiles",
      tileShape: "landscape",
      interval: 9,
      direction: "right",
      height: 300,
      heightMobile: 200,
      gap: 0,
      roundness: "lg",
      showArrows: false,
      autoplay: false,
      pauseOnHover: true,
    });
  });

  it("falls back on unknown values and clamps numbers to the editor's ranges", () => {
    const settings = resolveCarouselSettings({
      movement: "teleport",
      fit: 3,
      direction: null,
      roundness: "full",
      interval: 0.1,
      height: 99999,
      heightMobile: -5,
      gap: Number.NaN,
      showArrows: "yes",
      autoplay: 1,
    });
    expect(settings.movement).toBe("steps");
    expect(settings.fit).toBe("whole");
    expect(settings.direction).toBe("left");
    expect(settings.roundness).toBe("none");
    expect(settings.interval).toBe(CAROUSEL_LIMITS.interval.min);
    expect(settings.height).toBe(CAROUSEL_LIMITS.height.max);
    expect(settings.heightMobile).toBe(CAROUSEL_LIMITS.heightMobile.min);
    expect(settings.gap).toBe(CAROUSEL_DEFAULTS.gap);
    expect(settings.showArrows).toBe(true);
    expect(settings.autoplay).toBe(true);
  });
});

describe("toCarouselImages", () => {
  it("keeps the stored fields, the link and the id", () => {
    const [image] = toCarouselImages([
      { id: "a", url: "https://cdn.test/a.jpg", altText: "Salsa poster", width: 800, height: 1200, linkType: "url", linkTarget: "https://example.com" },
    ]);
    expect(image).toMatchObject({
      id: "a",
      url: "https://cdn.test/a.jpg",
      altText: "Salsa poster",
      label: "Salsa poster",
      width: 800,
      height: 1200,
      linkType: "url",
      linkTarget: "https://example.com",
    });
  });

  it("drops rows that have no image yet and numbers the fallback names by what is shown", () => {
    const images = toCarouselImages([
      { id: "empty", url: "" },
      { id: "b", url: "https://cdn.test/b.jpg", altText: "" },
      "https://cdn.test/c.jpg",
      null,
    ]);
    expect(images.map((image) => image.id)).toEqual(["b", "image-2"]);
    expect(images.map((image) => image.label)).toEqual(["Gallery image 1", "Gallery image 2"]);
    expect(images[0]?.linkType).toBeUndefined();
  });

  it("names a photo without a description in the page language", () => {
    expect(toCarouselImages([{ url: "https://cdn.test/a.jpg" }], "es")[0]?.label).toBe("Imagen 1 de la galería");
  });

  it("returns nothing for missing content", () => {
    expect(toCarouselImages(undefined)).toEqual([]);
  });
});

describe("storedRatio", () => {
  it("is width / height when both are known", () => {
    expect(storedRatio({ width: 800, height: 1200 })).toBeCloseTo(2 / 3);
  });

  it("is undefined when the size is missing or unusable", () => {
    expect(storedRatio({})).toBeUndefined();
    expect(storedRatio({ width: 800 })).toBeUndefined();
    expect(storedRatio({ width: 0, height: 100 })).toBeUndefined();
    expect(storedRatio({ width: 100, height: -1 })).toBeUndefined();
  });
});

describe("wrapPosition", () => {
  it("folds any position into one set of photos", () => {
    expect(wrapPosition(0, 100)).toBe(0);
    expect(wrapPosition(250, 100)).toBe(50);
    expect(wrapPosition(-30, 100)).toBe(70);
    expect(wrapPosition(100, 100)).toBe(0);
  });

  it("is 0 before the strip is measured", () => {
    expect(wrapPosition(250, 0)).toBe(0);
  });
});

describe("stepTarget", () => {
  it("visits every photo's centred position in order, like the reference strip", () => {
    // Measured on the reference: scrollLeft 931 → 1721 → 2217 → 2727 → 3284.
    const visited: number[] = [];
    let position = 0;
    for (let i = 0; i < 6; i++) {
      const target = stepTarget(STRIP, position, 1);
      if (!target) throw new Error("no target");
      visited.push(Math.round(target.position));
      position = target.position;
    }
    expect(visited).toEqual([94, 931, 1721, 2217, 2727, 3284]);
  });

  it("names the photo it centres", () => {
    expect(stepTarget(STRIP, 0, 1)?.index).toBe(1);
    expect(stepTarget(STRIP, 2217, 1)?.index).toBe(0);
  });

  it("steps back the other way", () => {
    // From the start, the previous centred photo is the first one (the strip moves right).
    const back = stepTarget(STRIP, 0, -1);
    expect(back?.index).toBe(0);
    expect(Math.round(back?.position ?? 0)).toBe(-463);
    const again = stepTarget(STRIP, back?.position ?? 0, -1);
    expect(again?.index).toBe(4);
    expect(Math.round(again?.position ?? 0)).toBe(2217 - CYCLE);
  });

  it("does not count the photo it is already on (sub-pixel rounding)", () => {
    expect(stepTarget(STRIP, 931.4, 1)?.index).toBe(3);
    expect(stepTarget(STRIP, 930.6, -1)?.index).toBe(1);
  });

  it("has nowhere to go before the strip is measured", () => {
    expect(stepTarget(EMPTY_GEOMETRY, 0, 1)).toBeUndefined();
  });
});

describe("nearestTarget / centredPosition", () => {
  it("settles a short drag on the closest photo", () => {
    expect(nearestTarget(STRIP, 950)?.index).toBe(2);
    expect(nearestTarget(STRIP, 1400)?.index).toBe(3);
    expect(nearestTarget(EMPTY_GEOMETRY, 10)).toBeUndefined();
  });

  it("finds a photo's centred position in the turn of the loop nearest to where the strip is", () => {
    expect(Math.round(centredPosition(STRIP, 2, 0))).toBe(931);
    expect(Math.round(centredPosition(STRIP, 2, 2 * CYCLE))).toBe(931 + 2 * CYCLE);
  });
});

describe("revealPosition", () => {
  it("centres the real photo when that keeps it inside the first set", () => {
    const target = revealPosition(STRIP, 2, 0);
    expect(target?.index).toBe(2);
    expect(wrapPosition(target?.position ?? 0, CYCLE)).toBeCloseTo(930.5);
  });

  it("shows the first photos from the start of the strip instead of a copy", () => {
    // Centring photo 0 would need a negative position, i.e. the copy after the last photo.
    const target = revealPosition(STRIP, 0, 0);
    expect(target).toEqual({ position: 0, index: -1 });
  });

  it("has no answer for a photo the strip does not have", () => {
    expect(revealPosition(STRIP, -1, 0)).toBeUndefined();
    expect(revealPosition(STRIP, 5, 0)).toBeUndefined();
  });

  it("stays in the turn of the loop the strip is on", () => {
    const target = revealPosition(STRIP, 0, 3 * CYCLE + 40);
    expect(target?.position).toBe(3 * CYCLE);
  });
});

describe("clonesNeeded", () => {
  it("repeats enough leading photos to cover one viewport, plus a spare", () => {
    // 498+26, 564+26, 1058+26 reach 2198 px ≥ 1425 px → 3 photos, +1 spare.
    expect(clonesNeeded(STRIP)).toBe(4);
  });

  it("goes round the set again when the photos do not fill the viewport", () => {
    const narrow: CarouselGeometry = { viewport: 1000, cycle: 240, offsets: [0, 120], widths: [100, 100] };
    // 120 px per photo → 9 photos reach 1080 px, +1 spare.
    expect(clonesNeeded(narrow)).toBe(10);
  });

  it("needs none for a single photo and a fixed number before measuring", () => {
    expect(clonesNeeded({ viewport: 500, cycle: 300, offsets: [0], widths: [274] })).toBe(0);
    expect(clonesNeeded({ ...EMPTY_GEOMETRY, offsets: [0, 0, 0] })).toBe(initialCloneCount(3));
    expect(initialCloneCount(1)).toBe(0);
    expect(initialCloneCount(3)).toBe(3);
    expect(initialCloneCount(40)).toBe(6);
  });

  it("is bounded even for a strip measured with no real size", () => {
    const broken: CarouselGeometry = { viewport: 100000, cycle: 2, offsets: [0, 1], widths: [0, 0] };
    expect(clonesNeeded(broken)).toBeLessThanOrEqual(120);
  });
});

describe("remapPosition", () => {
  it("keeps the same photo under the left edge when the strip is re-measured", () => {
    const half: CarouselGeometry = {
      viewport: 700,
      cycle: CYCLE / 2,
      offsets: OFFSETS.map((offset) => offset / 2),
      widths: WIDTHS.map((width) => width / 2),
    };
    // A quarter of the way into photo 2.
    const position = (OFFSETS[2] ?? 0) + 0.25 * (1058 + GAP);
    expect(remapPosition(STRIP, half, position)).toBeCloseTo(position / 2);
  });

  it("starts over when the photos changed or nothing was measured", () => {
    expect(remapPosition(STRIP, { ...STRIP, offsets: OFFSETS.slice(0, 4), widths: WIDTHS.slice(0, 4) }, 900)).toBe(0);
    expect(remapPosition(EMPTY_GEOMETRY, STRIP, 900)).toBe(0);
    expect(remapPosition(STRIP, EMPTY_GEOMETRY, 900)).toBe(0);
  });
});

describe("glideSpeed", () => {
  it("lets one photo pass per interval, on average", () => {
    expect(glideSpeed(STRIP, 4)).toBeCloseTo(CYCLE / 5 / 4);
    expect(glideSpeed(STRIP, 8)).toBeCloseTo(glideSpeed(STRIP, 4) / 2);
  });

  it("is 0 when there is nothing to move", () => {
    expect(glideSpeed(EMPTY_GEOMETRY, 4)).toBe(0);
    expect(glideSpeed(STRIP, 0)).toBe(0);
  });
});

describe("easeInOut", () => {
  it("starts at 0, ends at 1 and is symmetric", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0.25) + easeInOut(0.75)).toBeCloseTo(1);
    expect(easeInOut(-1)).toBe(0);
    expect(easeInOut(2)).toBe(1);
  });
});

describe("carouselImageSizes", () => {
  it("tells the browser how wide a photo is drawn on desktop and on phones", () => {
    expect(carouselImageSizes(2 / 3, { height: 700, heightMobile: 420 })).toBe(
      "(min-width: 768px) min(100vw, 467px), min(100vw, 280px)",
    );
  });
});
