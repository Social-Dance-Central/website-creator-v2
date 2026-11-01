import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canvasMeasure,
  fontSamples,
  loadImage,
  loadLayoutFonts,
  paintOp,
  readCanvasTheme,
  renderLayoutToPng,
  resolveCssColor,
  scaleOps,
  type CanvasOp,
  type LoadedImages,
} from "../schedule-canvas";

/** A recording stand-in for CanvasRenderingContext2D: every call and property write lands in `log`. */
function recordingCtx(opts: { roundRect?: boolean } = {}) {
  const log: { call: string; args: unknown[] }[] = [];
  const gradients: { kind: string; args: unknown[]; stops: [number, string][] }[] = [];
  const state: Record<string, unknown> = {};
  const rec = (call: string) => (...args: unknown[]) => { log.push({ call, args }); };
  const gradient = (kind: string) => (...args: unknown[]) => {
    const g = { kind, args, stops: [] as [number, string][] };
    gradients.push(g);
    log.push({ call: kind, args });
    return { addColorStop: (o: number, c: string) => { g.stops.push([o, c]); } };
  };
  const target: Record<string, unknown> = {
    createLinearGradient: gradient("createLinearGradient"),
    createRadialGradient: gradient("createRadialGradient"),
    fillRect: rec("fillRect"),
    drawImage: rec("drawImage"),
    beginPath: rec("beginPath"),
    rect: rec("rect"),
    fill: () => { log.push({ call: "fill", args: [state.globalAlpha, state.fillStyle] }); },
    stroke: () => { log.push({ call: "stroke", args: [state.globalAlpha, state.strokeStyle, state.lineWidth] }); },
    fillText: (...args: unknown[]) => {
      log.push({ call: "fillText", args: [...args, state.font, state.fillStyle, state.textAlign] });
    },
  };
  if (opts.roundRect !== false) target.roundRect = rec("roundRect");
  // Property writes are remembered so the alpha active at draw time can be read back.
  const ctx = new Proxy(target, {
    get: (t, p: string) => (p in t ? t[p] : state[p]),
    set: (_t, p: string, v: unknown) => { state[p] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const calls = (name: string) => log.filter((l) => l.call === name);
  return { ctx, log, calls, gradients, state };
}

const noImages: LoadedImages = {};

describe("paintOp", () => {
  it("paints a gradient as a vertical two-stop fill over the box", () => {
    const { ctx, calls, gradients } = recordingCtx();
    paintOp(ctx, { kind: "gradient", x: 10, y: 20, w: 300, h: 400, from: "red", to: "blue" }, noImages);
    expect(gradients[0]?.args).toEqual([0, 20, 0, 420]);
    expect(gradients[0]?.stops).toEqual([[0, "red"], [1, "blue"]]);
    expect(calls("fillRect")[0]?.args).toEqual([10, 20, 300, 400]);
  });

  it("paints a scrim with the colour at each stop alpha", () => {
    const { ctx, calls, gradients } = recordingCtx();
    paintOp(
      ctx,
      { kind: "scrim", x: 0, y: 0, w: 100, h: 200, color: "rgb(10, 20, 30)", stops: [[0, 0], [1, 0.8]] },
      noImages,
    );
    expect(gradients[0]?.stops).toEqual([[0, "rgba(10, 20, 30, 0)"], [1, "rgba(10, 20, 30, 0.8)"]]);
    expect(calls("fillRect")[0]?.args).toEqual([0, 0, 100, 200]);
  });

  it("paints a glow as a radial fade to the same colour at the op alpha, then restores alpha", () => {
    const { ctx, calls, gradients, state } = recordingCtx();
    paintOp(ctx, { kind: "glow", x: 50, y: 60, r: 40, color: "rgb(1, 2, 3)", alpha: 0.4 }, noImages);
    expect(gradients[0]?.kind).toBe("createRadialGradient");
    expect(gradients[0]?.args).toEqual([50, 60, 0, 50, 60, 40]);
    expect(gradients[0]?.stops).toEqual([[0, "rgb(1, 2, 3)"], [1, "rgba(1, 2, 3, 0)"]]);
    expect(calls("fillRect")[0]?.args).toEqual([10, 20, 80, 80]);
    expect(state.globalAlpha).toBe(1);
  });

  it("draws a non-background image whole and skips an image that did not load", () => {
    const { ctx, calls } = recordingCtx();
    const logo = { naturalWidth: 100, naturalHeight: 50 } as HTMLImageElement;
    paintOp(ctx, { kind: "image", key: "logo", x: 5, y: 6, w: 70, h: 35 }, { logo });
    expect(calls("drawImage")[0]?.args).toEqual([logo, 5, 6, 70, 35]);

    const missing = recordingCtx();
    paintOp(missing.ctx, { kind: "image", key: "logo", x: 0, y: 0, w: 1, h: 1 }, { logo: undefined });
    expect(missing.calls("drawImage")).toHaveLength(0);
  });

  it("draws the background image cover-cropped and centred", () => {
    const { ctx, calls } = recordingCtx();
    // A wide 400x100 photo into a square 100x100 box: crop the sides, keep full height.
    const bg = { naturalWidth: 400, naturalHeight: 100 } as HTMLImageElement;
    paintOp(ctx, { kind: "image", key: "background", x: 0, y: 0, w: 100, h: 100 }, { background: bg });
    expect(calls("drawImage")[0]?.args).toEqual([bg, 150, 0, 100, 100, 0, 0, 100, 100]);
  });

  it("applies the image alpha only while drawing", () => {
    const { ctx, state } = recordingCtx();
    const seen: unknown[] = [];
    const img = { naturalWidth: 10, naturalHeight: 10 } as HTMLImageElement;
    const spyCtx = new Proxy(ctx, {
      get: (t, p: string) => {
        if (p === "drawImage") return () => { seen.push(state.globalAlpha); };
        return Reflect.get(t, p) as unknown;
      },
    });
    paintOp(spyCtx, { kind: "image", key: "x", x: 0, y: 0, w: 1, h: 1, alpha: 0.3 }, { x: img });
    expect(seen).toEqual([0.3]);
    expect(state.globalAlpha).toBe(1);
  });

  it("fills a rounded rect with roundRect and strokes at a quarter alpha when asked", () => {
    const { ctx, calls } = recordingCtx();
    paintOp(ctx, { kind: "rect", x: 1, y: 2, w: 30, h: 40, r: 8, fill: "#123", alpha: 0.5, stroke: "#fff" }, noImages);
    expect(calls("roundRect")[0]?.args).toEqual([1, 2, 30, 40, 8]);
    expect(calls("rect")).toHaveLength(0);
    expect(calls("fill")[0]?.args).toEqual([0.5, "#123"]);
    expect(calls("stroke")[0]?.args).toEqual([0.25, "#fff", 2]);
  });

  it("falls back to a plain rect when the radius is zero or roundRect is unsupported, and skips the stroke by default", () => {
    const square = recordingCtx();
    paintOp(square.ctx, { kind: "rect", x: 0, y: 0, w: 5, h: 5, r: 0, fill: "#000" }, noImages);
    expect(square.calls("rect")[0]?.args).toEqual([0, 0, 5, 5]);
    expect(square.calls("roundRect")).toHaveLength(0);
    expect(square.calls("stroke")).toHaveLength(0);
    expect(square.calls("fill")[0]?.args).toEqual([1, "#000"]);

    const old = recordingCtx({ roundRect: false });
    paintOp(old.ctx, { kind: "rect", x: 0, y: 0, w: 5, h: 5, r: 4, fill: "#000" }, noImages);
    expect(old.calls("rect")).toHaveLength(1);
  });

  it("draws text with its font, fill and alignment (left by default)", () => {
    const { ctx, calls } = recordingCtx();
    paintOp(ctx, { kind: "text", x: 9, y: 11, text: "Hello", font: "700 20px X", fill: "#abc" }, noImages);
    paintOp(ctx, { kind: "text", x: 1, y: 2, text: "Bye", font: "400 10px Y", fill: "#def", align: "center" }, noImages);
    expect(calls("fillText")[0]?.args).toEqual(["Hello", 9, 11, "700 20px X", "#abc", "left"]);
    expect(calls("fillText")[1]?.args).toEqual(["Bye", 1, 2, "400 10px Y", "#def", "center"]);
  });
});

describe("scaleOps and fontSamples", () => {
  it("returns the same ops at scale 1 and shrinks positions, radii and font sizes otherwise", () => {
    const ops: CanvasOp[] = [
      { kind: "text", x: 300, y: 100, text: "Hi", font: "700 20px X", fill: "#000" },
      { kind: "rect", x: 100, y: 50, w: 200, h: 40, r: 10, fill: "#111" },
      { kind: "glow", x: 200, y: 200, r: 100, color: "#fff", alpha: 1 },
    ];
    expect(scaleOps(ops, 1, 200)).toBe(ops);
    const out = scaleOps(ops, 0.5, 200);
    expect(out[0]).toMatchObject({ x: 250, y: 50, font: "700 10px X" });
    expect(out[1]).toMatchObject({ x: 150, y: 25, w: 100, h: 20, r: 5 });
    expect(out[2]).toMatchObject({ x: 200, y: 100, r: 50 });
  });

  it("collects the distinct characters drawn with each font", () => {
    const samples = fontSamples([
      { kind: "text", x: 0, y: 0, text: "abca", font: "A", fill: "#0" },
      { kind: "text", x: 0, y: 0, text: "cd", font: "A", fill: "#0" },
      { kind: "text", x: 0, y: 0, text: "z", font: "B", fill: "#0" },
      { kind: "rect", x: 0, y: 0, w: 1, h: 1, r: 0, fill: "#0" },
    ]);
    expect(samples.get("A")).toBe("abcd");
    expect(samples.get("B")).toBe("z");
    expect(samples.size).toBe(2);
  });
});

describe("loadLayoutFonts", () => {
  const ops: CanvasOp[] = [{ kind: "text", x: 0, y: 0, text: "Hi", font: "700 20px Foo", fill: "#000" }];

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const docWith = (fonts: unknown) => ({ fonts }) as unknown as Document;

  it("is a no-op when the document has no FontFaceSet", async () => {
    await expect(loadLayoutFonts(docWith(undefined), ops)).resolves.toBeUndefined();
  });

  it("loads every font with the text it draws and resolves as soon as they load, without waiting for the timeout", async () => {
    const load = vi.fn(() => Promise.resolve([]));
    let done = false;
    const p = loadLayoutFonts(docWith({ load }), ops, 10_000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledWith("700 20px Foo", "Hi");
    expect(done).toBe(true);
    await p;
    // The race loser's timer was cleared: nothing is left pending.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("gives up at the timeout when a face never settles", async () => {
    const load = vi.fn(() => new Promise<FontFace[]>(() => undefined));
    let done = false;
    const p = loadLayoutFonts(docWith({ load }), ops, 3000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    await p;
  });

  it("swallows a rejected load (the canvas falls back to the next family)", async () => {
    const load = vi.fn(() => Promise.reject(new Error("network")));
    await expect(loadLayoutFonts(docWith({ load }), ops)).resolves.toBeUndefined();
  });
});

describe("loadImage", () => {
  let created: { crossOrigin?: string; src?: string; naturalWidth: number; onload?: () => void; onerror?: () => void };
  const docStub = () =>
    ({
      createElement: () => (created = { naturalWidth: 10 }),
      defaultView: window,
    }) as unknown as Document;

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("resolves null without touching the DOM when there is no source", async () => {
    await expect(loadImage(document, undefined)).resolves.toBeNull();
    await expect(loadImage(document, "")).resolves.toBeNull();
  });

  it("requests a remote image with CORS and resolves the element once it loads", async () => {
    const p = loadImage(docStub(), "https://cdn.test/a.jpg");
    expect(created.crossOrigin).toBe("anonymous");
    expect(created.src).toBe("https://cdn.test/a.jpg?cors=1");
    created.onload?.();
    await expect(p).resolves.toBe(created);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resolves null for a zero-size image and for a load error", async () => {
    const empty = loadImage(docStub(), "/a.png");
    created.naturalWidth = 0;
    created.onload?.();
    await expect(empty).resolves.toBeNull();

    const failed = loadImage(docStub(), "/b.png");
    created.onerror?.();
    await expect(failed).resolves.toBeNull();
  });

  it("gives up after the timeout when the image never settles", async () => {
    const p = loadImage(docStub(), "/slow.png", 5000);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(p).resolves.toBeNull();
  });
});

describe("canvasMeasure", () => {
  it("measures with the given font on a scratch canvas", () => {
    const fonts: string[] = [];
    const ctx = {
      set font(v: string) { fonts.push(v); },
      measureText: (s: string) => ({ width: s.length * 7 }),
    };
    const doc = { createElement: () => ({ getContext: () => ctx }) } as unknown as Document;
    const measure = canvasMeasure(doc);
    expect(measure("hello", "400 12px X")).toBe(35);
    expect(fonts).toEqual(["400 12px X"]);
  });

  it("throws when a 2D context is not available", () => {
    const doc = { createElement: () => ({ getContext: () => null }) } as unknown as Document;
    expect(() => canvasMeasure(doc)).toThrow("Canvas is not available");
  });
});

describe("readCanvasTheme and resolveCssColor", () => {
  /** Computed style as a browser resolves it: known custom properties become concrete colours. */
  const resolved: Record<string, string> = {
    "var(--background)": "rgb(10, 10, 10)",
    "var(--gradient-end, var(--background))": "rgb(20, 20, 20)",
    "var(--glow-color, var(--accent))": "rgb(1, 2, 3)",
    "var(--card)": "rgb(30, 30, 30)",
    "var(--foreground)": "rgb(250, 250, 250)",
    "var(--card-foreground, var(--foreground))": "rgb(240, 240, 240)",
    "var(--muted-foreground)": "rgb(150, 150, 150)",
    "var(--accent)": "rgb(200, 0, 100)",
    "var(--primary)": "rgb(0, 120, 255)",
  };
  const families: Record<string, string> = {
    "var(--font-heading), sans-serif": "Playfair, sans-serif",
    "var(--font-body), sans-serif": "Inter, sans-serif",
  };

  /** A stub root whose document hands out a probe element and a scripted getComputedStyle. */
  function stubRoot(overrides: { color?: (css: string) => string; fontFamily?: (css: string) => string } = {}) {
    const probe = {
      style: {} as Record<string, string>,
      removed: false,
      remove() { this.removed = true; },
    };
    const getComputedStyle = () => ({
      color: (overrides.color ?? ((c: string) => resolved[c] ?? ""))(probe.style.color ?? ""),
      fontFamily: (overrides.fontFamily ?? ((f: string) => families[f] ?? ""))(probe.style.fontFamily ?? ""),
    });
    const root = {
      ownerDocument: { createElement: () => probe, defaultView: { getComputedStyle } },
      appendChild: vi.fn(),
    } as unknown as HTMLElement;
    return { root, probe };
  }

  it("reads every theme slot through a probe and removes the probe afterwards", () => {
    const { root, probe } = stubRoot();
    expect(readCanvasTheme(root)).toEqual({
      background: "rgb(10, 10, 10)",
      gradientEnd: "rgb(20, 20, 20)",
      glow: "rgb(1, 2, 3)",
      card: "rgb(30, 30, 30)",
      text: "rgb(250, 250, 250)",
      cardText: "rgb(240, 240, 240)",
      muted: "rgb(150, 150, 150)",
      accent: "rgb(200, 0, 100)",
      primary: "rgb(0, 120, 255)",
      headingFont: "Playfair, sans-serif",
      bodyFont: "Inter, sans-serif",
    });
    expect(probe.removed).toBe(true);
  });

  it("falls back to safe defaults when a variable does not resolve", () => {
    const { root, probe } = stubRoot({ color: () => "", fontFamily: () => "" });
    const theme = readCanvasTheme(root);
    expect(theme).toMatchObject({
      background: "#000",
      gradientEnd: "#000", // the gradient end falls back to the resolved background
      glow: "#fff",
      card: "#222",
      text: "#fff",
      muted: "#aaa",
      headingFont: "sans-serif",
      bodyFont: "sans-serif",
    });
    expect(probe.removed).toBe(true);
  });

  it("removes the probe even when reading the style throws", () => {
    const { root, probe } = stubRoot({
      color: () => {
        throw new Error("boom");
      },
    });
    expect(() => readCanvasTheme(root)).toThrow("boom");
    expect(probe.removed).toBe(true);
  });

  it("resolves an arbitrary CSS colour inside the root and cleans up the probe", () => {
    const { root, probe } = stubRoot();
    expect(resolveCssColor(root, "var(--accent)")).toBe("rgb(200, 0, 100)");
    expect(probe.style.color).toBe("var(--accent)");
    expect(probe.removed).toBe(true);
  });
});

describe("renderLayoutToPng", () => {
  it("lays out, paints the ops on a fresh canvas sized to the layout and returns the PNG blob", async () => {
    const blob = new Blob(["png"], { type: "image/png" });
    const { ctx, calls } = recordingCtx();
    const measureText = vi.fn((s: string) => ({ width: s.length * 2 }));
    const ctxWithMeasure = new Proxy(ctx, {
      get: (t, p: string) => (p === "measureText" ? measureText : (Reflect.get(t, p) as unknown)),
    });
    const canvases: { width: number; height: number }[] = [];
    const doc = {
      // no `fonts` -> loadLayoutFonts is a no-op
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ctxWithMeasure,
          toBlob: (cb: (b: Blob | null) => void) => { cb(blob); },
        };
        canvases.push(canvas);
        return canvas;
      },
    } as unknown as Document;

    const layoutFor = vi.fn((measure: (s: string, f: string) => number) => ({
      width: 320,
      height: 480,
      ops: [
        { kind: "rect", x: 0, y: 0, w: measure("abcd", "400 10px X"), h: 10, r: 0, fill: "#000" },
      ] as CanvasOp[],
    }));

    await expect(renderLayoutToPng(doc, layoutFor, noImages)).resolves.toBe(blob);
    // Measured once for the font draft, once for the real canvas.
    expect(layoutFor).toHaveBeenCalledTimes(2);
    expect(calls("rect")[0]?.args).toEqual([0, 0, 8, 10]);
    // The painting canvas is released (1x1) once encoded.
    expect(canvases.at(-1)).toMatchObject({ width: 1, height: 1 });
  });

  it("rejects when the canvas cannot be encoded", async () => {
    const { ctx } = recordingCtx();
    const doc = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => new Proxy(ctx, { get: (t, p: string) => (p === "measureText" ? () => ({ width: 1 }) : (Reflect.get(t, p) as unknown)) }),
        toBlob: (cb: (b: Blob | null) => void) => { cb(null); },
      }),
    } as unknown as Document;
    await expect(renderLayoutToPng(doc, () => ({ width: 1, height: 1, ops: [] }), noImages)).rejects.toThrow(
      "Could not create the image",
    );
  });
});
