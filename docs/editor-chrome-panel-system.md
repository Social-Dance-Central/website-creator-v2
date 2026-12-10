# Editor Panel System & Field Model — design spec

> **This is the governing design spec for the editor chrome** — the source the kit's docstrings,
> `src/chrome.css` comments, tests, and codebase-graph prompts cite as **§1–§11** (notably
> **§9 the field model** and **§10 the accessibility contract**). It was delivered as the
> implementation brief for the work that shipped in **PR #339** (EP1–EP3) and the surrounding
> chrome-token PRs (#298–#310); most of it is now **as-built**. Read it as the canonical reference
> for *why* the kit is shaped the way it is and *how* to extend it consistently.
>
> **How to use it:** when a docstring says "use `FieldRow` (§9.2)" or "control-set §3.5", the section
> lives here (§3.x controls are detailed further in [`editor-chrome-control-set.md`](./editor-chrome-control-set.md)).
> For the token-layer architecture (editor `--chrome-*` vs site tokens) see
> [`editor-chrome-design-system.md`](./editor-chrome-design-system.md); for the component catalog
> ("to build X, use Y") see the catalog table there.
>
> **Provenance:** distilled from the "Plum ink / Plum night" design boards (Panel Disclosure Options,
> turns 3/9/13/15a/16). The board HTML + brand kit are design-tool artifacts and are intentionally
> **not** committed (multi-MB); this markdown is the durable record. Where a value here disagrees with
> an older board turn, this file wins.

---

## 0. Before you write anything

1. Read `AGENTS.md` at the repo root.
2. Query `docs/codebase-graph/knowledge/INSIGHTS.md`, then each target file's
   `docs/codebase-graph/knowledge/file-prompts/<path>.prompt.md` **before**
   editing it. Do not read whole source files when the graph answers the question.
3. Every commit that touches source must also run `npm run graph:build` and
   re-stamp the touched prompts (`npm run graph:build -- --stamp <path…>`).
   `npm run graph:check` runs in CI and fails on stale artifacts.
4. Land this as **six PRs** in the order of §8. Each is independently shippable.
   Track the work in the PR descriptions (or GitHub issues); `docs/improvement-plan.md` is a
   frozen snapshot and takes no new rows.

Local run: `npm run setup:local` then `npm run dev:local` (Docker + Supabase CLI
required); health at `http://localhost:8080/api/v1/health`.

---

## 1. The problem, with evidence

The sidebar has **four disclosure mechanisms and three heading styles**:

| Where | Mechanism |
| --- | --- |
| `panels/AdvancedPanel.tsx`, `panels/SettingsPanel.tsx` | `Accordion` + `AccordionItem className="border rounded-lg px-3"` — boxed, all closed |
| `panels/DesignPanel.tsx`, `panels/ContentPanel.tsx`, `panels/CTAPanel.tsx` | `Accordion` borderless, inconsistent `defaultValue` (Design opens three: `brand-media`, `themes`, `colors`) |
| `panels/SEOPanel.tsx` | `Collapsible` + `Card` per group, all closed |
| `EditorSidebar.tsx` (Personalise tab) | `PanelDivisionHeading` + no collapse at all |
| `panels/PagesPanel.tsx` | a local `AccordionCard` (title + summary + chevron) — **the good one** |

`shared/PanelSection.tsx` alone exports three heading styles
(`panelHeadingClass`, `panelDivisionClass`, plus `CollapsibleDivision`'s own).
Inside `SectionsPanel`'s expansion, content sits in `Card` → `border rounded-lg
bg-muted/30` → `<h4>` — three nested frames for one field group.

## 2. Target architecture

One component, used at **both** levels:

```
Tab panel        = PanelList[ PanelGroup, PanelGroup, … ]
Object tab       = toolbar + ObjectRow[] → detail view
Detail view      = identity header + status strip + PanelList[ PanelGroup, … ]
```

`PagesPanel`'s local `AccordionCard` is promoted to
`shared/PanelGroup.tsx`; `Accordion`, `CollapsibleDivision`, and the
`PanelDivisionHeading` + `<Card size="sm">` pairing are removed from panels.

**Five rules (non-negotiable):**

1. `summary` is a required prop. No group ever renders without one — fall back to
   `"Default"` / `"Off"` / `"None"`, never `""`.
2. Exactly one group open per `PanelList` (tab / detail). State is `string | null`,
   persisted. **One sanctioned exception — `PanelDivision` (§2.1):** a flat,
   multi-open group for stacking collapsible field groups *inside* a single
   `PanelGroup` body, where users routinely keep several open at once.
3. A `PanelGroup` may never contain a `PanelGroup`.
4. No bordered box and no heading inside a group body. Sub-structure uses an
   eyebrow (`text-[10.5px] font-bold uppercase tracking-[0.08em]`) or, when the
   sub-groups must collapse, `PanelDivision` (§2.1) — never a nested card.
5. Editor chrome never reads site-theme tokens (`primary`, `secondary`, `accent`,
   `shadow-card`). It reads `chrome-*` only. Lint enforces this (§3.3).

### 2.1 `PanelDivision` — the multi-open, in-body grouping primitive

Some type-specific editors render inside the detail's single **"Content"**
`PanelGroup` and still need to split their own fields into a few collapsible
groups (Hero: Layout & Height / Display / Text Content / Buttons; Enhanced
Gallery: Gallery settings / Images). Two things rule out `PanelGroup` here:

- a `PanelGroup` inside the "Content" `PanelGroup` would be a card-in-a-card,
  violating rule 3; and
- these groups are edited together, so single-open (rule 2) would be a downgrade —
  opening "Images" would slam "Gallery settings" shut on every switch.

`shared/PanelDivision.tsx` is the answer: a **flat, hairline-divided, multi-open**
group. No card border, no icon tile, no summary, no shared open-state context —
each division owns its own state (uncontrolled `defaultOpen`, or controlled
`open`/`onToggle`). It keeps the accordion's exact affordances that the section
editors relied on — a real `<button aria-expanded aria-controls>` named by its
title, chevron **glyph-swap** (ChevronRight→ChevronDown, no rotate), body
**unmounted** when closed — but on `--chrome-*` tokens (12.5px/700 title, matching
`PanelGroup`). It replaced the last `ui/accordion` usages in the editor (C-D2), so
the accordion-import ban (§3.3 / the `no-restricted-imports` block) is now at
`error`.

Use `PanelDivision` **only** for in-body sub-grouping. Top-level tab/detail
disclosure stays `PanelList` + `PanelGroup` (single-open). §11's "no second
disclosure model" is about not re-inventing ad-hoc accordions/collapsibles per
panel — `PanelDivision` is the *one* shared, documented exception, not a licence
for more.

---

## 3. PR 1 — token layer + lint rule

### 3.1 `src/chrome.css` (new)

**Palette: "Plum ink / Plum night"** — the chosen direction (design board turn 9,
ids `9a`/`9b`/`9c`). Light is the default theme; dark is an explicit toggle.
Surfaces carry a plum cast so the chrome reads as SDC; the brand gradient is the
*position marker*; blue is action. There is no `select` colour — see §3.4.

Some of this already exists on `main` (`EditorSidebar.tsx` already uses
`chrome-accent`, `chrome-line`, `chrome-surface-3`, `chrome-ink-3`) — those names
stay, only the values change. Scope to `[data-editor]`, which is already on the
shell root in `EditorLayout.tsx`.

```css
@layer base {
  /* LIGHT — default. Never gated on prefers-color-scheme (see §3.4). */
  [data-editor] {
    --chrome-bg:#F3F0FA;        --chrome-surface:#FFFFFF;
    --chrome-surface-2:#FBF9FE; --chrome-surface-3:#F3F0FA;
    --chrome-line:#E6E1F2;      --chrome-line-strong:#C9C1DE;
    --chrome-line-soft:#EFECF7;
    --chrome-ink:#16121F;       /* 18.1:1 on surface */
    --chrome-ink-2:#4A4360;     /*  9.3:1 — labels, summaries, meta */
    --chrome-ink-3:#6B6280;     /*  5.1:1 — eyebrows, placeholders only */
    --chrome-accent:#1B5CF3;    --chrome-accent-hover:#1748CB;
    --chrome-accent-bg:#E7EDFE; --chrome-accent-ink:#1748CB;
    --chrome-secondary:#F3F0FA; --chrome-secondary-ink:#16121F;
    --chrome-secondary-hover:#EAE5F5;
    --chrome-confirm:#0B6F6A;   --chrome-confirm-bg:#DFF5F4;
    --chrome-warn:#B87503;      --chrome-warn-bg:#FFFCF5;
    --chrome-danger:#C4162E;    --chrome-danger-bg:#FDECEE;
    --chrome-danger-ink:#A3121F;
    --chrome-mark:linear-gradient(90deg,#EA92F2,#3CDDD5,#1B5CF3);
    --chrome-mark-v:linear-gradient(180deg,#EA92F2,#3CDDD5,#1B5CF3);
    --chrome-ring:color-mix(in srgb, var(--chrome-accent) 28%, transparent);
    --chrome-radius-sm:6px;     --chrome-radius:8px;
    --chrome-radius-lg:10px;    --chrome-radius-xl:12px;
    --chrome-shadow-1:0 1px 2px rgb(22 18 31 / .08);
    --chrome-shadow-2:0 8px 24px -8px rgb(22 18 31 / .22);
    --chrome-raise-highlight:transparent; /* light mode uses no top highlight */
  }

  /* DARK — explicit opt-in only. */
  [data-editor].dark, .dark [data-editor] {
    --chrome-bg:#120E1C;        --chrome-surface:#1A1526;
    --chrome-surface-2:#221C31; --chrome-surface-3:#221C31;
    --chrome-line:#332A46;      --chrome-line-strong:#453A5E;
    --chrome-line-soft:#231C33;
    --chrome-ink:#F1EDF8;       /* 15.6:1 on surface */
    --chrome-ink-2:#B7AECB;     /*  8.5:1 */
    --chrome-ink-3:#948BAB;     /*  5.6:1 */
    --chrome-accent:#6E93FF;    --chrome-accent-hover:#8CA9FF;
    --chrome-accent-bg:color-mix(in srgb,#6E93FF 20%, transparent);
    --chrome-accent-ink:#9DB6FF;
    --chrome-secondary:#221C31; --chrome-secondary-ink:#F1EDF8;
    --chrome-secondary-hover:#2A2340;
    --chrome-confirm:#3CDDD5;   --chrome-confirm-bg:color-mix(in srgb,#3CDDD5 18%, transparent);
    --chrome-warn:#E3A008;      --chrome-warn-bg:color-mix(in srgb,#E3A008 16%, transparent);
    --chrome-danger:#FF8A96;    --chrome-danger-bg:color-mix(in srgb,#FF8A96 16%, transparent);
    --chrome-danger-ink:#FF8A96;
    /* mark + radii inherit from the light block — the gradient is theme-agnostic */
    --chrome-shadow-1:none;               /* see §3.4: no shadows in dark chrome */
    --chrome-shadow-2:0 10px 26px -8px rgb(0 0 0 / .75);
    --chrome-raise-highlight:rgb(255 255 255 / .09);
  }
}
```

Then one `@theme inline` entry per token so the utilities exist
(`bg-chrome-surface`, `text-chrome-ink-2`, `border-chrome-line`, …). Import
`chrome.css` from `src/index.css` **after** the Tailwind import but keep the
`--chrome-*` block out of anything the export pipeline copies: the publish/export
worker ships `index.css` verbatim (see `docs/publish-export-pipeline.md`), so
verify an exported site's CSS contains **zero** `--chrome-` occurrences.

**Measured contrast** (each value against the surface it sits on, WCAG 2.x):
light ink 18.1 · ink-2 9.3 · ink-3 5.1 · accent 5.4 · confirm 6.0 · warn 6.0 ·
danger 6.1. Dark ink 15.6 · ink-2 8.5 · ink-3 5.6 · accent 5.9 · confirm 10.4 ·
warn 8.9 · danger 7.9. **No text tier is below 4.5:1 in either theme** — that is
a hard constraint, not a target. `line-strong` clears 3:1 as non-text.

### 3.2 Retire from chrome

Delete usages in `src/components/editor/**` and `src/components/ui/**` of:
`bg-primary`, `text-primary`, `bg-secondary`, `bg-accent`, `focus:bg-accent`,
`shadow-card`, `shadow-elegant`, `card-glow-*`, `glass-surface`,
`hover-lift-effect`, `animate-fade-in*`, `animate-pulse-glow`,
`hover:scale-[1.02]` (in `ThemesEditor`), and the hardcoded `bg-green-500` /
`bg-amber-500` in `EditorStatusBar.tsx` (→ `chrome-confirm` / `chrome-warn`).
Also rename the old semantic names as you go: `--chrome-success` → 
`--chrome-confirm`, `--chrome-warning` → `--chrome-warn`. The site-theme tokens
stay untouched in `src/index.css` for `components/public/**`.

### 3.3 Lint rule

Add to `eslint.config.js` a `no-restricted-syntax` block (or a small custom rule)
asserting: string literals in `src/components/editor/**` and
`src/components/ui/**` must not match
`/\b(bg|text|border|ring|from|to)-(primary|secondary|accent|destructive)\b|shadow-card|shadow-elegant|card-glow-/`,
and literals in `src/components/public/**` must not match `/-chrome-/`.

### 3.4 The marker, selection, theme and elevation rules

These four rules are the palette. Implement them exactly; they are what keeps a
brand-coloured chrome from colliding with customer content.

**A. Colour does one job each.**

| Role | Token | Where it may appear |
| --- | --- | --- |
| act | `--chrome-accent` | Primary buttons, links, the focus ring. Nothing else. |
| mark | `--chrome-mark` / `-mark-v` | Position only — the four placements in B. Never a fill. |
| confirm | `--chrome-confirm` | Synced, repo found, publish success — **always with a ✓ or a dot** |
| warn | `--chrome-warn` | A sync problem ("Offline — reconnecting", "Not saved — retrying"), missing logo, SEO gaps, drafts |
| danger | `--chrome-danger` | Destructive actions — **always with the alert triangle** |

There is deliberately **no `select` colour**. Selection is the marker (B + C).
Danger is a true crimson (hue 350°) and carries no pink, so it can never be
confused with the gradient's orchid end.

**B. The gradient appears in exactly four places.** Adding a fifth needs a
design decision, not a PR.

1. Toolbar top hairline — 2px, full width, `--chrome-mark` (90°).
2. Active tab underline — 2px, `--chrome-mark` (90°).
3. Selected card / row left edge — 3px, `--chrome-mark-v` (180°).
4. Publish-success toast left edge — 3px, `--chrome-mark-v`.

Horizontal runs are 90°, vertical are 180°, so orchid always leads the reading
direction. Never on a button, card fill, chip, icon tile, or anything thicker
than 3px in its short dimension.

**C. Selection is never colour alone.** A gradient has no name, so a selected
`PanelGroup` / `ObjectRow` always carries three cues plus semantics:

- the 3px `--chrome-mark-v` left edge (and `pl` bumped by 3px so content doesn't shift),
- `--chrome-surface-2` on the header,
- `--chrome-line-strong` instead of `--chrome-line` on the border,
- `aria-current="true"` on the row/header.

**Focus stays `--chrome-accent`** (border + 3px ring). Focus and selection must
be legible when stacked: orchid-to-blue edge says *this one*, blue ring says
*your keyboard is here*.

**D. Theme.**

- **Light is the default on first load — do not read `prefers-color-scheme`.** A
  new editor should match the product's screenshots and docs.
- The toggle is a 28px icon button in the toolbar's utility cluster (beside AI /
  logout). Once tapped, the choice is stored per user and applied **before first
  paint** (inline script or a store hydration guard) so there is no flash.
- The preview canvas never inverts: `PreviewIframe` and every exported page
  render in the customer's own theme regardless of chrome theme. Matting around
  the page is `--chrome-bg`; the page itself is untinted.
- Print, PDF export and screenshots are unaffected by the toggle.

**E. Dark elevation uses no shadow.** On a plum ground shadows read as dirt.
Three steps only: `surface` (flat) → `surface-2` + a 1px top border at
`--chrome-raise-highlight` → overlays add `--chrome-shadow-2`. `--chrome-shadow-1`
is `none` in dark on purpose; don't reintroduce it.

---

## 4. PR 2 — `PanelGroup` + `PanelList`

### 4.1 `src/components/editor/shared/PanelGroup.tsx` (new)

Follow the repo's component conventions: `data-slot` attributes, `cn()`, `cva`
for tone variants, `base-ui` primitives where one exists. This replaces
`PagesPanel`'s local `AccordionCard` verbatim in behaviour.

```tsx
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type PanelGroupTone = "default" | "danger";
export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";

export interface PanelGroupProps {
  /** Group title. Sentence case, matching the panel's own label. 12.5px/700. */
  title: string;
  /** REQUIRED. Current value, right-aligned + truncated. Never empty. */
  summary: string;
  /** Optional 14px lucide icon in a 26px tinted tile. */
  icon?: LucideIcon;
  /** Optional trailing state chip. */
  badge?: { label: string; tone?: BadgeTone };
  /**
   * Optional header switch for groups that are wholly switchable
   * (Language Switcher, Cookie Consent, PostHog…). Clicking it must NOT
   * toggle the group open; when off, the body renders disabled, not hidden.
   */
  toggle?: { checked: boolean; onChange: (v: boolean) => void; label: string };
  tone?: PanelGroupTone;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

const badgeTone: Record<BadgeTone, string> = {
  neutral: "bg-chrome-surface-3 text-chrome-ink-2",
  success: "bg-chrome-success-bg text-chrome-success",
  warning: "bg-chrome-warning-bg text-chrome-warning",
  danger: "bg-chrome-danger-bg text-chrome-danger",
  accent: "bg-chrome-accent-bg text-chrome-accent-ink",
};

export function PanelGroup({
  title, summary, icon: Icon, badge, toggle,
  tone = "default", open, onToggle, children,
}: PanelGroupProps) {
  // Selected variant (see §3.4C): the 3px gradient edge is painted as a
  // background-image so it needs no extra element and can stack with the border.
  //   selected && "border-chrome-line-strong pl-[3px] bg-[image:var(--chrome-mark-v)]
  //                bg-left bg-no-repeat bg-[length:3px_100%]"
  // plus bg-chrome-surface-2 on the header and aria-current on the button.
  const panelId = `pg-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div
      data-slot="panel-group"
      data-open={open}
      className={cn(
        "overflow-hidden rounded-[10px] border bg-chrome-surface",
        tone === "danger"
          ? "border-chrome-danger-bg border-l-[3px] border-l-chrome-danger"
          : "border-chrome-line",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 px-2.5 py-2 transition-colors",
          open && "border-b border-chrome-line bg-chrome-surface-3",
        )}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-[6px] text-left outline-none",
            "hover:text-chrome-ink focus-visible:ring-3 focus-visible:ring-chrome-ring",
          )}
        >
          {Icon && (
            <span className="flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg">
              <Icon className="size-3.5 text-chrome-accent" />
            </span>
          )}
          <span
            className={cn(
              "flex-1 truncate text-[12.5px] font-bold",
              tone === "danger" ? "text-chrome-danger" : "text-chrome-ink",
            )}
          >
            {title}
          </span>
          <span className="max-w-[45%] truncate text-[11px] text-chrome-ink-2">
            {summary}
          </span>
        </button>
        {badge && (
          <span className={cn(
            "inline-flex h-[17px] shrink-0 items-center rounded-[5px] px-1.5 text-[9.5px] font-bold",
            badgeTone[badge.tone ?? "neutral"],
          )}>
            {badge.label}
          </span>
        )}
        {toggle && (
          <Switch
            checked={toggle.checked}
            onCheckedChange={toggle.onChange}
            aria-label={toggle.label}
            className="shrink-0"
          />
        )}
        <button
          type="button"
          onClick={onToggle}
          tabIndex={-1}
          aria-hidden
          className="shrink-0 text-chrome-ink-3"
        >
          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
      </div>
      {open && (
        <div id={panelId} className="flex flex-col gap-2.5 px-2.5 pt-2.5 pb-3">
          {children}
        </div>
      )}
    </div>
  );
}

/** Uppercase eyebrow — the ONLY way to sub-divide a group body. */
export function PanelEyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="pt-1.5 text-[10.5px] font-bold tracking-[0.08em] uppercase text-chrome-ink-3">
      {children}
    </div>
  );
}
```

Notes:
- **Contrast:** measured on `--chrome-surface`, ink-2 = 6.62:1 and ink-3 =
  3.38:1. Ink-3 is below the 4.5:1 body floor, so it is only for uppercase
  eyebrows and input placeholders. **Summaries and row meta render in ink-2**
  (that is why `summary` above is `text-chrome-ink-2`). Never put a summary in
  ink-3, on any surface.
- Hover on the whole header: add `hover:border-chrome-line-strong` on the root
  via `group`/`has-[button:hover]` — do not put a hover fill on a closed card's
  header text alone.
- Height transition 180ms `ease-out`; the chevron **swaps glyph**, it does not
  rotate. Under `prefers-reduced-motion: reduce`, 0ms.
- `Switch` import is the existing `@/components/ui/switch`.

### 4.2 `src/components/editor/shared/PanelList.tsx` (new)

```tsx
export interface PanelListProps {
  /** Tab key — used for the localStorage keys. */
  scope: string;
  /** Show the filter + collapse-all toolbar. Default: true when 5+ groups. */
  toolbar?: boolean;
  /** Optional primary action rendered at the end of the toolbar row. */
  action?: ReactNode;
  children: ReactNode; // PanelGroup elements
}
```

Responsibilities:
- Owns `open: string | null`, persisted at `editor:panel:<scope>:open`, and
  `filter: string` at `editor:panel:<scope>:filter`. Wrap reads/writes in
  `try/catch` (the codebase already does this for `editorSidebarWidth`), and
  never remove keys you did not write.
- Provides open state to children through a small context, so panels render
  `<PanelGroup title=… summary=… >` without wiring `open`/`onToggle` themselves.
- Layout: `flex flex-col gap-1.5`.
- Toolbar: 28px row — filter `Input` (search icon, placeholder `Filter settings`)
  + a 28px icon button toggling `ChevronsDownUp` / `ChevronsUpDown` (collapse
  all / expand the first) + `action`.
- Filtering: case-insensitive match on `title + summary`; non-matching groups are
  removed; if exactly one matches, auto-open it.
- Keyboard: `↑`/`↓` move focus between group headers (roving tabindex).

### 4.3 `src/components/editor/shared/ObjectRow.tsx` (new)

Extract from `PagesPanel`'s `PageRow` so Pages / Sections / Blog share one row.
Props: `{ icon, title, meta, depth?, selected?, disabled?, badge?, onSelect,
onPreview?, menu, dragHandleProps }`.

- 48px row (44 under a 240px sidebar), `rounded-lg`, `px-1.5 py-1.5`.
- `GripVertical` at `text-chrome-ink-3/60`, ink only on row hover.
- 26px type tile (`chrome-accent-bg`), title `13px/600`, meta `10.5px ink-2`.
- `CornerDownRight` + `ml-[18px]` per depth level for nested rows.
- Trailing: optional `ExternalLink` preview button, then `MoreHorizontal` kebab
  in a `Popover` (Move to top / Move to bottom / separator / Delete, destructive).
- Selected: `border-chrome-accent` + `ring-3 ring-chrome-accent/14`. **Never a
  fill.** Disabled/hidden objects keep full contrast + an `OFF` badge — remove
  the `opacity-60` used today in `SectionsPanel`.
- Relationship state via a 3px left border, from tokens:
  submenu child / hidden-on-parent → `chrome-accent/50`;
  hidden-on-own-URL → `chrome-warning`. Replaces `border-l-blue-500`,
  `border-l-purple-500`, `bg-amber-100`, `text-amber-800`.

### 4.4 `src/lib/editor/panel-summaries.ts` (new)

Summaries are **derived on render, never stored**. One place, unit-tested.

```ts
/** 21 ColorField entries: brand 3, background 3, text 4, nav/footer 5, effects 6. */
export const COLOUR_FIELD_COUNT = 21;

export function colourSummary(page: Page): string {
  const overridden = COLOUR_FIELDS.filter((f) => page[f] != null && page[f] !== "").length;
  return overridden === 0
    ? `${COLOUR_FIELD_COUNT} fields`
    : `${COLOUR_FIELD_COUNT} fields · ${overridden} overridden`;
}

export function typographySummary(page: Page): string {
  return `${page.font_heading ?? "Outfit"} + ${page.font_body ?? "Inter"}`;
}

export function presetSummary(page: Page): string {
  const active = THEME_PRESETS.find(
    (t) => page.color_primary === t.colors.color_primary
        && page.color_background === t.colors.color_background,
  );
  return `${active?.name ?? "Custom"} · ${THEME_PRESETS.length} presets`;
}

export function githubSummary(page: Page, repoExists: boolean | null): string {
  if (!page.github_repo_name) return "Not set";
  return page.github_repo_name;           // the ✓ / ✗ goes in `badge`
}

export function consentDependentSummary(page: Page, enabled: boolean): string {
  if (page.cookie_consent_enabled === false) return "Needs cookie banner";
  return enabled ? "On" : "Off";
}
```

Also: `heroSummary`, `ctaSummary` ("3 buttons"), `socialSummary` (count),
`languageSummary` ("2 · English default"), `seoScoreSummary` ("72 / 100"),
`crawlingSummary` ("Index · follow"), `cardEffectsSummary` ("Large · shadow"),
`sectionTypeSummary(section)` ("Gallery · 3 cards"),
`pageSettingsSummary(node)` ("/workshops"), `advancedSeoSummary(content)`
("On"/"Off"), `assignedSectionsSummary(n)` ("4 assigned").

Reuse the real constants: `SECTION_TYPES` / `getSectionTypeLabel`
(`constants/section-types.ts`, `panels/sectionTypeIcon.ts`), `LAYOUT_LABELS`
(`SectionsPanel`), `THEME_PRESETS` (`ThemesEditor` — export it), `KIND_META`
(`PagesPanel`), and `isAdvancedSeoEnabled` (`lib/public/subpage-head`).

---

## 5. PR 3 — Pages (reference implementation) — shipped in #412

`panels/PagesPanel.tsx` was split into `panels/pages/`: the local `AccordionCard`,
`FieldLabel`, `GroupHeader`, `MenuItem`, `PageTile`, `PageRow` were deleted in favor of
`PanelGroup`, `PanelEyebrow`, `PanelList`, `ObjectRow`, `PanelFieldLabel` from `shared/`.
As built:

1. The dnd-kit tree logic (`orderTree`, `getProjection`, `INDENT_WIDTH`, `MAX_DEPTH`) moved
   into `panels/pages/use-page-tree.ts` / `use-page-dnd.ts`, unchanged in behavior.
2. Detail view (`panels/pages/PageDetail.tsx`): back link `← All pages`, identity header
   (34px tile + name `Input`, `h-8 text-[14px] font-bold`), status strip (`rounded-[10px]
   border border-chrome-line bg-chrome-surface-2 px-2.5 py-2`: kind badge, spacer, `Preview`,
   `Delete`), then `PanelList scope="pages-detail"` with three groups:
   - `Page settings` (`panels/pages/page-settings-group.tsx`) — summary
     `pageSettingsSummary(node)`; body: Page URL (`NodeSlugInput` unchanged), "Nest under
     (optional)" select, hairline, the two switches (Hide navigation header, Hide footer).
   - `Advanced SEO` (`panels/pages/advanced-seo-group.tsx`) — summary `"On"`/`"Off"`, header
     `toggle` bound to `advanced_seo`; body: Page Title (60) + Meta Description (160) with the
     `n/60 chars • Recommended: 50–60` counters, and "Hide from search engines".
     Disabled-not-hidden when off.
   - `Sections on this page` (`panels/pages/sections-on-page-group.tsx`) — summary
     `assignedSectionsSummary`; body: the assigned list + "Go to the Sections tab →".
   Default open: `Page settings`.
3. List view (`panels/pages/PageTreeList.tsx`) is behavior-unchanged: header ("Pages" + count
   pill + `＋ Add page`), sub-line, Main-page row, `Pages & submenus` / `Hidden pages` group
   headers, the drag hint.

---

## 6. PR 4 — Sections — shipped in #412

`panels/SectionsPanel.tsx` (the biggest file, 53 KB) was split into `panels/sections/`:

1. List (`panels/sections/SectionGroupList.tsx`, `SortableSectionRow.tsx`): `ObjectRow` per
   section; toolbar = filter select (the existing `pageFilter` sentinels +
   `PAGE_FILTER_PREFIX`), collapse-all, `＋ Add`; import/export live in the toolbar kebab.
2. Detail (`panels/sections/DetailView.tsx`, the "section view"): identity header (34px type
   tile + label `Input`), status strip (type badge, visibility `Switch`, `Duplicate`,
   `Delete` — the `AlertDialog` copy is unchanged), then `PanelList scope="sections-detail"`:

| Group | Summary | Body |
| --- | --- | --- |
| `Content` (default open) | e.g. `6 images` | `SectionEditorRegistry` **flat** — no bordered wrapper or `<h4>Content</h4>` (`content-group.tsx`) |
| `Type & layout` | `sectionTypeSummary` | the grouped type `Select` (category `SelectLabel` + per-type icon) and the layout `Select` gated by `getAllowedLayouts`; `Borderless` switch for card layouts; the type-change `AlertDialog` (`type-layout-group.tsx`) |
| `Title & subtitle` | `H2 · left` | title `Input`; colour + heading level + alignment + show/hide collapsed into one "Title style" `Popover`; the "supports **bold**, *italic*, [link](url)" hint is the input's placeholder + a `Tooltip`; then the subtitle `RichTextEditor` (`title-subtitle-group.tsx`) |
| `Navigation` | `In menu` / `Submenu` / `Hidden` | `NavigationAssign` (`panels/sections/NavigationAssign.tsx`): which page the section renders on and whether it appears in the menu (`navigation-group.tsx`) |
| `Card background` | `Default` / `Gradient` / `Image` | `SectionBackgroundEditor` flat, no bordered wrapper or `<h4>Background</h4>` (`background-group.tsx`, `card-background-group.tsx`) |

3. The language chip inside the content group is real state, restyled with `chrome-accent-bg`
   for non-default languages.
4. `visibleSectionIds` move logic, dnd-kit reorder, and the card-span / preview-gap
   integrations are unchanged (`section-order.ts`, `use-sections-dnd.ts`).

---

## 7. PR 5 — the remaining tabs

All of these become `PanelList` + `PanelGroup`. **No tab gets a different
model** — Settings has three groups, Advanced nine, and both look identical.

### Personalise — `EditorSidebar` content tab + `ContentPanel`, `CTAPanel`, `SocialLinksEditor`, `FooterLinksEditor`, `FooterInfoEditor`
Groups: `Main hero section` (summary = enabled display toggles, e.g. "Title ·
tagline · dates"; body = Title, Location, then the six display toggles as a
wrapping chip set — on = `chrome-accent-bg`, off = `chrome-surface-3`),
`Layout & height`, `Hero media` ("Image"/"Video"/"None"), `Hero effects`,
`Call to action` ("3 buttons" — Main CTA / Bottom CTA / Floating CTA rows),
`Social links` (count), `Footer` ("Links + info"). Remove the
`PanelDivisionHeading` + `space-y-6` scaffolding from `EditorSidebar`.

### Branding — `DesignPanel`
`Brand` ("No logo" + `TODO` badge until set), `Colour presets`
(`presetSummary`; body = the 2-up preset grid, tiles reproducing `ThemesEditor`'s
own `preview` shape — page bg, card bar at the bottom, primary pill top-left,
accent pill top-right — drop `hover:scale-[1.02]`), `Colours` (`colourSummary`;
body = 2-up `ColorField`s under the five real eyebrows: Brand 3 · Background 3 ·
Text 4 · Nav & Footer 5 · Effects 6), `Typography` (`typographySummary`, rendered
in the two fonts; delete its internal `<h3>Typography Settings</h3>`),
`Animations`, `Card effects` (`cardEffectsSummary`; the preview is a 36×24 tile
in the header, and must not be a bare rounded rectangle in the switch slot),
`Button effects`. Toolbar on (7 groups).

### Analytics — `SEOPanel`
Four groups, its real ones. `SEO score & preview` (default open, summary
`72 / 100`) **keeps the existing `SEOScore` ring exactly**: 80×80 `svg`,
`viewBox="0 0 80 80"`, `r=35`, `strokeWidth=6`, `circumference=220`, rotated
`-90°`, score number `text-xl font-bold` centred, colour thresholds
`≥80 green-600 · ≥60 yellow-600 · ≥40 orange-500 · else red-500`, followed by the
four `/25` category bars (Title, Description, Content, Technical) — then
`KeywordAnalysis`, `SEOChecklist` as today (`SERPPreview` and "Improve with Claude" come first). Do not replace the
ring with a linear bar. Then `Search engine optimization` (summary = title
length + description state, `2 GAPS` warning badge when fields are missing),
`Search engine crawling` ("Index · follow"), `Social media sharing`
("OG + Twitter").

### Settings — `SettingsPanel`, `LanguageEditor`, `LanguageSwitcherAppearance`
`Languages` (default open, `languageSummary`, body = the language rows + "Add
language"), `Branding` ("Badge shown", header `toggle` on
`show_footer_branding`), **`Language Switcher`** — renamed from "Switcher
appearance", summary "Flags · floating", with an **on/off `Switch` in the card
header** so it can be turned off without opening the group; body holds the
appearance options, disabled when off.

### Advanced — `AdvancedPanel`
Nine `PanelGroup`s, real icons already imported in that file
(`Upload`, `UserCog`, `GitBranch`, `Cookie`, `BarChart3`, `Megaphone`,
`LineChart`, `ImageIcon`, `Palette`):

| Group | Summary | Extras |
| --- | --- | --- |
| Import | "Full-page import" | — |
| Ownership | "Transfer to another account" | — |
| GitHub | repo name or "Not set" | `badge` = `REPO FOUND` (success) / `NOT FOUND` (danger) from the existing debounced check; body = the single `Repository Name` input + its real helper text |
| Cookie Consent | "Banner on · privacy URL set" | header `toggle` on `cookie_consent_enabled` |
| PostHog | `consentDependentSummary` | disabled when the banner is off |
| Meta Pixel | `consentDependentSummary` | same |
| Google tags | "GA4 · Ads" / `consentDependentSummary` | same |
| Media | "Migrate external images" | — |
| Colour maintenance | "Bulk-rewrites stored section colours" | `tone="danger"`, `badge` = `CARE` |

Keep the real rule visible: with the cookie banner off, the three
analytics/marketing groups render **disabled with "Needs cookie banner"**, not
hidden. Toolbar on (9 groups).

### Blog — `BlogPanel`
`ObjectRow` list (32×26 thumb, title, "tags · date", `LIVE`/`DRAFT` badge) →
post view built from `BlogPostEditor`'s fields in `PanelGroup`s: `Post`,
`Featured image`, `Meta`, `SEO`.

### Cleanup
Delete `CollapsibleDivision` and `panelHeadingClass` from
`shared/PanelSection.tsx` once nothing imports them; keep `EmptyState`.
`PanelDivisionHeading` survives only if something outside the sidebar uses it.

---

## 8. Order, tests, acceptance

| PR | Scope | Done when |
| --- | --- | --- |
| 1 | `chrome.css`, token sweep, lint rule | No visual diff; lint fails on a deliberately re-added `bg-primary` in an editor file |
| 2 | `PanelGroup`, `PanelList`, `ObjectRow`, `panel-summaries` | Unit tests below pass; nothing consumes them yet |
| 3 | Pages | Pages tab behaves as before, fewer lines, no local `AccordionCard` |
| 4 | Sections | Section view has 5 groups, no nested boxes, Title-style popover works at 220px |
| 5 | Personalise, Branding, Analytics, Settings, Advanced, Blog | No `Accordion` / `CollapsibleDivision` left in `panels/**` |
| 6 | Dark-mode pass + a11y pass + `graph:build` | Checklist below |
| 7 | Theme toggle + `mark`/selection rules (§3.4) | Toggle persists per user, no flash on load, selected rows carry all three cues + `aria-current`, gradient appears in exactly four places |
| 8 | Field model — §9 | Every control in `panels/**` is a `FieldRow`; no fill on any input; `RichTextEditor` toolbar is one tab stop; §10 checklist green |

**Tests** (Vitest, alongside the existing `__tests__` folders):
- `PanelGroup`: renders summary; `aria-expanded` flips; header switch click does
  **not** toggle open; danger tone renders the left border; body absent when closed.
- `PanelList`: opening B closes A; open id persists to `localStorage` and is
  restored; filter hides non-matching groups and auto-opens a single match;
  collapse-all sets `null`.
- `panel-summaries`: `colourSummary` returns `21 fields` on a bare page and
  `21 fields · 3 overridden` with three set; `consentDependentSummary` returns
  `Needs cookie banner` when `cookie_consent_enabled === false`;
  `presetSummary` identifies Ocean from its primary + background.
- `ObjectRow`: `⌘↑`/`⌘↓` reorder; hidden object shows `OFF` and is not faded.

**Acceptance checklist**
- [ ] Exactly one disclosure component in the editor; no `Accordion`,
      `CollapsibleDivision`, or `Card`-wrapped division in `panels/**`.
- [ ] Every group in every tab renders a non-empty summary.
- [ ] No `PanelGroup` inside a `PanelGroup`; no bordered box or heading inside a
      group body.
- [ ] Changing a customer palette leaves every chrome pixel identical.
- [ ] Exported `index.css` contains no `--chrome-`.
- [ ] Sidebar usable at 15% of 1280px: no clipped labels, no horizontal scroll.
- [ ] Keyboard: tab strip → group headers (`↑`/`↓`) → fields → detail → back
      (`Esc`); no traps; every icon-only control has `aria-label` + tooltip.
- [ ] Dark chrome: no hardcoded white/black surfaces (grep `bg-white`,
      `bg-black`, `#fff` under `components/editor/**`).
- [ ] `prefers-reduced-motion`: no height animation, no looping animation in chrome.
- [ ] Light is the default on a fresh profile; the toggle persists and applies
      before first paint; the preview canvas never inverts.
- [ ] The gradient appears in exactly four places (§3.4B) and never as a fill.
- [ ] Every selected row/card has the edge + raised header + strong border +
      `aria-current`; no state relies on colour alone.
- [ ] Dark chrome uses no `shadow-1`; raised surfaces use the top highlight.
- [ ] `npm run lint && npm run test && npm run graph:check` green.

---

## 9. PR 8 — the field model ("tuned boxes")

Design board: **turn 16** (all eight tabs, light + dark) and **turn 15 `15a`**.
This is the last presentation PR and the one users will actually notice. Today
every value in the sidebar is a filled, bordered, 44px box stacked under its own
label — the shape of a 2004 admin form. Three of the four candidate models on the
board were rejected; `15a` was chosen because it keeps the existing markup shape
and changes only styling, so it lands as a token + class sweep rather than a
rewrite.

### 9.1 The rule

A control is a **34px-tall box with one 1px border, no fill, 7px radius**. The
label above it is 11.5px/600 in `--chrome-ink-2`. Helper text is one line at
10.5px in `--chrome-ink-3`. The card around them never nests another box.

Add to `chrome.css` (§3.1), both themes:

```css
[data-editor] {
  --chrome-control-h: 34px;      /* every single-line control */
  --chrome-control-h-lg: 44px;   /* upload / media rows only */
  --chrome-control-r: 7px;
  --chrome-control-px: 10px;
  --chrome-control-border: var(--chrome-line);
  --chrome-control-bg: transparent;   /* NOT surface-2. Nothing is filled. */
  --chrome-label-size: 11.5px;
  --chrome-help-size: 10.5px;
  --chrome-field-gap: 12px;      /* field → field */
  --chrome-label-gap: 5px;       /* label → control */
  --chrome-icon-btn: 26px;       /* toolbar glyphs — 24px WCAG floor + 2 */
}
```

Dark overrides only `--chrome-control-border: #3B3154` — note it is *lighter*
than the card, where light mode's is darker. The control must stay quieter than
its container in both themes; do not invert the relationship.

**Deletions that make this real** (grep `src/components/editor/**` and
`src/components/ui/{input,textarea,select,button}.tsx`):
`bg-muted`, `bg-muted/30`, `bg-muted/50`, `bg-background` on inputs,
`h-9`/`h-10`/`h-11` on chrome controls, `rounded-md` on chrome controls
(→ `rounded-[7px]`), and every `<div className="border rounded-lg p-3">`
wrapper inside a `PanelGroup` body.

### 9.2 `src/components/editor/shared/FieldRow.tsx` (new)

One wrapper for label + control + help + error. Every field in every panel goes
through it; nothing hand-rolls a `<Label>` + control pair any more.

```tsx
export interface FieldRowProps {
  /** Sentence case. Persistent and visible — never a placeholder-as-label. */
  label: string;
  /** Wired via aria-describedby. One line; wraps to two at most. */
  help?: string;
  /** Icon + sentence, never a red border alone. Replaces help when present. */
  error?: string;
  /** Set for controls that render their own label (Switch rows). */
  labelSrOnly?: boolean;
  htmlFor?: string;
  children: ReactNode;
}
```

Layout: `flex flex-col gap-[--chrome-label-gap]`, and `PanelGroup`'s body
becomes `flex flex-col gap-[--chrome-field-gap]` (replacing today's
`gap-2.5`). `FieldRow` generates the id when `htmlFor` is omitted and passes
`aria-describedby` to its child via `cloneElement`; if that is too magic for
the codebase's taste, require `htmlFor` and wire it at the call site — but do
not ship a field whose help text is not programmatically associated.

### 9.3 Control specs

All heights are the token; all borders are 1px `--chrome-control-border`; all
radii 7px; all text 14px in `--chrome-ink`. Only the differences are listed.

| Control | Spec | Repo notes |
| --- | --- | --- |
| Text / URL / number | 34px, `px-[10px]` | `ui/input.tsx` — strip `bg-background`, `h-9`, `rounded-md` |
| Number stepper | 82px wide, chevrons in a 16px stack on the right | the only fixed-width control |
| Select | 34px, 10px chevron right | `ui/select.tsx`; keep `SelectLabel` grouping in the section-type picker |
| Textarea / rich text | border wraps toolbar + body; toolbar row `p-[4px_5px]`, 1px bottom hairline in `--chrome-line-soft`; body `p-[9px_10px]`, 1.5 line-height | `RichTextEditor` — see 9.4 |
| Switch row | 34px box, value word ("On"/"Off") left, `Switch` right | the word is required — colour is not the state |
| Date pair | two 34px boxes + a `→` between; empty state reads "Add start" / "Add end" | **replace the native `<input type="date">`** — its `mm/dd/yyyy` and browser calendar button are the single most dating element in the UI, and it renders differently per browser |
| Slider | 34px box, 3px track, 13px knob (1.5px accent ring on surface), value text right | `ui/slider.tsx` inside the box, not bare |
| Colour | 34px box, 20px swatches at 6px gap, active swatch `0 0 0 1.5px surface, 0 0 0 3px accent`, hex right in mono | `ColorField` — the ring is the selection cue, not a tick |
| Upload / media | 44px box, 28px preview tile, filename, "Replace" as an accent text button | the only `--chrome-control-h-lg` use |
| Code | border box, `bg-chrome-surface-2`, 11.5px mono, 1.6 line-height | Advanced tab only |
| Stat row | 3 equal bordered boxes, value 15px/700, key 10.5px ink-2 | Analytics; read-only, still bordered so it reads as a group |
| Sortable list | bordered box, 34px rows, 1px `--chrome-line-soft` between, `+ Add` as a 32px accent row at the bottom | `ObjectRow` (§4.3) inside the box |
| Chips | **unchanged from today** — 26px, 1px border, tick + accent when on, `--chrome-line` + ink-2 when off | the client likes the click/unclick; do not "improve" it |
| Danger | bordered box in `--chrome-danger-bg` border, one sentence, then a 30px outline button | Advanced only |

### 9.4 `RichTextEditor`

The toolbar stays **fully visible** — no overflow menu, no reveal-on-focus. It is
grouped instead:

```
[undo redo] │ [size B I U S] │ [align ×4] │ [ul ol indent outdent] │ [quote hr link] │ [upload colour]
```

- Buttons are `--chrome-icon-btn` (26px) square, 1px gap, `rounded-[5px]`,
  glyph in `--chrome-ink-2`, hover `--chrome-open` fill.
- Groups separated by a 1px `--chrome-line-soft` vertical rule with 4px/5px
  margins. The row wraps; separators must not leave a dangling rule at a wrap.
- **One tab stop for the whole toolbar** (`role="toolbar"`, roving tabindex,
  ← → to move, Home/End to the ends). Tab must never walk the user through
  twenty-two buttons to reach the text.
- Active state (bold on, centre aligned) is `aria-pressed` + the accent fill —
  both, not the fill alone.
- The markdown hint stops being printed under the field. It becomes the field's
  `help` ("Markdown supported") plus a `Tooltip` on the link button.

### 9.5 Per-tab application

Nothing structural changes from §5–§7 — the groups, summaries and order stay
exactly as specified. Only the controls inside the bodies are restyled, plus:

- **Personalise** — hero Start/End date move to the new date pair; the alt-text
  helper collapses from two sentences to one ("Used by search engines and screen
  readers").
- **Branding** — `ColorField` becomes the swatch row; corner radius becomes the
  boxed slider; the font selects lose their fill.
- **Analytics** — the `72 / 100` ring is untouched (§7); the three traffic
  numbers become the stat row; `Measurement ID` gains the `G-` format error.
- **Advanced** — the two code fields get `--chrome-surface-2`; the danger box
  is the only place `--chrome-danger-bg` appears.
- **Settings / Blog / Pages / Sections** — sweep only.

---

## 10. Accessibility contract

Target **WCAG 2.2 AA**, both themes, and these are acceptance criteria — each is
checkable in review. This supersedes the a11y line in PR 6.

| # | Rule | Criterion |
| --- | --- | --- |
| 1 | **One visible focus style** | 2px ring at 2px offset — `--chrome-accent` light, `#7EA6FF`-equivalent dark — drawn *outside* the 1px border with a page-colour spacer so it survives on the violet open header. Never removed, never the UA default. | 2.4.7 · 1.4.11 |
| 2 | **Targets** | Toolbar glyphs 26×26 with 1px gaps; chips 26px tall; drag handles take the full 34px row, not the glyph. Nothing interactive under 24×24. | 2.5.8 |
| 3 | **Colour is never the only cue** | Chips carry a tick; switches carry "On"/"Off"; errors carry an icon and a sentence; hidden objects carry an `OFF` badge at full contrast (no `opacity-60`). | 1.4.1 |
| 4 | **Contrast, measured** | Values ≥14:1, labels ≥6.5:1, helper ≥4.5:1 on every surface including Clarity (ink-3 #6E675F measures 5.6 on white, 5.0 on Clarity), chip labels ≥5.4:1, drag handles ≥4.5:1 (measured 5.3 light / 4.8 dark), control borders ≥3:1 as non-text. Both themes. No tier below 4.5:1 — hard constraint. | 1.4.3 · 1.4.11 |
| 5 | **Accordion** | Card header is a real `<button>` with `aria-expanded` + `aria-controls`; state comes from ARIA, not from the chevron glyph. | 4.1.2 |
| 6 | **Tabs** | `role="tablist"` with roving tabindex: ← → between tabs, Home/End to the ends, one tab stop, each panel `aria-labelledby` its tab. | 2.1.1 · 4.1.2 |
| 7 | **Toolbar** | One tab stop, arrow keys inside (§9.4). | 2.1.1 |
| 8 | **Reorder without a mouse** | Alt+↑/↓ on a sortable row, with a polite live announcement ("Teachers, position 3 of 4"); every row also exposes "Move to…" in its kebab. | 2.1.1 · 2.5.7 |
| 9 | **Sync status is announced** | The toolbar sync indicator is the one polite `role="status"` live region (the bottom status bar repeats the state but is deliberately not a live region, so a screen reader hears each change once); a problem state ("Offline — reconnecting", "Not saved — retrying") states the reason in text. | 4.1.3 |
| 10 | **Labels** | Every control has a persistent visible `<label>` tied by id. Placeholders describe format only. Helper text is wired with `aria-describedby`. | 3.3.2 · 1.3.1 |
| 11 | **Destructive needs confirmation** | Delete opens a modal with trapped focus, Escape to leave, focus returned to the trigger, and the site/page name typed to confirm. | 3.3.4 · 2.4.3 |
| 12 | **Reflow** | At 200% zoom and at a 320px-equivalent sidebar the label/control stack never truncates: one column, the date pair wraps, no fixed pixel widths except the number stepper. | 1.4.4 · 1.4.10 |
| 13 | **Motion** | Accordion open, chevron change and toast entry collapse to instant under `prefers-reduced-motion`. Nothing auto-dismisses under 5s. | 2.3.3 · 2.2.1 |
| 14 | **Dark is not an inversion** | Stored per user, honoured over the OS, both themes pass the same audit, the customer canvas never inverts. | 1.4.3 |

**How to verify.** `@axe-core/react` in dev plus a jest-axe assertion on each
panel in the existing test setup catches 1, 3, 5, 10. The rest are manual and
belong in the PR description as a checked list: keyboard-only run through
Personalise → Sections → Advanced, VoiceOver pass on the accordion and the
sortable list, 200% zoom screenshot, and a reduced-motion screen recording.

## 11. Do not

- Do not change any data shape, schema, store action, or the publish/export
  pipeline. This is a presentation-layer refactor.
- Do not touch `src/components/public/**` except the three chrome-only files
  (`AddSectionGap.tsx`, `CardSpanHandle.tsx`, `SectionDivider`'s editor
  affordances) — and those must stay excluded from exports.
- Do not use `scrollIntoView` on new code paths beyond the existing focus
  behaviour in `EditorSidebar`.
- Do not introduce a second disclosure model "just for short tabs". The one
  sanctioned multi-open primitive is `PanelDivision` (§2.1), used only for
  in-body sub-grouping inside a `PanelGroup` — not a licence for per-panel
  accordions.
- Do not reformat files you are not otherwise changing; keep diffs reviewable.
