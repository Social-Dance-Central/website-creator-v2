import { describe, expect, it } from "vitest";
import { variantUrlForUrl } from "@shared/image-variants";
import { scheduleImage, scheduleImageSrc } from "../schedule-images";

const CDN = "https://media.socialdancecentral.com";

describe("scheduleImageSrc (ARCH-SCHED-5)", () => {
  it("serves media-CDN uploads as resized WebP variants, sized per slot", () => {
    expect(scheduleImageSrc(`${CDN}/p/artist.png`, "artistCard")).toBe(variantUrlForUrl(`${CDN}/p/artist.png`, 400));
    expect(scheduleImageSrc(`${CDN}/p/artist.png`, "artistPopup")).toBe(variantUrlForUrl(`${CDN}/p/artist.png`, 600));
    expect(scheduleImageSrc(`${CDN}/p/team-bg.jpg`, "teamBackgroundSmall")).toBe(variantUrlForUrl(`${CDN}/p/team-bg.jpg`, 400));
    expect(scheduleImageSrc(`${CDN}/p/team-bg.jpg`, "teamBackground")).toBe(variantUrlForUrl(`${CDN}/p/team-bg.jpg`, 900));
  });

  it("builds real variant keys, not the original", () => {
    const src = scheduleImageSrc(`${CDN}/p/artist.png`, "artistCard");
    expect(src).toContain("__w400.");
    expect(src.endsWith(".webp")).toBe(true);
    expect(scheduleImageSrc(`${CDN}/p/artist.png`, "artistCard")).not.toBe(`${CDN}/p/artist.png`);
  });

  it("uses the crisp near-lossless variants for emblems and team logos", () => {
    expect(scheduleImageSrc(`${CDN}/p/emblem.png`, "emblem")).toBe(variantUrlForUrl(`${CDN}/p/emblem.png`, 400, "nearLossless"));
    expect(scheduleImageSrc(`${CDN}/p/logo.png`, "teamLogo")).toBe(variantUrlForUrl(`${CDN}/p/logo.png`, 800, "nearLossless"));
    // The competition logo under the scoreboard goes through the same slot table (ARCH-SCHED-10).
    expect(scheduleImageSrc(`${CDN}/p/cup.png`, "competitionLogo")).toBe(variantUrlForUrl(`${CDN}/p/cup.png`, 800, "nearLossless"));
  });

  it("leaves every other URL as uploaded (external hosts, relative export paths, blob previews)", () => {
    for (const url of ["https://cdn.test/a.png", "/media/a.png", "blob:http://localhost/1"]) {
      expect(scheduleImageSrc(url, "artistCard")).toBe(url);
    }
  });

  it("attaches the variant recovery handlers to the original upload", () => {
    const props = scheduleImage(`${CDN}/p/artist.png`, "artistCard");
    expect(props.src).toBe(variantUrlForUrl(`${CDN}/p/artist.png`, 400));
    expect(typeof props.onError).toBe("function");
    expect(typeof props.ref).toBe("function");
  });
});
