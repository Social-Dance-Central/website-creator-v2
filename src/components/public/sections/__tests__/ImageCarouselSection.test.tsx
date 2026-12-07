import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImageCarouselSection from "../ImageCarouselSection";

/** Fake layout (jsdom has none): four photos 300 px wide, 20 px apart, in a 500 px strip. */
const SLIDE = 300;
const GAP = 20;
const VIEWPORT = 500;
const PITCH = SLIDE + GAP;
const CYCLE = 4 * PITCH;
/** The strip's width as the fake layout reports it; a test may change it (a resize). */
let stripWidth = VIEWPORT;
/** Where the strip rests with photo `i` in the middle. */
const centred = (i: number) => i * PITCH + SLIDE / 2 - VIEWPORT / 2;

const IMAGES = [
  { id: "a", url: "https://cdn.test/a.jpg", altText: "Salsa poster", width: 800, height: 1200 },
  { id: "b", url: "https://cdn.test/b.jpg", altText: "Bachata poster", width: 800, height: 1000 },
  { id: "c", url: "https://cdn.test/c.jpg", altText: "Kizomba poster", width: 1200, height: 800 },
  { id: "d", url: "https://cdn.test/d.jpg", altText: "Zouk poster", width: 800, height: 1200 },
];

function setReducedMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function setTabHidden(hidden: boolean) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: hidden ? "hidden" : "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** How far the strip has travelled within one set of photos (px). */
function travelled(): number {
  const transform = screen.getByTestId("image-carousel-track").style.transform;
  const x = Number(/translate3d\((-?[\d.]+)px/.exec(transform)?.[1] ?? "NaN");
  return x === 0 ? 0 : -x;
}

/**
 * Let `ms` pass in small slices. React re-arms the wait for the next step when it
 * re-renders, which under `act` happens at the end of each slice: one long slice would
 * fit a single step however long it is.
 */
function wait(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 100) {
    act(() => { vi.advanceTimersByTime(Math.min(100, ms - elapsed)); });
  }
}

const viewport = () => screen.getByTestId("image-carousel-viewport");
const photos = () => within(screen.getByTestId("image-carousel-track")).getAllByRole("group", { hidden: false });
const copies = () =>
  [...screen.getByTestId("image-carousel-track").children].filter((el) => el.getAttribute("data-carousel-clone") === "true");

beforeEach(() => {
  stripWidth = VIEWPORT;
  vi.useFakeTimers();
  setReducedMotion(false);
  setTabHidden(false);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute("data-carousel-index") ? SLIDE : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute("data-carousel-index")) return 0;
    return Array.from(this.parentElement?.children ?? []).indexOf(this) * PITCH;
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.getAttribute("data-testid") === "image-carousel-viewport" ? stripWidth : 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ImageCarouselSection: the strip", () => {
  it("shows every photo once to assistive technology, in a labelled carousel", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const region = screen.getByRole("region", { name: "Image carousel" });
    expect(region.getAttribute("aria-roledescription")).toBe("carousel");
    expect(photos().map((el) => el.getAttribute("aria-label"))).toEqual(["1 of 4", "2 of 4", "3 of 4", "4 of 4"]);
    expect(photos().map((el) => el.getAttribute("aria-roledescription"))).toEqual(["slide", "slide", "slide", "slide"]);
    for (const name of ["Salsa poster", "Bachata poster", "Kizomba poster", "Zouk poster"]) {
      expect(screen.getAllByRole("img", { name })).toHaveLength(1);
    }
  });

  it("closes the loop with copies that are hidden from assistive technology and from Tab", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    // 300 + 20 px per photo: two photos cover the 500 px strip, plus one spare.
    expect(copies()).toHaveLength(3);
    expect(copies().map((el) => el.getAttribute("data-carousel-index"))).toEqual(["0", "1", "2"]);
    for (const copy of copies()) {
      expect(copy.getAttribute("aria-hidden")).toBe("true");
      expect(copy.querySelector("button")?.getAttribute("tabindex")).toBe("-1");
      expect(copy.querySelector("img")?.getAttribute("alt")).toBe("");
    }
    // The real photos stay in the Tab order.
    expect(photos()[0]?.querySelector("button")?.hasAttribute("tabindex")).toBe(false);
  });

  it("shows a placeholder when there are no photos", () => {
    render(<ImageCarouselSection images={[{ id: "x", url: "" }]} />);
    expect(screen.getByText("No images added yet")).toBeInTheDocument();
    expect(screen.queryByTestId("image-carousel")).toBeNull();
  });

  it("sets itself up when the first photos arrive in a carousel that started empty", () => {
    // The editor's flow: add the section (no photos yet), then upload.
    const { rerender } = render(<ImageCarouselSection images={[]} gap={GAP} />);
    expect(screen.getByText("No images added yet")).toBeInTheDocument();
    rerender(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    // Measured: the strip's own width is known, and it moves.
    expect(viewport().style.getPropertyValue("--ic-vw")).toBe("500px");
    wait(5000);
    expect(travelled()).toBe(centred(1));
    // Listening: a hidden tab stops it.
    act(() => { setTabHidden(true); });
    wait(20000);
    expect(travelled()).toBe(centred(1));
  });

  it("shows one photo still: no copies, no arrows, no pause button", () => {
    render(<ImageCarouselSection images={IMAGES.slice(0, 1)} gap={GAP} />);
    expect(copies()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Next image" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause the carousel" })).toBeNull();
    wait(20000);
    expect(travelled()).toBe(0);
  });

  it("sets the two heights, the gap and the corners", () => {
    render(<ImageCarouselSection images={IMAGES} height={500} heightMobile={300} gap={12} roundness="md" />);
    const region = screen.getByTestId("image-carousel");
    expect(region.style.getPropertyValue("--ic-h")).toBe("500px");
    expect(region.style.getPropertyValue("--ic-h-m")).toBe("300px");
    expect(viewport().className).toContain("h-[var(--ic-h-m)]");
    expect(viewport().className).toContain("md:h-[var(--ic-h)]");
    expect(screen.getByTestId("image-carousel-track").style.gap).toBe("12px");
    expect(photos()[0]?.style.borderRadius).toBe("12px");
  });

  it("leaves the screen-width fallback while the strip has no width (a hidden container)", () => {
    stripWidth = 0;
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    // "0px" here would clamp every photo to nothing until something measured again.
    expect(viewport().style.getPropertyValue("--ic-vw")).toBe("");
  });

  it("keeps a photo no wider than the strip", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    expect(viewport().style.getPropertyValue("--ic-vw")).toBe("500px");
    expect(photos()[0]?.className).toContain("max-w-[var(--ic-vw,100vw)]");
  });
});

describe("ImageCarouselSection: image fit", () => {
  it("shows whole photos, each as wide as its own shape", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    expect(photos().map((el) => Number.parseFloat(el.style.aspectRatio).toFixed(3))).toEqual(["0.667", "0.800", "1.500", "0.667"]);
    expect(screen.getByRole("img", { name: "Salsa poster" }).className).toContain("object-contain");
  });

  it("crops every photo to the same tile", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} imageFit="tiles" tileShape="square" />);
    expect(new Set(photos().map((el) => Number.parseFloat(el.style.aspectRatio)))).toEqual(new Set([1]));
    expect(screen.getByRole("img", { name: "Salsa poster" }).className).toContain("object-cover");
  });

  it("reads the shape of a photo stored without a size once it has loaded", () => {
    const unsized = IMAGES.map(({ id, url, altText }) => ({ id, url, altText }));
    render(<ImageCarouselSection images={unsized} gap={GAP} />);
    const first = photos()[0];
    expect(Number.parseFloat(first?.style.aspectRatio ?? "")).toBeCloseTo(0.75);

    const img = screen.getByRole("img", { name: "Salsa poster" });
    Object.defineProperty(img, "naturalWidth", { configurable: true, value: 1000 });
    Object.defineProperty(img, "naturalHeight", { configurable: true, value: 500 });
    fireEvent.load(img);
    expect(Number.parseFloat(photos()[0]?.style.aspectRatio ?? "")).toBe(2);
    // Its copy takes the same shape.
    expect(Number.parseFloat((copies()[0] as HTMLElement).style.aspectRatio)).toBe(2);
  });
});

describe("ImageCarouselSection: movement", () => {
  it("starts flush left and centres one photo at a time", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    expect(travelled()).toBe(0);

    wait(3900);
    expect(travelled()).toBe(0);

    // The step: a slide of at most 0.8 s, not a jump.
    wait(400);
    expect(travelled()).toBeGreaterThan(0);
    expect(travelled()).toBeLessThan(centred(1));
    wait(700);
    expect(travelled()).toBe(centred(1));

    wait(4000);
    expect(travelled()).toBe(centred(2));
  });

  it("runs on past the last photo without a jump back", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(4 * 4000 + 1000);
    // Photo 1 again after photos 1, 2, 3 and 0: one full set further along.
    expect(travelled()).toBe((centred(0) + CYCLE) % CYCLE);
    wait(4000);
    expect(travelled()).toBe(centred(1));
  });

  it("travels to the right when asked to", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} direction="right" />);
    wait(5000);
    // Photo 0 centred: the strip has moved right, showing the end of the set on the left.
    expect(travelled()).toBe(centred(0) + CYCLE);
    wait(4000);
    expect(travelled()).toBe(centred(3));
  });

  it("waits the configured number of seconds per photo", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} interval={10} />);
    wait(9900);
    expect(travelled()).toBe(0);
    wait(1100);
    expect(travelled()).toBe(centred(1));
  });

  it("glides at a constant speed in continuous mode: one photo per interval", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} movement="continuous" interval={4} />);
    wait(2000);
    // 320 px per photo / 4 s = 80 px per second.
    expect(travelled()).toBeGreaterThan(150);
    expect(travelled()).toBeLessThan(165);
    const afterTwo = travelled();
    wait(2000);
    expect(travelled() - afterTwo).toBeGreaterThan(150);
    expect(travelled() - afterTwo).toBeLessThan(165);
  });

  it("glides the other way to the right", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} movement="continuous" direction="right" />);
    wait(1000);
    expect(travelled()).toBeGreaterThan(CYCLE - 90);
    expect(travelled()).toBeLessThan(CYCLE - 70);
  });

  it("stays put with autoplay off, and still answers the arrows", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} autoplay={false} />);
    wait(20000);
    expect(travelled()).toBe(0);
    expect(screen.queryByRole("button", { name: "Pause the carousel" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("never moves on its own with reduced motion; an arrow changes photo at once", () => {
    setReducedMotion(true);
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(20000);
    expect(travelled()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    expect(travelled()).toBe(centred(1));
  });
});

describe("ImageCarouselSection: controls", () => {
  it("moves with the arrows and gives the new photo its full time", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(3000);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    wait(1000);
    expect(travelled()).toBe(centred(1));
    // 3 s had passed before the click: the automatic step does not fire 1 s later.
    wait(2500);
    expect(travelled()).toBe(centred(1));
    wait(1500);
    expect(travelled()).toBe(centred(2));

    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("moves one photo per press, even when pressed faster than the slide", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} autoplay={false} />);
    const next = screen.getByRole("button", { name: "Next image" });
    fireEvent.click(next);
    wait(100);
    fireEvent.click(next);
    wait(100);
    fireEvent.click(next);
    wait(1000);
    expect(travelled()).toBe(centred(3));
    // A press the other way mid-slide turns back to the photo just left.
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    wait(100);
    fireEvent.click(next);
    wait(1000);
    expect(travelled()).toBe(centred(3));
  });

  it("hides the arrows when they are switched off", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} showArrows={false} />);
    expect(screen.queryByRole("button", { name: "Next image" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous image" })).toBeNull();
  });

  it("has a pause button that stops and restarts the movement", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause the carousel" }));
    wait(20000);
    expect(travelled()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Play the carousel" }));
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("keeps moving under the mouse by default", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    fireEvent.pointerEnter(screen.getByTestId("image-carousel"), { pointerType: "mouse" });
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("with pause on hover, stops under a mouse but not after a tap", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} pauseOnHover />);
    const region = screen.getByTestId("image-carousel");
    // A tap fires pointerenter and never pointerleave: it must not freeze the strip.
    fireEvent.pointerEnter(region, { pointerType: "touch" });
    wait(5000);
    expect(travelled()).toBe(centred(1));

    fireEvent.pointerEnter(region, { pointerType: "mouse" });
    wait(20000);
    expect(travelled()).toBe(centred(1));
    fireEvent.pointerLeave(region, { pointerType: "mouse" });
    wait(5000);
    expect(travelled()).toBe(centred(2));
  });

  it("holds still while the tab is hidden", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    act(() => { setTabHidden(true); });
    wait(20000);
    expect(travelled()).toBe(0);
    act(() => { setTabHidden(false); });
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("holds still while keyboard focus is inside, and brings the focused photo into view", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const third = photos()[2]?.querySelector("button");
    if (!third) throw new Error("no photo button");
    vi.spyOn(third, "matches").mockImplementation((selector: string) => selector === ":focus-visible");
    fireEvent.focus(third);
    wait(1000);
    expect(travelled()).toBe(centred(2));
    wait(20000);
    expect(travelled()).toBe(centred(2));

    fireEvent.blur(third, { relatedTarget: document.body });
    wait(5000);
    expect(travelled()).toBe(centred(3));
  });

  it("shows a focused first photo from the start of the strip, never its copy", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(9000);
    expect(travelled()).toBe(centred(2));
    const first = photos()[0]?.querySelector("button");
    if (!first) throw new Error("no photo button");
    vi.spyOn(first, "matches").mockImplementation((selector: string) => selector === ":focus-visible");
    fireEvent.focus(first);
    wait(1000);
    expect(travelled()).toBe(0);
  });

  it("moves on again when a mouse click takes focus from a tabbed-to photo to an arrow", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const third = photos()[2]?.querySelector("button");
    if (!third) throw new Error("no photo button");
    vi.spyOn(third, "matches").mockImplementation((selector: string) => selector === ":focus-visible");
    fireEvent.focus(third);
    wait(1000);
    expect(travelled()).toBe(centred(2));

    // The click moves focus inside the strip: no blur out of it ever happens.
    const next = screen.getByRole("button", { name: "Next image" });
    vi.spyOn(next, "matches").mockReturnValue(false);
    fireEvent.blur(third, { relatedTarget: next });
    fireEvent.focus(next, { relatedTarget: third });
    fireEvent.click(next);
    wait(1000);
    expect(travelled()).toBe(centred(3));
    wait(4000);
    expect(travelled()).toBe(centred(0) + CYCLE);
  });

  it("does not stop for a mouse click's focus", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const next = screen.getByRole("button", { name: "Next image" });
    vi.spyOn(next, "matches").mockReturnValue(false);
    fireEvent.focus(next);
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("draws a photo's focus ring above the photo, not under it", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const control = photos()[0]?.querySelector("button");
    // An inset ring on the control itself is painted beneath its <img>.
    expect(control?.className).toContain("focus-visible:after:shadow-");
    expect(control?.className).toContain("after:absolute");
    expect(control?.className).not.toContain("focus-visible:ring-inset");
  });

  it("keeps a focused first photo in view when the strip is re-measured mid-slide", () => {
    const { rerender } = render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(9000);
    expect(travelled()).toBe(centred(2));
    const first = photos()[0]?.querySelector("button");
    if (!first) throw new Error("no photo button");
    vi.spyOn(first, "matches").mockImplementation((selector: string) => selector === ":focus-visible");
    fireEvent.focus(first);
    wait(100);
    // Mid-slide the window is resized. This slide is not heading for a centred photo:
    // the first photo is shown from the start of the strip.
    stripWidth = 600;
    rerender(<ImageCarouselSection images={IMAGES} gap={GAP} height={500} />);
    wait(1000);
    expect(travelled()).toBe(0);
  });

  it("keeps its place when the photo it is sliding to is removed", () => {
    const { rerender } = render(<ImageCarouselSection images={IMAGES} gap={GAP} autoplay={false} />);
    const next = screen.getByRole("button", { name: "Next image" });
    fireEvent.click(next);
    wait(1000);
    fireEvent.click(next);
    wait(1000);
    fireEvent.click(next);
    wait(100);
    // Sliding to the fourth photo, which now goes away with the third.
    rerender(<ImageCarouselSection images={IMAGES.slice(0, 2)} gap={GAP} autoplay={false} />);
    wait(1000);
    expect(travelled()).toBe(0);
  });

  it("undoes the browser's own scroll of the clipped strip", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    viewport().scrollLeft = 240;
    fireEvent.scroll(viewport());
    expect(viewport().scrollLeft).toBe(0);
  });
});

describe("ImageCarouselSection: click", () => {
  it("opens a photo without a link in the full-screen viewer and waits while it is open", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    fireEvent.click(screen.getByRole("img", { name: "Bachata poster" }));
    const viewer = screen.getByRole("dialog");
    expect(within(viewer).getByText("2 of 4")).toBeInTheDocument();
    expect(within(viewer).getByRole("img", { name: "Bachata poster" }).getAttribute("src")).toBe("https://cdn.test/b.jpg");
    wait(20000);
    expect(travelled()).toBe(0);
  });

  it("opens the same photo from one of its copies", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    const copyButton = copies()[1]?.querySelector("button");
    if (!copyButton) throw new Error("no copy");
    fireEvent.click(copyButton);
    expect(within(screen.getByRole("dialog")).getByText("2 of 4")).toBeInTheDocument();
  });

  it("does not take hovering the open viewer for hovering the strip", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} pauseOnHover />);
    fireEvent.click(screen.getByRole("img", { name: "Bachata poster" }));
    const viewer = screen.getByRole("dialog");
    // The viewer is portalled out of the strip; were it a React child, this would
    // mark the strip as hovered, and closing the viewer would never end that hover.
    fireEvent.pointerEnter(viewer, { pointerType: "mouse" });
    fireEvent.mouseOver(viewer);
    fireEvent.click(within(viewer).getByRole("button", { name: "Close lightbox" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("makes a photo with a link a real link instead", () => {
    const linked = [
      { ...IMAGES[0], linkType: "url", linkTarget: "https://example.com/classes" },
      ...IMAGES.slice(1),
    ];
    render(<ImageCarouselSection images={linked} gap={GAP} />);
    const link = screen.getByRole("link", { name: "Salsa poster" });
    expect(link.getAttribute("href")).toBe("https://example.com/classes");
    expect(link.getAttribute("target")).toBe("_blank");
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The other photos still open larger.
    expect(photos()[1]?.querySelector("button")).not.toBeNull();
  });

  it("links a photo to a section of the page", () => {
    const linked = [{ ...IMAGES[0], linkType: "scroll-to-section", linkTarget: "prices" }, ...IMAGES.slice(1)];
    render(<ImageCarouselSection images={linked} gap={GAP} />);
    expect(screen.getByRole("link", { name: "Salsa poster" }).getAttribute("href")).toContain("#section-prices");
  });
});

describe("ImageCarouselSection: drag and swipe", () => {
  const press = (x: number, y = 100) => {
    fireEvent.pointerDown(viewport(), { pointerId: 1, pointerType: "touch", button: 0, clientX: x, clientY: y });
  };
  const moveTo = (x: number, y = 100) => {
    fireEvent.pointerMove(viewport(), { pointerId: 1, pointerType: "touch", clientX: x, clientY: y });
  };
  const release = (x: number, y = 100) => {
    fireEvent.pointerUp(viewport(), { pointerId: 1, pointerType: "touch", clientX: x, clientY: y });
  };

  it("follows the finger, then settles on the next photo", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400);
    moveTo(380);
    expect(travelled()).toBe(20);
    moveTo(300);
    expect(travelled()).toBe(100);
    release(300);
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("swipes back the other way", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    wait(9000);
    expect(travelled()).toBe(centred(2));
    press(100);
    moveTo(200);
    release(200);
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("settles back after a short drag", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} autoplay={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    wait(1000);
    press(300);
    // Slow and short: under the distance and the speed that move on.
    wait(400);
    moveTo(285);
    wait(400);
    release(285);
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("does not open the photo the drag ended on", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400);
    moveTo(300);
    release(300);
    fireEvent.click(screen.getByRole("img", { name: "Salsa poster" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("settles back on the photo it was on when the browser takes the gesture away", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} autoplay={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    wait(1000);
    press(400);
    moveTo(350);
    expect(travelled()).toBe(centred(1) + 50);
    // A release here would move on to the next photo (50 px is a swipe). A cancelled
    // gesture is not a swipe, and its own coordinates mean nothing.
    fireEvent.pointerCancel(viewport(), { pointerId: 1, pointerType: "touch", clientX: 0, clientY: 0 });
    wait(1000);
    expect(travelled()).toBe(centred(1));
  });

  it("carries on after a second finger touched the strip during a drag", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400);
    moveTo(340);
    expect(travelled()).toBe(60);
    // A second finger lands and lifts without dragging; the first one then lifts.
    fireEvent.pointerDown(viewport(), { pointerId: 2, pointerType: "touch", button: 0, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(viewport(), { pointerId: 2, pointerType: "touch", clientX: 200, clientY: 100 });
    release(340);
    wait(1000);
    // The drag ended with its own finger: it settled on the next photo…
    expect(travelled()).toBe(centred(1));
    // …and the automatic movement is not held any more.
    wait(4000);
    expect(travelled()).toBe(centred(2));
  });

  it("ends a drag whose pointer capture was lost", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400);
    moveTo(340);
    fireEvent.lostPointerCapture(viewport(), { pointerId: 1, pointerType: "touch" });
    wait(5000);
    expect(travelled()).toBe(centred(1));
  });

  it("leaves a tap and a vertical swipe alone", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400, 100);
    moveTo(404, 160);
    release(404, 160);
    expect(travelled()).toBe(0);
    // Not a drag, so the tap still opens the photo.
    fireEvent.click(screen.getByRole("img", { name: "Salsa poster" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("holds the automatic movement while dragging", () => {
    render(<ImageCarouselSection images={IMAGES} gap={GAP} />);
    press(400);
    moveTo(380);
    wait(20000);
    expect(travelled()).toBe(20);
  });
});
