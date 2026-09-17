# Deep Repository Audit (round 5) — 2026-09-15

- **Base SHA (pinned):** `9ac5668603fb97ab4f44f090531fd2e97643ce22` (`main`, includes #460–#469).
- **Method:** fresh-eyes 6-lane audit + coordinator refutation. Each lane pushed to go deeper (cross-cutting, concurrency, edge cases) and to scrutinize #469's changes for regressions.
- **Exclusions:** CSP (deliberate non-goal); save-conflict/optimistic-concurrency (rebuild).
- **Ground truth:** typecheck ✅, madge ✅ no cycles, graph ✅ green (0 stale), 37 migrations, 0 `@ts-ignore`.

---

## 1. Verdict

**No CRITICAL, no HIGH code defect — the codebase is in strong shape and round 5 is clearly diminishing returns.** The most valuable result is confirmation: **every #469 change was independently re-verified with no regression** — Lane E diffed the new `20260917000000` migration's four re-declared functions *verbatim* against their sources (identical except the `search_path` clause, ACLs preserved, no overload), Lane D confirmed the `withAlpha` fix is complete (every `${x}NN` suffix gone), Lane A confirmed the `deleteMediaObjects` count is correct, and Lane C confirmed the footer-year and collaborators changes. Lane E found **nothing at all**. What remains is one genuine MEDIUM UX bug, one self-inflicted doc-drift (my own #469 migration re-staled `supabase/README`), and a LOW tail — several of which are the *same class* as round-4 fixes cropping up on adjacent surfaces.

---

## 2. Findings

### [CRITICAL]/[HIGH code] — none.

### [MEDIUM]

**M-1. Global Cmd/Ctrl+Z undo fights Tiptap's own history inside `RichTextEditor` → undo no-ops / resets the cursor while a rich-text field is focused.** `src/hooks/editor/use-keyboard-shortcuts.ts:28-38`, `src/components/editor/shared/RichTextEditor.tsx`.
The window `keydown` handler runs `store.temporal.getState().undo()` for `z`/`Shift+Z`/`y` with **no target/contenteditable guard** (verified). ProseMirror `preventDefault`s Cmd+Z on the contenteditable but does **not** `stopPropagation`, so the event bubbles to `window`. Every other in-field editor stops propagation (`ScriptEditor.tsx:44`, `HtmlBlockEditor.tsx:54`, `TicketTailorEditor.tsx:99`, `FormEditor`, `ShortcodeEditor`) — **`RichTextEditor` is the omission.** So a Cmd+Z inside a rich-text field triggers *both* Tiptap's undo and the page-level `temporal.undo()`, which cancel out (and the store→`content` prop round-trip re-`setContent`s), leaving undo apparently dead + the cursor reset on the most-used editing surface. **Verified** by coordinator. Plain `Input`/`InlineTitleInput` fields (page title, SEO, footer labels) share the root cause more mildly. **Scope:** prod, editor-only; not permanent data loss. **Fix:** add an `onKeyDown` `stopPropagation()` for undo/redo keys in `RichTextEditor` (mirror the siblings); optionally early-return in the global handler when the event target is a contenteditable/INPUT/TEXTAREA.

### [AI READABILITY — doc drift, Lane F rated HIGH-impact]

**R-1. `supabase/README.md` Functions section is stale after `20260917000000` (self-inflicted by #469).** The migration re-declared four functions but the README wasn't regenerated: line 12 "current as of `20260916000000`" (now `20260917000000`); line 53 "45 statements" (recount is **49** — still 24 distinct, since the four are re-declarations); and the "owning migration" column is wrong for `user_can_edit_page`, `add_collaborator`, `transfer_page_ownership`, `get_page_owner_email` (all now owned by `20260917000000`), plus no remediation-table/Notes entry for it. An agent trusting the table would be pointed at the pre-`pg_temp` definitions. **Fix:** bump the pin, recount 45→49, move the 4 rows' owner to `20260917000000` (old owners → "Also defined in"), add a remediation row + Notes bullet.

### [LOW / readability]

- **D-1.** `FloatingLanguageSwitcher.tsx:72-124` doesn't `toCSS()` its color props (unlike the navbar `LanguageSwitcher`), so a bare-HSL `language_switcher_{bg,text}_color` **override** yields invalid `color-mix(...)` and the panel background drops. Same class as round-4 M-1, but the override fields have no editor control (`schemas/page.ts:240-241`, settable only via direct DB/import) → near-nil real impact. Fix: wrap in `toCSS`/`withAlpha`.
- **D-2.** Blog dates (`BlogSection.tsx:24-31`, `BlogPost.tsx:97-104`) format via `new Date(...).toLocaleDateString` during render (not mount-gated) → the prerender (build-host TZ) and a west-of-UTC visitor can disagree by a day → hydration text mismatch. Export-prerender, cosmetic, self-healing. Same class as round-4 M-4 (footer year). Fix: format UTC-deterministically or mount-gate.
- **B-1.** `generateLlmsTxt` (`scaffold.ts:799,811`) interpolates page/blog titles into Markdown link labels with only whitespace-collapse — a title like `Foo](https://evil.com) x` hijacks the emitted link. Export-only, owner-controlled (self-inflicted), LLM-advisory file (no XSS). Fix: strip/encode `][()`.
- **B-2.** `loadExportArtifact` (`export-artifact.ts:66-78`) checks the 256 MB budget only after each 10-file batch resolves, so transient peak RSS exceeds the "ceiling" the comment claims; worker RAM only, text-only artifacts in prod. Fix: accumulate+check per body, or fix the comment.
- **A-1.** `enforceCloudflareOrigin` (`cloudflare-origin.ts:45-57`) 403s a correctly-secreted request that lacks a parseable `CF-Connecting-IP` (rare spurious 403, not a bypass). **A-2.** `submit-form` (`forms.ts:135-138`) skips unknown-key rejection for legacy configs without `fields` and doesn't treat an empty required array as missing (permissiveness, all values escaped). **A-3.** dead `escapedFormTitle` (`forms.ts:166`).
- **C-2.** TicketTailor alignment control read-back omits `"center"` (`TicketTailorEditor.tsx:25`) → shows "Original" while data is `"center"` (published site is correct). **D-3.** `SectionDivider.tsx:41` `|| "var(--background)"` fallback is dead (`toCSS` never returns falsy). **B-3.** `generateLlmsTxt` ignores `siteConfig.canonicalUrl` (latent; sole caller never sets it).

---

## 3. Regression check on #469 — all clear
`20260917000000` migration (bodies verbatim, ACLs preserved, no overload — Lane E); `withAlpha` (complete — Lane D); `deleteMediaObjects` count (correct on R2 — Lane A); favicon `data:` cap + ffmpeg `-loglevel` (correct — Lane B); footer year + collaborators `.catch` (correct — Lane C). **No regression introduced by #469.**

## 4. Prioritization
- **[CRITICAL]/[HIGH code]** — none.
- **[MEDIUM]** — M-1 RichTextEditor undo `stopPropagation`.
- **[DOC]** — R-1 `supabase/README` re-stale from #469.
- **[LOW]** — D-1/D-2 (round-4-class follow-ups), B-1/B-2, A-1/A-2/A-3, C-2, D-3, B-3.

## 5. Recommendation
The audit has reached the point of diminishing returns: five rounds, no open CRITICAL/HIGH, security lane clean. The worthwhile fixes are **M-1** (a real editor UX bug) and **R-1** (a doc index my own migration re-staled); the rest are optional polish. A useful *systemic* follow-up would be to make `supabase/README.md`'s Functions table generated rather than hand-maintained — it has now drifted after three consecutive migration-bearing PRs.

*Lane notes: `.context/analysis/deep-audit-lanes-5/`. Prior rounds: `2026-09-10`, `2026-09-15`, `-round3`, `-round4`.*
