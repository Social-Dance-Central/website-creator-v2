/**
 * @file schedule-share-image.ts
 * @description The My schedule plugin's share image: a visitor's bookmarked
 * sessions drawn as a 1080-wide Instagram story (9:16, taller when the list
 * needs it) in the festival-app look the Bachata Czech Republic app used — the
 * page theme as a gradient with a glow (or a photo under a theme tint: the
 * visitor's team background, else the page's hero), the logo or app name, a big possessive title, frosted day headers,
 * session cards with a time column and a "Powered by Social Dance Central"
 * footer. With Teams & scores on the visitor can pick their team: its emblem and
 * name go under the title, its colour drives the glow and its background photo
 * becomes the backdrop. Short lists are centred vertically instead of leaving
 * the bottom empty; the top and bottom bands Instagram covers with its own UI
 * (profile row, reply bar) are kept clear, and a long list is scaled down to
 * stay 9:16 before the image is allowed to grow taller.
 *
 * Drawn with the Canvas 2D API rather than an HTML→image library: no extra
 * dependency in the editor or the exported site and no iOS canvas-size
 * surprises. Remote images (logo, hero) are loaded with CORS and simply left out
 * when the media host doesn't allow it, so the canvas is never tainted.
 *
 * Split in two so the layout is testable without a canvas: `layoutStory` turns
 * the content into absolute draw ops using an injected text measurer;
 * `renderStoryImage` loads the images and fonts, measures with a real canvas,
 * paints the ops and encodes a PNG. All DOM work goes through the themed root's
 * own document: in the editor the preview is portalled into an iframe, and its
 * web fonts are loaded there, not in the editor window. Export-safe: pure apart
 * from the DOM helpers below.
 */
import {
  sessionPlace,
  sessionsForDay,
  type PublicSchedule,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";

export const STORY_WIDTH = 1080;
export const STORY_MIN_HEIGHT = 1920;
/** Keeps the canvas well under the iOS Safari area limit (16.7M px). */
export const STORY_MAX_HEIGHT = 12000;
/**
 * Bands Instagram draws its own UI over on a 9:16 story (the profile row and
 * progress bar at the top, the reply bar at the bottom): nothing is placed there.
 */
export const STORY_SAFE_TOP = 250;
export const STORY_SAFE_BOTTOM = 250;
/** A long list is shrunk down to this scale to stay 9:16 before the image grows taller. */
export const STORY_FIT_MIN_SCALE = 0.6;
/** Web fonts that don't settle by then are drawn with the fallback face. */
export const FONT_LOAD_TIMEOUT_MS = 3000;
/** Same-origin on every site (public/branding), so it never taints the canvas. */
export const POWERED_BY_LOGO = "/branding/sdc-symbol.png";

export interface StoryDay {
  day: PublicScheduleDay;
  sessions: PublicScheduleSession[];
}

/** Bookmarked sessions per day, in schedule order; days with none are dropped. */
export function myScheduleDays(schedule: PublicSchedule, bookmarked: ReadonlySet<string>): StoryDay[] {
  return schedule.days.flatMap((day) => {
    const sessions = sessionsForDay(schedule.sessions, day.id).filter((s) => bookmarked.has(s.id));
    return sessions.length > 0 ? [{ day, sessions }] : [];
  });
}

/** "MY SCHEDULE" / "ANA'S SCHEDULE" / "JAMES' SCHEDULE". */
export function storyTitle(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ").toUpperCase();
  if (!clean) return "MY SCHEDULE";
  return clean.endsWith("S") ? `${clean}' SCHEDULE` : `${clean}'S SCHEDULE`;
}

export interface StoryTheme {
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
  headingFont: string;
  bodyFont: string;
}

/** Natural size of an image the painter will draw (layout only needs the aspect). */
export interface StorySize {
  width: number;
  height: number;
}

export type StoryImageKey = "logo" | "background" | "poweredBy" | "emblem";

/** The visitor's team (Teams & scores), colour already resolved. */
export interface StoryTeam {
  name: string;
  color: string;
}

export interface StoryInput {
  title: string;
  /** App / festival name: shown when there is no logo, and as the image's alt context. */
  eyebrow: string;
  /** Site address, bottom left. */
  footer: string;
  days: StoryDay[];
  schedule: PublicSchedule;
  /** A session's stripe colour (category / team colour, already resolved). */
  colorOf: (session: PublicScheduleSession) => string;
  theme: StoryTheme;
  team?: StoryTeam;
  /** Sizes of the images that loaded; missing ones are left out of the layout. */
  images?: Partial<Record<StoryImageKey, StorySize>>;
}

export type StoryOp =
  | { kind: "gradient"; x: number; y: number; w: number; h: number; from: string; to: string }
  /** Vertical tint over a photo: `color` at each [offset 0..1, alpha] stop. */
  | { kind: "scrim"; x: number; y: number; w: number; h: number; color: string; stops: [number, number][] }
  | { kind: "glow"; x: number; y: number; r: number; color: string; alpha: number }
  | { kind: "image"; key: StoryImageKey; x: number; y: number; w: number; h: number; alpha?: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number; r: number; fill: string; alpha?: number; stroke?: string }
  | { kind: "text"; x: number; y: number; text: string; font: string; fill: string; align?: "left" | "center" | "right" };

export interface StoryLayout {
  width: number;
  height: number;
  ops: StoryOp[];
}

/** Width in px of `text` drawn in the CSS `font`. */
export type MeasureText = (text: string, font: string) => number;

const PAD = 72;
const CONTENT_W = STORY_WIDTH - PAD * 2;
const CARD_PAD = 30;
const STRIPE = 12;
const TIME_COL = 150;
const FOOTER_H = 120;
/** Footer baseline, measured up from the bottom edge: just above Instagram's reply bar. */
const FOOTER_BASELINE = STORY_SAFE_BOTTOM + 16;

/**
 * CSS font shorthand. The heaviest weight is 700: the exported site only loads
 * the 400–700 faces (google-fonts.ts), so `fonts.load` finds an exact face and
 * the canvas never measures with one face and paints with another.
 */
const font = (weight: number, size: number, family: string) => `${String(weight)} ${String(size)}px ${family}`;
const BOLD = 700;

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

/** Fit `size` inside a `maxW`×`maxH` box, keeping the aspect ratio. */
function contain(size: StorySize, maxW: number, maxH: number): StorySize {
  const scale = Math.min(maxW / size.width, maxH / size.height);
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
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
export function scaleOps(ops: StoryOp[], scale: number, centerX: number): StoryOp[] {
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

/**
 * Every font the ops draw with, each with the text it draws: `fonts.load(font,
 * text)` then fetches the unicode-range subsets those characters need (WebKit
 * 27 only downloads subsets the page's DOM uses; the canvas doesn't count).
 */
export function fontSamples(ops: StoryOp[]): Map<string, string> {
  const samples = new Map<string, Set<string>>();
  for (const op of ops) {
    if (op.kind !== "text") continue;
    const chars = samples.get(op.font) ?? new Set<string>();
    for (const ch of op.text) chars.add(ch);
    samples.set(op.font, chars);
  }
  return new Map([...samples].map(([f, chars]) => [f, [...chars].join("")]));
}

export function layoutStory(input: StoryInput, measure: MeasureText): StoryLayout {
  const { theme, images = {} } = input;
  // Content ops are laid out from y = 0, then shifted to centre short lists.
  const ops: StoryOp[] = [];
  const text = (x: number, y: number, s: string, f: string, fill: string, align?: "left" | "center" | "right") => {
    ops.push({ kind: "text", x, y, text: s, font: f, fill, align });
  };
  /** Wrapped lines with their top at `y`; returns the y below them. */
  const lines = (
    x: number, y: number, s: string, f: string, size: number, fill: string, width: number,
    align?: "left" | "center",
  ) => {
    const lh = Math.round(size * 1.18);
    let cursor = y;
    for (const l of wrapText(s, width, f, measure)) {
      text(x, cursor + size, l, f, fill, align);
      cursor += lh;
    }
    return cursor;
  };
  const centerX = STORY_WIDTH / 2;

  // Header: logo (or the app name), title, the days covered.
  let y = 0;
  if (images.logo) {
    const box = contain(images.logo, 620, 220);
    ops.push({ kind: "image", key: "logo", x: centerX - box.width / 2, y, w: box.width, h: box.height });
    y += box.height + 44;
  } else if (input.eyebrow.trim()) {
    y = lines(centerX, y, input.eyebrow.toUpperCase(), font(700, 34, theme.headingFont), 34, theme.accent, CONTENT_W, "center") + 28;
  }
  y = lines(centerX, y, input.title, font(BOLD, 92, theme.headingFont), 92, theme.text, CONTENT_W, "center") + 18;
  if (input.team) {
    // Team row: [emblem] TEAM NAME, centred, in the team colour.
    const teamFont = font(BOLD, 36, theme.headingFont);
    const label = input.team.name.toUpperCase();
    const emblem = images.emblem ? contain(images.emblem, 84, 84) : undefined;
    const gap = emblem ? 16 : 0;
    const rowW = (emblem?.width ?? 0) + gap + measure(label, teamFont);
    const rowH = Math.max(emblem?.height ?? 0, 44);
    let x = centerX - rowW / 2;
    if (emblem) {
      ops.push({ kind: "image", key: "emblem", x, y: y + 8 + (rowH - emblem.height) / 2, w: emblem.width, h: emblem.height });
      x += emblem.width + gap;
    }
    text(x, y + 8 + rowH / 2 + 13, label, teamFont, input.team.color, "left");
    y += rowH + 30;
  }
  const dayList = input.days.map((d) => d.day.label.toUpperCase()).join(" · ");
  if (dayList) y = lines(centerX, y, dayList, font(600, 28, theme.bodyFont), 28, theme.muted, CONTENT_W, "center");
  y += 64;

  const timeFont = font(BOLD, 34, theme.bodyFont);
  const endFont = font(600, 26, theme.bodyFont);
  const titleFont = font(BOLD, 38, theme.headingFont);
  const artistsFont = font(700, 30, theme.bodyFont);
  const placeFont = font(500, 26, theme.bodyFont);
  const bodyX = PAD + STRIPE + CARD_PAD + TIME_COL;
  const bodyW = CONTENT_W - STRIPE - CARD_PAD * 2 - TIME_COL;

  for (const { day, sessions } of input.days) {
    // Frosted day header: mostly-opaque card colour so it reads over any photo.
    const dayH = 76;
    ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: dayH, r: dayH / 2, fill: theme.card, alpha: 0.72, stroke: theme.cardText });
    text(centerX, y + dayH / 2 + 14, day.label.toUpperCase(), font(BOLD, 38, theme.headingFont), theme.cardText, "center");
    y += dayH + 24;

    for (const session of sessions) {
      // Measure the card's content first (positions relative to its top), then
      // emit the card behind it.
      const start = ops.length;
      let ty = CARD_PAD;
      const timeX = PAD + STRIPE + CARD_PAD;
      if (session.timeLabel) {
        ty = lines(timeX, ty, session.timeLabel, endFont, 26, theme.cardText, TIME_COL - 16);
      } else if (session.start) {
        ty = lines(timeX, ty, session.start, timeFont, 34, theme.cardText, TIME_COL - 16);
        if (session.end) ty = lines(timeX, ty + 2, session.end, endFont, 26, theme.muted, TIME_COL - 16);
      }
      let by = CARD_PAD;
      by = lines(bodyX, by, session.title.toUpperCase(), titleFont, 38, theme.cardText, bodyW) + 6;
      if (session.artists.trim()) by = lines(bodyX, by, session.artists, artistsFont, 30, theme.accent, bodyW) + 6;
      by = lines(bodyX, by, sessionPlace(session, input.schedule), placeFont, 26, theme.muted, bodyW);
      const cardH = Math.max(ty, by) + CARD_PAD;
      const body = ops.splice(start).map((op) => ({ ...op, y: op.y + y }));

      ops.push({ kind: "rect", x: PAD, y, w: CONTENT_W, h: cardH, r: 28, fill: theme.card, alpha: 0.92 });
      ops.push({ kind: "rect", x: PAD, y, w: STRIPE, h: cardH, r: 6, fill: input.colorOf(session) });
      ops.push(...body);
      y += cardH + 18;
    }
    y += 34;
  }
  const contentH = y - 34;

  // Page: 9:16 when the content fits — scaled down (to a limit) when it doesn't —
  // else taller; content centred between the safe bands, above the footer.
  const available = STORY_MIN_HEIGHT - STORY_SAFE_TOP - STORY_SAFE_BOTTOM - FOOTER_H;
  const scale = contentH <= available ? 1 : Math.max(STORY_FIT_MIN_SCALE, available / contentH);
  const scaledH = Math.round(contentH * scale);
  const height = Math.min(STORY_MAX_HEIGHT, Math.max(STORY_MIN_HEIGHT, STORY_SAFE_TOP + scaledH + FOOTER_H + STORY_SAFE_BOTTOM));
  const free = height - STORY_SAFE_BOTTOM - FOOTER_H - STORY_SAFE_TOP - scaledH;
  const top = STORY_SAFE_TOP + Math.max(0, Math.round(free / 2));
  const content = scaleOps(ops, scale, centerX).map((op) => ({ ...op, y: op.y + top }));

  const backdrop: StoryOp[] = [];
  if (images.background) {
    backdrop.push({ kind: "image", key: "background", x: 0, y: 0, w: STORY_WIDTH, h: height });
    // Darker where the header and footer text sit, lighter mid-list so the photo shows.
    backdrop.push({ kind: "scrim", x: 0, y: 0, w: STORY_WIDTH, h: height, color: theme.background, stops: [[0, 0.85], [0.3, 0.6], [0.7, 0.35], [1, 0.8]] });
  } else {
    backdrop.push({ kind: "gradient", x: 0, y: 0, w: STORY_WIDTH, h: height, from: theme.background, to: theme.gradientEnd });
  }
  backdrop.push({ kind: "glow", x: centerX, y: top + 120, r: 620, color: input.team?.color ?? theme.glow, alpha: 0.35 });

  // Footer: site address left, "Powered by Social Dance Central" right.
  const footerY = height - FOOTER_BASELINE;
  const footerFont = font(600, 24, theme.bodyFont);
  const footer: StoryOp[] = [];
  if (input.footer.trim()) footer.push({ kind: "text", x: PAD, y: footerY, text: input.footer, font: footerFont, fill: theme.muted, align: "left" });
  const powered = "Powered by Social Dance Central";
  footer.push({ kind: "text", x: STORY_WIDTH - PAD, y: footerY, text: powered, font: footerFont, fill: theme.muted, align: "right" });
  if (images.poweredBy) {
    const icon = contain(images.poweredBy, 40, 40);
    const x = STORY_WIDTH - PAD - measure(powered, footerFont) - 12 - icon.width;
    footer.push({ kind: "image", key: "poweredBy", x, y: footerY - icon.height + 8, w: icon.width, h: icon.height, alpha: 0.8 });
  }

  return { width: STORY_WIDTH, height, ops: [...backdrop, ...content, ...footer] };
}

/**
 * Resolve the theme from the page's themed root: CSS variables are read through
 * a probe element so `var(...)` / `color-mix(...)` values arrive as concrete
 * colours the canvas understands.
 */
export function readStoryTheme(root: HTMLElement): StoryTheme {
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
 * Load an image the canvas may draw: CORS-enabled, `null` when the host doesn't
 * allow it (or it fails / takes too long) — never a tainting image.
 */
function loadImage(doc: Document, src: string | undefined, timeoutMs = 5000): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = doc.createElement("img");
    const timer = setTimeout(() => { resolve(null); }, timeoutMs);
    img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

/**
 * Load every font (with the text it will draw) or give up after
 * `FONT_LOAD_TIMEOUT_MS`: a face that never settles (WebKit has such cases)
 * must not leave the dialog on "Creating…" forever. Failures are fine — the
 * canvas falls back to the next family.
 */
async function loadFonts(doc: Document, samples: Map<string, string>, timeoutMs = FONT_LOAD_TIMEOUT_MS): Promise<void> {
  // jsdom has no FontFaceSet.
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (!fonts) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  const all = Promise.all([...samples].map(([f, text]) => fonts.load(f, text).catch(() => []))).then(() => undefined);
  try {
    await Promise.race([all, timeout]);
  } finally {
    clearTimeout(timer);
  }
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

function paint(ctx: CanvasRenderingContext2D, op: StoryOp, images: Partial<Record<StoryImageKey, HTMLImageElement>>) {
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

export interface StoryImageSources {
  /** The page logo. */
  logo?: string;
  /** A photo to put behind everything (team background or hero image), under a theme tint. */
  background?: string;
  /** The visitor's team emblem. */
  emblem?: string;
}

/**
 * Load the images, lay out, paint and encode the story as a PNG, in `doc` (the
 * themed root's document). The canvas only uses a web font face once it is
 * loaded, and a page typically loads just the weights and character subsets its
 * DOM uses — so every font the layout draws with is loaded first (with the
 * text it draws, under a timeout so a stalled font can't hang the dialog), and
 * the layout is redone with the real metrics on a canvas created after the
 * fonts settled: WebKit keeps a context's first resolution of a font string,
 * so measuring on the pre-load context could use one face and painting another.
 */
export async function renderStoryImage(
  input: StoryInput,
  doc: Document = document,
  sources: StoryImageSources = {},
): Promise<Blob> {
  const [logo, background, poweredBy, emblem] = await Promise.all([
    loadImage(doc, sources.logo),
    loadImage(doc, sources.background),
    loadImage(doc, POWERED_BY_LOGO),
    input.team ? loadImage(doc, sources.emblem) : Promise.resolve(null),
  ]);
  const loaded: Partial<Record<StoryImageKey, HTMLImageElement>> = {};
  if (logo) loaded.logo = logo;
  if (background) loaded.background = background;
  if (poweredBy) loaded.poweredBy = poweredBy;
  if (emblem) loaded.emblem = emblem;
  const sized: StoryInput = {
    ...input,
    images: Object.fromEntries(
      Object.entries(loaded).map(([k, img]) => [k, { width: img.naturalWidth, height: img.naturalHeight }]),
    ),
  };

  const context = () => {
    const canvas = doc.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    const measure: MeasureText = (s, f) => {
      ctx.font = f;
      return ctx.measureText(s).width;
    };
    return { canvas, ctx, measure };
  };
  const draft = context();
  await loadFonts(doc, fontSamples(layoutStory(sized, draft.measure).ops));
  draft.canvas.width = 1;
  draft.canvas.height = 1;

  const { canvas, ctx, measure } = context();
  const layout = layoutStory(sized, measure);
  canvas.width = layout.width;
  canvas.height = layout.height;
  ctx.textBaseline = "alphabetic";
  for (const op of layout.ops) paint(ctx, op, loaded);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, "image/png"); });
  // Release the backing store right away (iOS keeps canvas memory until GC).
  canvas.width = 1;
  canvas.height = 1;
  if (!blob) throw new Error("Could not create the image");
  return blob;
}
