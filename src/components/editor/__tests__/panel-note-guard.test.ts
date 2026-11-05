/**
 * Guard: helper / note paragraphs in editor panels use `PanelNote` (or `panelNoteClass`), never a
 * hand-rolled `<p className="text-[11.5px] text-chrome-ink-3">`. The kit owns the size
 * (`--chrome-help-size`) and the ink tones; a literal copy drifts the moment the token changes.
 * Chips, pills and labels (`<span>`, `<button>`, `<div>` with their own weight/casing) are not helper
 * notes and are out of scope.
 *
 * Boxed warnings / alerts use `PanelCallout`, never a hand-rolled `border-chrome-warn bg-chrome-warn-bg`
 * (or the `danger` pair) cluster on a `<div>`, `<p>` or `<span>`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(process.cwd(), "src/components/editor");

/** The kit itself spells the literal out. */
const ALLOWED = new Set(["src/components/editor/shared/PanelNote.tsx"]);

/** Same for the boxed callout: `PanelCallout` spells out the tinted-box clusters. */
const CALLOUT_ALLOWED = new Set(["src/components/editor/shared/PanelCallout.tsx"]);

/** Panels already migrated to the kit's `text-xs` / `text-sm` equivalents (a wider rule than the pixel literals). */
const KIT_ONLY_SIZES = [
  "src/components/editor/panels/schedule/",
  "src/components/editor/panels/notifications/",
  "src/components/editor/section-editors/ScheduleEditor.tsx",
  "src/components/editor/section-editors/TeamsEditor.tsx",
  "src/components/editor/section-editors/SessionListEditor.tsx",
  "src/components/editor/panels/advanced/app-backend-group.tsx",
  "src/components/editor/panels/advanced/app-mode-group.tsx",
  "src/components/editor/panels/advanced/plugins-group.tsx",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__") continue;
      walk(full, out);
    } else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const OPENING_P = /<p\b[^<>]*\bclassName="([^"]*)"/g;
const PIXEL_SIZE = /(?:^|\s)text-\[(?:11|11\.5|12)px\](?=\s|$)/;
const TAILWIND_SIZE = /(?:^|\s)text-(?:xs|sm)(?=\s|$)/;
const NOTE_COLOUR = /(?:^|\s)text-(?:chrome-ink-[23]|chrome-danger|destructive)(?=\s|$)/;

function offenders(wideSizes: boolean): string[] {
  const found: string[] = [];
  for (const file of walk(ROOT)) {
    const rel = relative(process.cwd(), file).split("\\").join("/");
    if (ALLOWED.has(rel)) continue;
    const kitOnly = KIT_ONLY_SIZES.some((prefix) => rel.startsWith(prefix));
    if (wideSizes && !kitOnly) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(OPENING_P)) {
      const classes = match[1] ?? "";
      const sized = PIXEL_SIZE.test(classes) || (wideSizes && TAILWIND_SIZE.test(classes));
      if (sized && NOTE_COLOUR.test(classes)) {
        const line = source.slice(0, match.index).split("\n").length;
        found.push(`${rel}:${String(line)}  ${classes}`);
      }
    }
  }
  return found;
}

const CLASS_NAME = /\bclassName="([^"]*)"/g;
/** A tinted warn/danger box: the border and the background of the same tone in one class list. */
function isTintedBox(classes: string): boolean {
  return (["warn", "danger"] as const).some((tone) => {
    const tokens = classes.split(/\s+/);
    return tokens.includes(`border-chrome-${tone}`) && tokens.includes(`bg-chrome-${tone}-bg`);
  });
}

function calloutOffenders(): string[] {
  const found: string[] = [];
  for (const file of walk(ROOT)) {
    const rel = relative(process.cwd(), file).split("\\").join("/");
    if (CALLOUT_ALLOWED.has(rel)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(CLASS_NAME)) {
      const classes = match[1] ?? "";
      if (isTintedBox(classes)) {
        const line = source.slice(0, match.index).split("\n").length;
        found.push(`${rel}:${String(line)}  ${classes}`);
      }
    }
  }
  return found;
}

describe("editor helper notes use the PanelNote kit", () => {
  it("no <p> hand-rolls a pixel-size helper note (text-[11|11.5|12px] + a chrome ink/danger colour)", () => {
    expect(offenders(false)).toEqual([]);
  });

  it("the Schedule / Notifications / app-mode panels have no text-xs / text-sm helper paragraphs either", () => {
    expect(offenders(true)).toEqual([]);
  });

  it("boxed warnings and alerts use PanelCallout (no hand-rolled tinted warn/danger box)", () => {
    expect(calloutOffenders()).toEqual([]);
  });

  it("the callout check recognises the cluster the panels used to hand-roll", () => {
    expect(isTintedBox("rounded-chrome border border-chrome-warn bg-chrome-warn-bg p-3")).toBe(true);
    expect(isTintedBox("bg-chrome-danger-bg p-3 border border-chrome-danger")).toBe(true);
    // A different tone pair, or only one half, is not a callout.
    expect(isTintedBox("border border-chrome-line bg-chrome-warn-bg")).toBe(false);
    expect(isTintedBox("border-chrome-warn bg-chrome-danger-bg")).toBe(false);
  });

  it("the guard sees the kit's own literal (so a rename of the pattern would be noticed)", () => {
    const kit = readFileSync(join(process.cwd(), "src/components/editor/shared/PanelNote.tsx"), "utf8");
    expect(kit).toContain("--chrome-help-size");
    expect("<p className=\"text-[11.5px] text-chrome-ink-3\">".match(OPENING_P)).not.toBeNull();
  });
});
