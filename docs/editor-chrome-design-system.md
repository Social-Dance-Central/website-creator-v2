# Editor Chrome Design System — two token layers

> **Read this before styling any editor UI, adding a design token, or touching `src/index.css` /
> `src/chrome.css`.** It exists so extending the builder's look doesn't silently break exported
> customer sites. Two automated guards enforce the rules below (see [Guardrails](#guardrails)); this
> doc is the *why* behind them.

## The problem it solves

The app renders **two different things** with CSS variables:

1. **The editor chrome** — the builder's own UI: toolbar, sidebar, panels, dialogs, controls.
2. **The customer's site** — the page being edited, shown in the live preview and shipped by the
   exporter to a published website.

Historically both read one semantic token set (`--primary`, `--secondary`, `--accent`,
`--shadow-card`, …) from `src/index.css`, **and that file is copied verbatim into every export**
(`server/worker/services/webapp-generator.ts` → `collectIndexCss`). Result: retheming a customer's
palette could shift the builder's own buttons, and chrome-only CSS leaked into published sites. The
design system splits the two so neither can disturb the other.

## The two layers

| | **Layer A — editor chrome** | **Layer B — customer site theme** |
|---|---|---|
| Tokens | `--chrome-*` | `--primary` / `--secondary` / `--accent` / gradients / glow / `--shadow-card` |
| Defined in | **`src/chrome.css`**, scoped to `[data-editor]` (light + a dormant dark block) | `src/index.css` `:root` (static defaults) + `src/lib/public/theme-vars.ts` `buildThemeVars` (per-page runtime values) |
| Imported by | **`src/main.tsx` only** — never collected, so it never reaches an export | `index.css` ships verbatim to exports; `buildThemeVars` is injected per page |
| Used by | `src/components/editor/**` and `src/components/ui/**` | `src/components/public/**` and every exported/published page |
| Tailwind utilities | `bg-chrome-surface`, `text-chrome-ink-2`, `border-chrome-line`, `rounded-chrome`, `shadow-chrome-1`, `ring-chrome-ring`, … | `bg-primary`, `text-foreground`, `shadow-card`, … |

`[data-editor]` is set once, on the editor shell root (`src/components/editor/EditorLayout.tsx`).
Inside it, `--chrome-*` is defined; everywhere else it is not.

## The fallback — why shared primitives still work in exports

`src/components/ui/*` primitives (Button, Badge, Switch, Select, Checkbox, …) are used in **three**
places: the editor chrome, non-editor app pages (sign-in), **and exported customer sites** (the
file-collector ships them). They can only read one set of classes. So the chrome utilities are
registered in `index.css` with a **site-theme fallback**:

```css
/* src/index.css — @theme inline */
--color-chrome-accent: var(--chrome-accent, var(--primary));
--color-chrome-surface: var(--chrome-surface, var(--card));
/* …one per token… */
```

- **Inside `[data-editor]`** → `--chrome-accent` is defined → the chrome value wins.
- **Everywhere else** (sign-in, exported sites) → `--chrome-accent` is undefined → it falls back to
  the customer's own `--primary`.

So `<Button variant="default">` is chrome-blue in the builder and the **customer's** colour on their
published site — from one component. The only observable cost: exported HTML carries a `bg-chrome-*`
class *name* that resolves to the site theme (a naming detail, not a behavioural one).

> **Tailwind v4 gotcha:** `@theme` is only scanned in the stylesheet that imports `tailwindcss`
> (`index.css`). That's why the utility **registration** lives in `index.css` while the **values**
> live in `chrome.css`. With `inline`, the aliases emit nothing on their own, so no `--chrome-*`
> value is ever written into `:root` or shipped.

## How to extend safely

**Styling an editor/builder component** (`src/components/editor/**`, `src/components/ui/**`):
use `*-chrome-*` utilities. **Never** use `bg-primary` / `text-primary` / `bg-secondary` /
`bg-accent` / `shadow-card` — the lint rule blocks them (CI error). Exception: `*-foreground`
variants (`text-primary-foreground`) and `border-primary` / `ring-primary` are **not** banned; they
stay.

**Adding a new chrome token:**
1. Add its **value** to `src/chrome.css` in **both** the light and dark `[data-editor]` blocks. Never
   put a `--chrome-*` value in `index.css`.
2. Add a `--color-chrome-<name>: var(--chrome-<name>, var(--<site-fallback>))` alias to the
   `@theme inline` block in `src/index.css` — **always with a fallback** so it resolves outside the
   editor.

**Styling public / exported code** (`src/components/public/**`): use **site theme** tokens only.
**Never** use a `*-chrome-*` class — the lint rule blocks it as an **error**, because `--chrome-*`
does not exist on a published page and would render as an undefined/broken colour.

**The preview-iframe caveat.** The live preview renders `PublicLanding` / `SectionPagePreview` inside
a real iframe (`LivePreview.tsx` → `PreviewIframe`), a separate document that does **not** import
`chrome.css`. So the editor-only affordances that live in `public/` and render inside that iframe
(`AddSectionGap`, `CardSpanHandle`) deliberately stay on **site** tokens — chrome tokens can't reach
them there, and they're gated to preview-only so they never ship to a published site anyway.

## Guardrails

1. **Layer-separation lint rule** — `eslint.config.js` (`no-restricted-syntax`, run at CI): editor/ui
   may not use site tokens; public may not use chrome tokens. Zero violations today.
2. **Export-safety test** — `server/worker/services/__tests__/chrome-export-safety.test.ts`: fails if
   a `--chrome-*` value lands in `index.css`, an alias loses its fallback, `main.tsx` stops importing
   `chrome.css`, or the collector/scaffold start shipping `chrome.css`.

If you change the token architecture, update **both** guards and this doc.

## Key files

- `src/chrome.css` — the `--chrome-*` values (Layer A), scoped to `[data-editor]`.
- `src/index.css` — `@theme` chrome aliases (with fallbacks) + Layer B `:root` tokens.
- `src/main.tsx` — imports `chrome.css` (editor only).
- `src/lib/public/theme-vars.ts` — runtime customer theme (Layer B, per page).
- `server/worker/services/webapp-generator.ts` — `collectIndexCss` ships `index.css` verbatim.
- `eslint.config.js` — the layer-separation rule.
- `server/worker/services/__tests__/chrome-export-safety.test.ts` — the export-safety guard.

*History: introduced across PRs #298–#307 (7-step migration), #309 (regression guard), #310
(completed the migration + flipped the lint rule to `error`); shared-kit consistency pass + field
model + panel system in #339.*

---

# Editor chrome component catalog — reuse before you build

> **Rule (the whole point of this section): before hand-rolling any sidebar UI, find it here and reuse
> it.** These live in `src/components/editor/shared/` and read `--chrome-*` tokens only (they never
> ship to exports). The *why/how* behind them is the design spec:
> [`editor-chrome-panel-system.md`](./editor-chrome-panel-system.md) (§9 field model, §10 a11y) and
> [`editor-chrome-control-set.md`](./editor-chrome-control-set.md) (§3.x controls). `PagesPanel` and
> `SectionsPanel` are the reference implementations.

**Import convention:** deep per-file imports (`@/components/editor/shared/FieldRow`). There is
**deliberately no barrel** `index.ts` — the kit has intra-module cross-imports and adding a value
barrel would risk import cycles and create a second high–fan-in hub (see `src/types/index.ts`, 143
importers). Discover components from this catalog, not from a barrel.

**Naming convention:** `Chrome*` = a thin wrapper over exactly one `ui/*` primitive
(`ChromeSwitchRow`→Switch, `ChromeSegmented`→radio, `ChromeSlider`→Slider, `ChromeUpload`→file input,
`ChromeItemList`→list). Unprefixed names are composites, fields, or layout
(`FieldRow`, `PanelGroup`, `ObjectRow`, `ColorField`, `DatePair`, `LinkTargetField`, …). New kit
components should follow this split.

### Field model — every labelled control

| To build… | Use | Notes |
|---|---|---|
| Any labelled field (label + control + help/error) | **`FieldRow`** (§9.2) | The one wrapper. **Never hand-roll a `<Label>` + control pair.** Auto-wires `htmlFor`/`aria-describedby`. |
| A field label inside a master-detail row | **`PanelFieldLabel`** (from `PanelGroup`) | Use in list-detail views (Pages/Sections/Blog); flat side-panels use `FieldRow`. See "Two label patterns" below. |

### Controls (control set §3)

| To build… | Use | Replaces |
|---|---|---|
| On/off boolean row | **`ChromeSwitchRow`** (§3.2) | a bare `Switch` beside a heading |
| Segmented / small radio picker | **`ChromeSegmented`** (§3.3) | hand-rolled tab/segment toggles (e.g. Upload\|URL) |
| Slider | **`ChromeSlider`** (§3.1) | bare `<input type="range">` |
| Single image field | **`ImageUpload`** (built on **`MediaUpload`**, §3.4) | native "Browse… No file selected" |
| Video field | **`VideoUpload`** (built on **`MediaUpload`**) | native file input |
| Shared image/video upload body (build new upload wrappers on this) | **`MediaUpload`** (§3.4) | duplicated ImageUpload/VideoUpload bodies |
| Low-level single-image box (legacy, ~1 call site) | **`ChromeUpload`** (§3.4) | — prefer **`ImageUpload`** for new fields |
| Icon-grid picker (inside a popover) | **`IconPicker`** | duplicated `AVAILABLE_ICONS` button grids |
| Borderless inline title/label field in a list row | **`InlineTitleInput`** | hand-rolled borderless `Input` class clusters |
| Member role marker (owner/admin/editor/viewer) | **`RoleBadge`** | ad-hoc coloured role pills |
| Repeatable add/remove/reorder list | **`ChromeItemList`** (§3.5, board 18c) | "eight boxes + red trash + floating Add" |
| Small on/off chip | **`ToggleChip`** | bespoke on/off pill buttons |
| Any inline color control | **`ColorField`** | raw `<input type="color">` (renders black on bad hex, and one undo step per pointer move: see "Undo steps" below) |
| Color picker popover (presets + hex) | **`ColorPickerPopover`** | duplicated title/rich-text color popovers |
| Date / date range | **`DateBox`** / **`DatePair`** (§9.3) | raw `<input type="date">` (browser mm/dd/yyyy mask) |
| Section-divider picker | **`DividerSelector`** | — |
| "Where does this link go?" (URL/WhatsApp/page/section) | **`LinkTargetField`** | 5 near-identical hand-rolled link inputs |
| Button/CTA config (style/action/animate) | **`ButtonConfigEditor`** | separate Hero-CTA vs Button-section editors |
| Section / card background editor | **`SectionBackgroundEditor`** / **`CardBackgroundEditor`** | — |
| Rich text | **`RichTextEditor`** | — |
| Search/filter input for a master list | **`ChromeSearchField`** | ad-hoc search inputs |

**Undo steps.** One edit is one undo step, and the history keeps 30. A colour picker writes a change
for every pointer move, so `ColorField` and `ColorPickerPopover` run one visit to the picker in one
undo gesture and the whole visit is a single step. A new control that writes on every change of a
native input does the same: take `useInputUndoGesture()` (`src/hooks/editor/use-undo-gesture.ts`), pass
its `inputRef` to the input and wrap the write in `gesture.run(...)`. The write has to happen
synchronously inside `run`; a debounced or effect-driven write is its own step.

### Disclosure & structure (panel system §1–§8)

| To build… | Use | Rules |
|---|---|---|
| A collapsible settings group | **`PanelGroup`** | `id` is **required** and stable (kebab-case English, never the translated title, so the persisted open state survives a language change); `summary` is **required** (never empty); a `PanelGroup` may never contain a `PanelGroup`; no bordered box or heading inside its body — sub-divide with `PanelEyebrow`. |
| A helper / status line in a panel body | **`PanelNote`** | the one `--chrome-help-size` text style; tones `muted` / `strong` / `danger`. No hand-rolled `<p className="text-[11px] text-chrome-ink-3">`. |
| A boxed warning / alert / notice | **`PanelCallout`** | tones `warn` / `danger` / `info`, optional icon and bold `lead`; pass `role="alert"` only when it appears in response to an action. No hand-rolled `border-chrome-warn bg-chrome-warn-bg` boxes. Both guarded by `panel-note-guard.test.ts`. |
| A list of groups (one-open-at-a-time) | **`PanelList`** | owns single-open + filter state, persisted at `editor:panel:<scope>:*`. |
| Collapsible sub-groups **inside** a `PanelGroup` body (multi-open) | **`PanelDivision`** | flat hairline-divided groups, no card/summary; each owns its own state (`defaultOpen`, or `open`/`onToggle`). The one sanctioned multi-open exception (panel-system §2.1) — use only for in-body sub-grouping (e.g. Hero / Enhanced-Gallery editors), never as a top-level list. Replaced `ui/accordion` in the editor. |
| A master-list row (page/section/blog) | **`ObjectRow`** | selection = border + ring (never a fill); hidden objects keep full contrast + an `OFF` badge (no `opacity-60`). `levelColor={{bg,ink}}` colour-codes the 26px tile by nesting depth (Pages tree only). |
| An empty-state block | **`EmptyState`** (in `PanelSection.tsx`) | glyph + title + description + action. |
| "Delete X?" confirmation for one item | **`ConfirmDialog`** | open while `target` is set; keeps the last target's wording while it animates closed (no `Delete “”?` flash). Use instead of a hand-rolled `AlertDialog` that reads a state cleared in the confirm click. |
| The editing-language chip | **`EditorLanguageChip`** | replaced the old "Editing in…" banner. |
| Section navigation (which page, in menu or hidden) | **`NavigationAssign`** (`panels/sections/`) | — |

Derived group **summaries** live in `src/lib/editor/panel-summaries.ts` (never store them); shared
editor-only helpers live in `src/lib/editor/` (`color-presets.ts`).

**Depth ramp (Pages-tree nesting levels).** The `--chrome-depth-{1..5}-{bg,ink}` tokens
(`src/chrome.css`, both themes) colour-code page-nesting depth: L1 is the accent pair verbatim,
L2–L4 sample the brand gradient (Shine → blue–Shine → Emotion) in reading order, L5 goes neutral
(Clarity/Respect); level 6+ clamps to 5. The fills also **descend in luminance** (.841 → .626) so the
ladder still reads in greyscale / colour-blindness — hue only confirms what lightness already says.
Rules: fills the **26px tile only** (bg + glyph ink) via `ObjectRow`'s `levelColor` — never a row or
surface; row type stays `--chrome-ink` so hue is a third cue on top of indent + glyph. **Collision to
note:** that same 26px tile encodes *section category* in the Sections tab and *depth* here —
different tabs / object types, but don't read L3 teal as "Shine/venue". `PagesPanel` maps depth →
tokens with `levelTileFor`; the mapping is depth-tested in
`src/components/editor/panels/__tests__/PagesPanel.projection.test.ts`.

### Two label patterns — when to use which (§9.2)

Both are legitimate; do not migrate one to the other:

- **`FieldRow`** — flat side-panels (Personalise, Branding, Analytics, Advanced). It generates the
  control `id` and wires `aria-describedby`, so help text is always programmatically associated.
- **`PanelFieldLabel` + `<div>`** — master-detail views (Pages/Sections/Blog detail). Note these do
  **not** carry `FieldRow`'s automatic id↔label + `aria-describedby` wiring; add it at the call site
  when a field has help/error text.
