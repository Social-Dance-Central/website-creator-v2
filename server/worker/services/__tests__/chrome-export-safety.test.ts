// @vitest-environment node
/**
 * Regression guard for the Editor Chrome Design System's export-safety invariant.
 *
 * The editor chrome uses a `--chrome-*` token layer scoped to `[data-editor]`.
 * Those tokens must NEVER reach an exported customer site, because a published
 * page has no `[data-editor]` element and never imports `src/chrome.css` — a
 * leaked `--chrome-*` value (or a chrome alias without a site-theme fallback)
 * would silently break customer buttons/forms/CTAs.
 *
 * These are cheap source-invariant checks (they read the real files rather than
 * running the whole export pipeline). If a future change moves chrome values
 * into `index.css`, drops a fallback, stops importing `chrome.css`, or teaches
 * the collector to ship `chrome.css`, one of these fails loudly.
 *
 * See: src/chrome.css, src/index.css (@theme chrome aliases),
 *      server/worker/services/webapp-generator.ts (collectIndexCss).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
// Paths are ROOT + a hardcoded repo-relative literal — safe.
 
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

const indexCss = read("src/index.css");
const chromeCss = read("src/chrome.css");
const mainTsx = read("src/main.tsx");
const generator = read("server/worker/services/webapp-generator.ts");
const scaffold = read("server/worker/templates/scaffold.ts");

describe("chrome export-safety invariants", () => {
  it("keeps every --chrome-* VALUE out of the exported index.css", () => {
    // index.css is shipped verbatim into every exported site (collectIndexCss),
    // so it may only *alias* chrome tokens (--color-chrome-*), never *define*
    // their values (--chrome-*: <value>). A line starting with `--chrome-…:` is
    // a value definition and belongs in chrome.css only.
    const offending = indexCss
      .split("\n")
      .filter((line) => /^\s*--chrome-[a-z0-9-]+\s*:/.test(line));
    expect(offending).toEqual([]);
  });

  it("defines the --chrome-* values in chrome.css, scoped to [data-editor]", () => {
    expect(chromeCss).toContain("[data-editor]");
    expect(chromeCss).toMatch(/^\s*--chrome-accent:\s*#/m);
    expect(chromeCss).toMatch(/^\s*--chrome-surface:\s*#/m);
  });

  it("gives every chrome @theme alias a site-theme fallback", () => {
    // Each alias must be `--color-chrome-X: var(--chrome-X, <site fallback>)` so
    // that outside [data-editor] (public pages + exports) it resolves to the
    // customer theme. An alias WITHOUT a fallback would be undefined in exports.
    const aliasWithoutFallback = indexCss.match(
      /--color-chrome-[a-z0-9-]+:\s*var\(--chrome-[a-z0-9-]+\)\s*;/g,
    );
    expect(aliasWithoutFallback).toBeNull();

    // Sanity: the aliases exist and do carry fallbacks.
    const aliasesWithFallback = indexCss.match(
      /--color-chrome-[a-z0-9-]+:\s*var\(--chrome-[a-z0-9-]+,\s*var\(/g,
    );
    expect(aliasesWithFallback?.length ?? 0).toBeGreaterThanOrEqual(15);
  });

  it("imports chrome.css from main.tsx (so chrome tokens exist in the editor)", () => {
    expect(mainTsx).toMatch(/import\s+["']\.\/chrome\.css["']/);
  });

  it("never collects chrome.css into an export (only index.css ships)", () => {
    // The collector copies src/index.css verbatim but must never reference
    // chrome.css, and the export scaffold must not import it.
    expect(generator).toContain("src/index.css");
    expect(generator).not.toContain("chrome.css");
    expect(scaffold).not.toContain("chrome.css");
  });

  it("has a chrome alias for every chrome value token (so utilities resolve everywhere)", () => {
    // Every `--chrome-<name>` defined in chrome.css should have a matching
    // `--color-chrome-<name>` alias in index.css, otherwise a `*-chrome-<name>`
    // utility would be undefined. (Radius/shadow tokens are aliased too.)
    const defined = new Set(
      [...chromeCss.matchAll(/^\s*--chrome-([a-z0-9-]+)\s*:/gm)].map(
        (m) => m[1]!,
      ),
    );
    // `--chrome-ring` is derived; ensure the color/radius/shadow families align.
    const aliased = new Set(
      [...indexCss.matchAll(/--color-chrome-([a-z0-9-]+):/g)].map((m) => m[1]!),
    );
    const missing = [...defined].filter(
      (name) =>
        // radius-* and shadow-* tokens are registered under different @theme
        // namespaces (--radius-chrome*, --shadow-chrome-*), so skip those here.
        !name.startsWith("radius") &&
        !name.startsWith("shadow") &&
        // `mark` / `mark-v` are brand GRADIENTS, not colours — they're applied via
        // the `.chrome-mark` / `.chrome-mark-v` utility classes in chrome.css, not
        // via `@theme` colour aliases, so they intentionally have no --color- alias.
        name !== "mark" &&
        name !== "mark-v" &&
        // Field-model (§9) sizing/spacing tokens are consumed directly via
        // `var(--chrome-*)` in chrome.css scoped rules + FieldRow arbitrary values,
        // not as `bg/text-chrome-*` utilities, so they need no --color- alias.
        !name.startsWith("control") &&
        name !== "label-size" &&
        name !== "help-size" &&
        name !== "field-gap" &&
        name !== "label-gap" &&
        name !== "icon-btn" &&
        // Role-ramp tokens (§1, turn 17a) are consumed directly via
        // `var(--chrome-role-*)` in RoleBadge's cva (bg/ink/dot triples), not as
        // `bg/text-chrome-*` utilities, so they need no --color- alias.
        !name.startsWith("role-") &&
        // Depth-ramp tokens (Pages-tree levels, #355) are consumed directly via
        // `var(--chrome-depth-*)` in ObjectRow's tile (bg/ink pairs), not as
        // `bg/text-chrome-*` utilities, so they need no --color- alias.
        !name.startsWith("depth-") &&
        // Section-category tiles (turn 32a) are consumed directly via
        // `var(--chrome-cat-*)` in sectionVisual.ts, not as `bg/text-chrome-*`
        // utilities, so they need no --color- alias.
        !name.startsWith("cat-") &&
        // Rich-text well tokens (turn 33, dark-chrome repair) are consumed directly
        // via `var(--chrome-rte-*)` in the `.ProseMirror` rules (chrome.css) and the
        // rte-neutral-color rule (index.css), never as `bg/text-chrome-*` utilities,
        // so they need no --color- alias.
        !name.startsWith("rte-") &&
        !aliased.has(name),
    );
    expect(missing).toEqual([]);
  });
});
