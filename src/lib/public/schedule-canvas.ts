/**
 * @file schedule-canvas.ts
 * @description The Canvas 2D primitives shared by every schedule image: the
 * visitor's story (`schedule-share-image.ts`) and the admin's per-day Instagram
 * posters (`lib/editor/schedule-poster.ts`). A layout turns content into absolute
 * draw ops with an injected text measurer (testable without a canvas); this module
 * owns what is common after that — the op types, text wrapping, reading the page
 * theme from its themed root, loading CORS-safe images, loading the web fonts a
 * layout draws with, painting ops and encoding a PNG.
 *
 * Drawn with the Canvas 2D API rather than an HTML→image library: no extra
 * dependency and no iOS canvas-size surprises. Remote images are loaded with CORS
 * and simply left out when the media host doesn't allow it, so the canvas is never
 * tainted. All DOM work goes through the themed root's own document: in the editor
 * the preview is portalled into an iframe, and its web fonts are loaded there, not
 * in the editor window. Export-safe: pure apart from the DOM helpers.
 */

/** Same-origin on every site (public/branding), so it never taints the canvas. */
/** The Social Dance Central wordmark drawn bottom right of the images, as in the app's footer. */
export const POWERED_BY_LOGO = "/branding/sdc-logo.png";
/** Web fonts that don't settle by then are drawn with the fallback face. */
export const FONT_LOAD_TIMEOUT_MS = 3000;

export interface CanvasTheme {
  background: string;
  /** Second gradient stop (the theme's gradient end). */
  gradientEnd: string;
  glow: string;
  card: string;
  /** Text on the page background. */
  text: string;
  /** Text on cards. */
  cardText: string;
  muted: string;
  accent: string;
  /** The site's primary colour: what an uncoloured category is drawn in (as in the app). */
  primary: string;
  headingFont: string;
  bodyFont: string;
}

/** Natural size of an image the painter will draw (layout only needs the aspect). */
export interface ImageSize {
  width: number;
  height: number;
}

export type CanvasOp =
  | { kind: "gradient"; x: number; y: number; w: number; h: number; from: string; to: string }
  /** Vertical tint over a photo: `color` at each [offset 0..1, alpha] stop. */
  | { kind: "scrim"; x: number; y: number; w: number; h: number; color: string; stops: [number, number][] }
  | { kind: "glow"; x: number; y: number; r: number; color: string; alpha: number }
  /** `key: "background"` is drawn "cover" (cropped to the box); any other key is drawn whole. */
  | { kind: "image"; key: string; x: number; y: number; w: number; h: number; alpha?: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number; r: number; fill: string; alpha?: number; stroke?: string }
  | { kind: "text"; x: number; y: number; text: string; font: string; fill: string; align?: "left" | "center" | "right" };

export interface CanvasLayout {
  width: number;
  height: number;
  ops: CanvasOp[];
}

/** Width in px of `text` drawn in the CSS `font`. */
export type MeasureText = (text: string, font: string) => number;

/** The loaded images a painter draws, by op key. */
export type LoadedImages = Readonly<Record<string, HTMLImageElement | undefined>>;

/**
 * Heaviest font weight any schedule canvas draws with. The exported site only loads
 * the 400-700 faces (google-fonts.ts), so `fonts.load` finds an exact face and the
 * canvas never measures with one face and paints with another (a 800 request would
 * resolve a different, synthesized face than the one measured).
 */
export const MAX_CANVAS_FONT_WEIGHT = 700;

export const canvasFont = (weight: number, size: number, family: string) =>
  `${String(weight)} ${String(size)}px ${family}`;

/** Greedy word wrap; a single word wider than the line is kept whole. */
export function wrapText(text: string, maxWidth: number, f: string, measure: MeasureText): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, f) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** `font` with its px size multiplied by `scale`. */
function scaleFont(f: string, scale: number): string {
  return f.replace(/([\d.]+)px/, (_, n: string) => `${String(Math.round(Number(n) * scale))}px`);
}

/**
 * Shrink laid-out ops uniformly about `centerX` (x) and y = 0: positions, sizes,
 * radii and font sizes. Word wrapping was decided at the natural size, so lines
 * still fit. A scale of 1 returns the ops untouched.
 */
export function scaleOps(ops: CanvasOp[], scale: number, centerX: number): CanvasOp[] {
  if (scale === 1) return ops;
  const sx = (x: number) => centerX + (x - centerX) * scale;
  const sy = (y: number) => y * scale;
  return ops.map((op) => {
    switch (op.kind) {
      case "text":
        return { ...op, x: sx(op.x), y: sy(op.y), font: scaleFont(op.font, scale) };
      case "rect":
        return { ...op, x: sx(op.x), y: sy(op.y), w: op.w * scale, h: op.h * scale, r: op.r * scale };
      case "image":
        return { ...op, x: sx(op.x), y: sy(op.y), w: op.w * scale, h: op.h * scale };
      case "glow":
        return { ...op, x: sx(op.x), y: sy(op.y), r: op.r * scale };
      case "gradient":
      case "scrim":
        return { ...op, x: sx(op.x), y: sy(op.y), w: op.w * scale, h: op.h * scale };
    }
  });
}

/** Fit `size` inside a `maxW`×`maxH` box, keeping the aspect ratio. */
export function contain(size: ImageSize, maxW: number, maxH: number): ImageSize {
  const scale = Math.min(maxW / size.width, maxH / size.height);
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}

/**
 * Resolve the theme from the page's themed root: CSS variables are read through
 * a probe element so `var(...)` / `color-mix(...)` values arrive as concrete
 * colours the canvas understands.
 */
export function readCanvasTheme(root: HTMLElement): CanvasTheme {
  const doc = root.ownerDocument;
  const style = (el: Element) => (doc.defaultView ?? window).getComputedStyle(el);
  const probe = doc.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  root.appendChild(probe);
  const read = (cssColor: string, fallback: string) => {
    probe.style.color = "";
    probe.style.color = cssColor;
    return style(probe).color || fallback;
  };
  const family = (cssFont: string) => {
    probe.style.fontFamily = cssFont;
    return style(probe).fontFamily || "sans-serif";
  };
  try {
    const background = read("var(--background)", "#000");
    return {
      background,
      gradientEnd: read("var(--gradient-end, var(--background))", background),
      glow: read("var(--glow-color, var(--accent))", "#fff"),
      card: read("var(--card)", "#222"),
      text: read("var(--foreground)", "#fff"),
      cardText: read("var(--card-foreground, var(--foreground))", "#fff"),
      muted: read("var(--muted-foreground)", "#aaa"),
      accent: read("var(--accent)", "#fff"),
      primary: read("var(--primary)", "#fff"),
      headingFont: family("var(--font-heading), sans-serif"),
      bodyFont: family("var(--font-body), sans-serif"),
    };
  } finally {
    probe.remove();
  }
}

/** Resolve any CSS colour (including `var(...)`) inside `root` to a concrete one. */
export function resolveCssColor(root: HTMLElement, cssColor: string): string {
  const doc = root.ownerDocument;
  const probe = doc.createElement("span");
  probe.style.color = cssColor;
  root.appendChild(probe);
  try {
    return (doc.defaultView ?? window).getComputedStyle(probe).color;
  } finally {
    probe.remove();
  }
}

/**
 * The URL a canvas image is requested with. A remote image gets a `cors=1` query
 * param: a copy cached by the browser from an earlier no-CORS load (an <img>
 * without `crossOrigin`, before the media host sent `Access-Control-Allow-Origin`)
 * has no CORS headers, and reusing it would make the canvas fail or taint. A
 * distinct URL forces a fresh, CORS-checked fetch. Same-origin, `data:` and
 * `blob:` sources are left alone.
 */
export function corsImageUrl(src: string, doc: Document): string {
  if (!/^https?:\/\//i.test(src) && !src.startsWith("//")) return src;
  try {
    const base = doc.defaultView?.location.href ?? "http://localhost/";
    if (new URL(src, base).origin === new URL(base).origin) return src;
  } catch {
    return src;
  }
  return `${src}${src.includes("?") ? "&" : "?"}cors=1`;
}

/**
 * Load an image the canvas may draw: CORS-enabled, `null` when the host doesn't
 * allow it (or it fails / takes too long) — never a tainting image.
 */
export function loadImage(doc: Document, src: string | undefined, timeoutMs = 5000): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = doc.createElement("img");
    const timer = setTimeout(() => { resolve(null); }, timeoutMs);
    img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = corsImageUrl(src, doc);
  });
}

/** The sizes of the images that loaded (layout only needs aspect ratios). */
export function imageSizes(loaded: LoadedImages): Record<string, ImageSize> {
  return Object.fromEntries(
    Object.entries(loaded).flatMap(([k, img]) => (img ? [[k, { width: img.naturalWidth, height: img.naturalHeight }]] : [])),
  );
}

/** `color` (a computed `rgb()`/`rgba()`) at `alpha`; unparsable colours fall back to transparent. */
export function colorAt(color: string, alpha: number): string {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color);
  return m ? `rgba(${m[1] ?? "0"}, ${m[2] ?? "0"}, ${m[3] ?? "0"}, ${String(alpha)})` : "transparent";
}

/** The same colour fully transparent (a "transparent" stop would fade through grey). */
export function clearOf(color: string): string {
  return colorAt(color, 0);
}

function withAlpha(ctx: CanvasRenderingContext2D, alpha: number | undefined, draw: () => void) {
  ctx.globalAlpha = alpha ?? 1;
  draw();
  ctx.globalAlpha = 1;
}

export function paintOp(ctx: CanvasRenderingContext2D, op: CanvasOp, images: LoadedImages) {
  switch (op.kind) {
    case "gradient": {
      const g = ctx.createLinearGradient(0, op.y, 0, op.y + op.h);
      g.addColorStop(0, op.from);
      g.addColorStop(1, op.to);
      ctx.fillStyle = g;
      ctx.fillRect(op.x, op.y, op.w, op.h);
      return;
    }
    case "scrim": {
      const g = ctx.createLinearGradient(0, op.y, 0, op.y + op.h);
      for (const [offset, alpha] of op.stops) g.addColorStop(offset, colorAt(op.color, alpha));
      ctx.fillStyle = g;
      ctx.fillRect(op.x, op.y, op.w, op.h);
      return;
    }
    case "glow": {
      const g = ctx.createRadialGradient(op.x, op.y, 0, op.x, op.y, op.r);
      g.addColorStop(0, op.color);
      g.addColorStop(1, clearOf(op.color));
      withAlpha(ctx, op.alpha, () => {
        ctx.fillStyle = g;
        ctx.fillRect(op.x - op.r, op.y - op.r, op.r * 2, op.r * 2);
      });
      return;
    }
    case "image": {
      const img = images[op.key];
      if (!img) return;
      withAlpha(ctx, op.alpha, () => {
        if (op.key === "background") {
          // Cover: crop the photo to the canvas aspect, centred.
          const scale = Math.max(op.w / img.naturalWidth, op.h / img.naturalHeight);
          const sw = op.w / scale;
          const sh = op.h / scale;
          ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, op.x, op.y, op.w, op.h);
        } else {
          ctx.drawImage(img, op.x, op.y, op.w, op.h);
        }
      });
      return;
    }
    case "rect": {
      ctx.beginPath();
      if (op.r > 0 && typeof ctx.roundRect === "function") ctx.roundRect(op.x, op.y, op.w, op.h, op.r);
      else ctx.rect(op.x, op.y, op.w, op.h);
      withAlpha(ctx, op.alpha, () => {
        ctx.fillStyle = op.fill;
        ctx.fill();
      });
      if (op.stroke) {
        withAlpha(ctx, 0.25, () => {
          ctx.strokeStyle = op.stroke ?? "";
          ctx.lineWidth = 2;
          ctx.stroke();
        });
      }
      return;
    }
    case "text":
      ctx.font = op.font;
      ctx.fillStyle = op.fill;
      ctx.textAlign = op.align ?? "left";
      ctx.fillText(op.text, op.x, op.y);
  }
}

/**
 * A canvas step that failed for a reason the visitor can act on. `reason` picks the
 * translated line (ui-strings `shareErrorCanvas` / `shareErrorEncode`); `message` stays
 * the English text for logs and tests.
 */
export class CanvasError extends Error {
  constructor(readonly reason: "canvas" | "encode") {
    super(reason === "canvas" ? "Canvas is not available" : "Could not create the image");
    this.name = "CanvasError";
  }
}

/** A text measurer backed by a scratch canvas in `doc`. */
export function canvasMeasure(doc: Document): MeasureText {
  const ctx = doc.createElement("canvas").getContext("2d");
  if (!ctx) throw new CanvasError("canvas");
  return (s, f) => {
    ctx.font = f;
    return ctx.measureText(s).width;
  };
}

/**
 * Every font the ops draw with, each with the text it draws: `fonts.load(font,
 * text)` then fetches the unicode-range subsets those characters need (WebKit
 * 27 only downloads subsets the page's DOM uses; the canvas doesn't count).
 */
export function fontSamples(ops: readonly CanvasOp[]): Map<string, string> {
  const samples = new Map<string, Set<string>>();
  for (const op of ops) {
    if (op.kind !== "text") continue;
    const chars = samples.get(op.font) ?? new Set<string>();
    for (const ch of op.text) chars.add(ch);
    samples.set(op.font, chars);
  }
  return new Map([...samples].map(([f, chars]) => [f, [...chars].join("")]));
}

/**
 * Load every web font the ops draw with (and the text they draw, see
 * {@link fontSamples}). A canvas only uses a web font face once it is loaded,
 * and a page typically loads just the weights and character subsets its DOM
 * uses — so lay out once, load the fonts that layout names, then lay out again
 * with the real metrics. Gives up after `timeoutMs`: a face that never settles
 * (WebKit has such cases) must not hang the caller; failures are fine — the
 * canvas falls back to the next family.
 */
export async function loadLayoutFonts(doc: Document, ops: readonly CanvasOp[], timeoutMs = FONT_LOAD_TIMEOUT_MS): Promise<void> {
  // jsdom has no FontFaceSet.
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (!fonts) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  const all = Promise.all([...fontSamples(ops)].map(([f, text]) => fonts.load(f, text).catch(() => []))).then(() => undefined);
  try {
    await Promise.race([all, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Paint an already laid-out poster/story to a PNG on a fresh canvas in `doc`. The
 * fonts the layout names must be loaded BEFORE the layout was measured (see
 * {@link renderLayoutToPng}, {@link loadLayoutFonts}); this only paints.
 */
export async function paintLayoutToPng(doc: Document, layout: CanvasLayout, images: LoadedImages): Promise<Blob> {
  const canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new CanvasError("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  ctx.textBaseline = "alphabetic";
  for (const op of layout.ops) paintOp(ctx, op, images);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, "image/png"); });
  // Release the backing store right away (iOS keeps canvas memory until GC).
  canvas.width = 1;
  canvas.height = 1;
  if (!blob) throw new CanvasError("encode");
  return blob;
}

/**
 * Lay a layout out and paint it to a PNG in `doc`. The fonts are loaded first (see
 * {@link loadLayoutFonts}), then the layout is measured and painted on canvases
 * created AFTER they settled: WebKit keeps a context's first resolution of a
 * font string, so a context that measured before the load could keep the
 * fallback face's metrics while painting with the web font (misaligned text).
 */
export async function renderLayoutToPng(
  doc: Document,
  layoutFor: (measure: MeasureText) => CanvasLayout,
  images: LoadedImages,
): Promise<Blob> {
  const draft = doc.createElement("canvas");
  const draftCtx = draft.getContext("2d");
  if (!draftCtx) throw new CanvasError("canvas");
  await loadLayoutFonts(doc, layoutFor((s, f) => { draftCtx.font = f; return draftCtx.measureText(s).width; }).ops);
  draft.width = 1;
  draft.height = 1;
  return paintLayoutToPng(doc, layoutFor(canvasMeasure(doc)), images);
}
