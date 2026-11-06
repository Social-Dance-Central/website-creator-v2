# Editor Control Set — design spec

> **This is the control-level layer of the field model** — the source the kit's docstrings and tests
> cite as **control-set §3.1–§3.5** and **board `18c`/`18d`**. It specifies the shared controls
> `ChromeSlider` (§3.1), `ChromeSwitchRow` (§3.2), `ChromeSegmented` (§3.3), `ChromeUpload` (§3.4) and
> `ChromeItemList`/`ChromeItem` (§3.5), plus the eight control rules (board `18d`). It was delivered as
> an implementation brief; the controls it specifies now exist in `src/components/editor/shared/` and
> are **as-built**.
>
> Read alongside [`editor-chrome-panel-system.md`](./editor-chrome-panel-system.md) (§9 field model /
> §10 a11y) and [`editor-chrome-design-system.md`](./editor-chrome-design-system.md) (token layers +
> component catalog). Scope is **presentation only** — no data-shape, schema, store, or export changes.
> The board HTML is a design-tool artifact and is intentionally not committed; this markdown is the
> durable record.

---

## 0. Before you write anything

1. Read `AGENTS.md` at the repo root.
2. Query `docs/codebase-graph/knowledge/INSIGHTS.md`, then each target file's
   `docs/codebase-graph/knowledge/file-prompts/<path>.prompt.md` **before**
   editing it. Don't read whole source files when the graph answers the question.
3. Every commit that touches source runs `npm run graph:build` and re-stamps the
   touched prompts (`npm run graph:build -- --stamp <path…>`). `npm run graph:check`
   is CI-blocking.
4. Land as **three PRs** (§6). Track the work in the PR descriptions (or GitHub issues);
   `docs/improvement-plan.md` is a frozen snapshot and takes no new rows.

---

## 1. The problem

Open Hero media and Hero effects in the sidebar and count what's there:

- **Four label styles in two cards** — 11px bold ("Shadow Intensity"), 12px
  regular ("Background Type", "Hero Image"), 15px semibold ("Background Blur"),
  and 15px semibold with a grey description under it ("Bottom Shadow").
- **Two bare native range sliders** with no container, sitting directly on the
  card background — the only controls in the entire editor with no box.
- **A native `<input type="file">`** rendering "Browse… No file selected." It
  looks different in every browser and is the single most dating element on screen.
- **A 44×24 switch**, larger than anything else in the panel.
- **A segmented picker built from two 32px half-width buttons** with a grey
  inactive half — a tab bar pretending to be a toggle.
- **The accept list printed twice** ("JPEG, PNG, WebP, GIF, SVG"), once under
  each image field, in two different sentences.

Separately, `SocialLinksEditor` renders four links as **eight full-width boxes
and four saturated red trash icons**, with nothing binding a platform to its URL
and nothing separating one link from the next. The card header says "4 links";
the body shows eight of something.

None of this is a colour problem. It is six controls that were each styled on
their own day.

## 2. The eight rules (board `18d`)

1. **One label style.** `11.5px/600` in `--chrome-ink-2`, 5px above its control.
   A `PanelGroup` already carries its title — nothing inside it gets a 15px
   semibold heading. "Bottom Shadow" and "Background Blur" become labels.
2. **Every control sits in the box.** 34px, 1px `--chrome-line`, 7px radius, no
   fill — sliders and switches included. 44px only for upload/media rows.
3. **The live value goes inside the control**, right-aligned, `12.5px`
   `--chrome-ink-2`, with `min-width: 30px; text-align: right` so it doesn't
   jitter as digits change. Never floating at the end of the label row.
4. **Descriptions are one 10.5px `--chrome-ink-3` line under the control.**
   Never a bold second line above it. Accept lists and size limits merge into
   that line and appear **once per field**, not once per upload mode.
5. **Segmented pickers are 26px and ride the label row**, right-aligned. They
   change what the control below *is* without changing its height.
6. **One switch size: 32×19**, knob 15px, at the right end of its 34px box with
   the word `On`/`Off` at the left. The word is required — colour alone cannot
   carry state.
7. **Destructive icons are `--chrome-ink-2` at rest**, `--chrome-danger` with a
   `--chrome-danger-bg` hit area on hover and focus.
8. **Add is the last row of its list** — full width, 34px, accent text, inside
   the list's border. And **there is no Save button**: edits sync live to the
   collaboration server, and the toolbar sync indicator (mirrored in the bottom status
   bar) is the receipt. A per-block Save would mean some panels save and some don't.

Tokens (add to `chrome.css` if §9 of the panel brief hasn't landed):

```css
[data-editor] {
  --chrome-control-h: 34px;
  --chrome-control-h-lg: 44px;   /* upload / media only */
  --chrome-control-r: 7px;
  --chrome-control-px: 10px;
  --chrome-label-size: 11.5px;
  --chrome-help-size: 10.5px;
  --chrome-field-gap: 12px;
  --chrome-label-gap: 5px;
}
```

## 3. The controls

### 3.1 `ChromeSlider`

Wraps `ui/slider.tsx` in the 34px box. Track 3px `--chrome-line-soft`, filled
portion `--chrome-accent`, knob 13px with a 1.5px accent ring on
`--chrome-surface`, 10px gap to the value. **Never render a bare `<input
type="range">`.** At value 0 the knob sits flush left with no filled portion —
check that state, it is the default for Background Blur.

Props: `{ label, value, min, max, step, unit, format?, help? }`. `format`
defaults to `` `${value}${unit}` ``.

### 3.2 `ChromeSwitchRow`

34px box, `On`/`Off` at 14px `--chrome-ink` on the left, `ui/switch.tsx` at
32×19 on the right, `pr-2 pl-[10px]`. Description → `help`. Do not use the bare
`Switch` with a heading beside it anywhere in a panel body; the header switch on
`PanelGroup` is the one exception and keeps its own placement.

### 3.3 `ChromeSegmented`

26px, `rounded-[7px]`, 2px padding, `--chrome-surface-3` container; the active
segment is `--chrome-surface` with a 1px `--chrome-line` border, 11px/600; the
inactive is transparent, 11px `--chrome-ink-2`. `role="radiogroup"`, arrow-key
navigation, `aria-checked`.

Used for Upload | URL. It renders **on the label row**, right-aligned via
`FieldRow`'s optional `action` slot — not above or below the control.

### 3.4 `ChromeUpload`

44px box: 28px preview tile (`--chrome-open` fill, or the actual thumbnail once
set), then either `Drop an image or **browse**` (empty) or the filename plus a
`Replace` accent text button (set). The whole box is a drop target with a 1px
`--chrome-accent` border and `--chrome-accent-bg` fill on drag-over.

**Hide the native input** (`sr-only`, triggered by the visible box's click) —
never show `Browse… No file selected.` The URL mode swaps the box for a standard
34px text control at the same width; the height change from 44 to 34 is
acceptable, a control-type change is not.

Accept + limit render as the single `help` line: `JPEG, PNG, WebP, GIF or SVG ·
up to 5 MB`. Mobile variant's help is `Optional · used below 768px, falls back to
the main image`.

### 3.5 `ChromeItemList` + `ChromeItem` (board `18c`)

The same container already specified for Pages and Sections — one sortable-list
pattern, no special case for links.

- List: 1px `--chrome-line`, 7px radius, `overflow-hidden`.
- Item: `p-[8px_8px_9px_5px]`, 1px `--chrome-line-soft` bottom border,
  `--chrome-surface-2` on hover **over the whole item** (that hover is what makes
  a block read as one thing).
  - Line 1: 9px grip · 22px platform tile · name 13px/600 · chevron · spacer ·
    26px delete.
  - Line 2: `ml-4`, a 30px text control for the URL.
- Add row: last child of the list, 34px, `＋ Add link`, 12.5px/600 accent.
- Empty state: one 34px row reading `No links yet` in ink-3, then the add row.

Delete is immediate and undoable with ⌘Z (the undo/redo shortcuts are shown in the bottom status bar) — **no confirmation
dialog for a single item.** Keyboard reorder is Alt+↑/↓ with a polite live
announcement, same as `ObjectRow`.

## 4. Where to apply it

| File | Change |
| --- | --- |
| `panels/ContentPanel.tsx` (hero media + hero effects) | All of §3. **Merge Hero effects into Hero media** — they are one object; summary becomes e.g. `Image · 0px blur` |
| `SocialLinksEditor.tsx` | §3.5 outright; delete the floating `Add Link` pill and the bare red trash buttons |
| `FooterLinksEditor.tsx` | §3.5 — same component |
| `panels/DesignPanel.tsx` | `ChromeSlider` for corner radius; `ChromeUpload` for the logo |
| `EffectsEditor.tsx` (the old `ThemesEditor` is gone; its presets live in `src/lib/editor/color-presets.ts`) | `ChromeSlider`, `ChromeSwitchRow` |
| `ui/slider.tsx`, `ui/switch.tsx` | Size/colour only — public site usage must not regress; if it would, wrap rather than edit |

Grep-and-kill list across `src/components/editor/**`:
`<input type="file"`, `<input type="range"`, `<input type="date"`,
`text-[15px] font-semibold` inside a panel body, `h-9`/`h-10`/`h-11` on chrome
controls, and any second copy of an accept list.

## 5. Accessibility

- Slider: real `role="slider"` with `aria-valuenow/min/max/valuetext`
  (`"50 percent"`), arrow keys ±step, Home/End, PageUp/Down ±10%. The value text
  inside the box is `aria-hidden` — it duplicates `aria-valuetext`.
- Switch row: `role="switch"` + `aria-checked`; the `On`/`Off` word is the label,
  not decoration.
- Segmented: `role="radiogroup"`, arrow keys, one tab stop.
- Upload: the visible box is a `button` with an accessible name
  (`Upload hero image`); the native input stays in the DOM, `sr-only`, and drag
  events do not replace keyboard access.
- Delete: `aria-label` includes the item (`Remove Instagram link`), reachable by
  Tab, crimson state on `:focus-visible` as well as `:hover`.
- Every control keeps the 2px focus ring at 2px offset. Nothing interactive
  under 24×24 — the delete button is 26px.
- All text tiers AA in both themes: label 6.5:1, helper 4.8:1, value 15:1.

## 6. Order + acceptance

| PR | Scope | Done when |
| --- | --- | --- |
| A | `ChromeSlider`, `ChromeSwitchRow`, `ChromeSegmented`, `ChromeUpload` + tests | Nothing consumes them yet; Storybook/board parity with `18b` |
| B | Hero media + Hero effects merged and converted | `18b` reproduced; no native file or range input left in `ContentPanel` |
| C | `ChromeItemList` → Social links, Footer links | `18c` reproduced; the floating Add pill is gone |

**Tests** (Vitest, alongside the existing `__tests__` folders):
- `ChromeSlider`: renders `aria-valuetext`; arrow key changes by `step`; value 0
  renders no filled track; the visible value is `aria-hidden`.
- `ChromeSwitchRow`: renders the word `On`/`Off`; `role="switch"`;
  `aria-checked` flips.
- `ChromeSegmented`: arrow keys move selection; one tab stop; switching mode does
  not unmount the field.
- `ChromeUpload`: native input is `sr-only`; drag-over sets the active state;
  the accept string renders exactly once.
- `ChromeItemList`: add appends a row and focuses its first control; delete is
  immediate with no dialog; Alt+↓ reorders and announces.

**Checklist**
- [ ] One label style in every panel body — grep for `text-[15px]` and `text-sm
      font-semibold` under `components/editor/**` returns nothing.
- [ ] No `<input type="file|range|date">` renders visibly anywhere in the editor.
- [ ] Every slider and switch is inside a 34px box.
- [ ] Every live value is inside its control, right-aligned.
- [ ] Each field's help line appears once, whatever the upload mode.
- [ ] Switching Upload ⇄ URL causes no layout jump above the control.
- [ ] Four social links render as four items, not eight boxes; the add action is
      the list's last row.
- [ ] No red icon is saturated at rest.
- [ ] No Save button exists in any panel.
- [ ] `npm run lint && npm run test && npm run graph:check` green.

## 7. Do not

- Do not add a Save button "just for this panel".
- Do not confirm single-item deletes with a dialog; undo covers it.
- Do not restyle `ui/slider.tsx` or `ui/switch.tsx` in a way that changes the
  public site — wrap instead if the two need to diverge.
- Do not keep Hero effects as a separate group "to minimise the diff".
- Do not reformat files you aren't otherwise changing.
