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
(completed the migration + flipped the lint rule to `error`).*
