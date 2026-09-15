# Deep Repository Audit (round 3) — 2026-09-15

- **Base SHA (pinned):** `2e6585a5991d2ed0f52e08f4c4480391f3266469` — the tip of `rodriwp/deep-audit-2` (PR #460, which carries the round-2 fixes) merged with latest `main` (#459). Audited the freshest state so already-fixed issues aren't re-surfaced.
- **Method:** independent fresh-eyes re-run — 6 parallel lanes (A–F, Opus except F Sonnet) + coordinator refutation pass. Lanes got no prior findings.
- **Exclusions (owner-directed):** CSP (deliberate non-goal) and save-conflict/optimistic-concurrency (load/save rebuild) — not audited.
- **Ground truth:** static — typecheck ✅, madge ✅ no cycles, graph ✅ green (459 verified / 0 stale), 34 migrations, 39 `as any` / 0 `@ts-ignore`. Suite not executed.

---

## 1. Verdict

The codebase is **converging on solid**: no CRITICAL and no HIGH code defect this round, the round-2 favicon CRITICAL is fixed and independently re-confirmed present (`readContained` + `normalizeFaviconPath` allowlist), and tenant isolation, the HTTP surface, and the schema↔render↔export round-trip were all independently re-verified sound. What remains is one broad **cosmetic** rendering bug, one narrow client data-loss window, a cluster of genuinely-misleading **doc drift**, and a long tail of LOW hardening items. Three through-lines:

1. **The one recurring code pattern is now cosmetic, not security.** The "assume a value's shape" class that produced earlier escaping bugs now shows up as the alpha-hex color idiom (`` `${toCSS(color)}f0` ``) assuming hex while the *default* theme supplies HSL triplets — so a brand-new, uncustomized site renders its nav/card fills transparent. Real and broad, but purely visual.
2. **Doc drift is now the biggest AI-readability risk.** `docs/publish-export-pipeline.md` still describes a *removed* export-dependency mechanism (`EDITOR_ONLY_DEPENDENCIES` denylist, "lockfile-less" install) that was replaced by a committed `server/worker/export-package/` manifest + `npm ci` — a claim other docs already contradict, so an agent would edit the wrong thing. And PR #460's own migration left `supabase/README.md`'s RLS table stale.
3. **Author/collaborator-controlled string→sink surfaces are all guarded or self-scoped.** The refutation pass killed the one scary-looking finding (a `server.js` marker-injection outage) by proving the DB slug-charset trigger blocks it; the residual `url()`/`<style>` image-URL injection is the owner attacking their own single-tenant site.

Notably, this round surfaced *new* issues rather than re-finding fixed ones — evidence the prior fixes held and the audit is still productive.

---

## 2. Metrics snapshot (@ `2e6585a5`)

| Metric | Result |
|---|---|
| `tsc -b` typecheck | ✅ pass |
| `madge --circular` | ✅ no cycles |
| `graph:check` | ✅ 459 verified / 0 stale / 0 unreviewed |
| Migrations | 34 (no duplicate 14-digit prefixes) |
| `as any` / `@ts-ignore` | 39 / 0 |
| Test suite executed? | No (static-only) |

---

## 3. Findings

### [CRITICAL] — none.  ### [HIGH] (code) — none.

### [MEDIUM]

**M-1. Alpha-hex color idiom yields invalid CSS on the default (HSL) theme → uncustomized sites lose nav/card/menu fills.** `src/components/public/SectionWrapper.tsx:176`, `navigation/NavigationHeader.tsx:87-88`, `navigation/LanguageSwitcher.tsx:121-122,173-174`, `navigation/MobileMenu.tsx:123,216`, and ~8 more section/blog components.
The idioms `` `${toCSS(color)}f0` `` (≈94% alpha) and `` `${color}26` `` only produce valid CSS when the color is a 6-digit hex. The SDC brand defaults in `branding-defaults.ts` are **bare HSL triplets** (`cardBackground:"0 0% 100%"`, `primary:"222 90% 53%"`). `createPage` inserts `settings:{}` (`src/lib/supabase/queries.ts:139`), so an uncustomized page's `useEffectiveColors` returns the triplet verbatim; `toCSS("0 0% 100%")+"f0"` = `"hsl(0 0% 100%)f0"` — **CSSOM-invalid** (coordinator-verified by node repro). The affected properties (nav background/border, language switcher, card fills, mobile-menu borders) then drop to transparent on preview **and** exported sites.
**Verification:** CONFIRMED (defaults are HSL triplets + real call sites use the suffix + node repro). Only bites *uncustomized* tokens — once any color is set via `ColorField`→`sanitizeHex`→`#rrggbb`, `${hex}f0` is a valid 8-digit hex. Tests miss it because every fixture passes hex. **Scope:** prod preview + export; cosmetic (no data loss/crash). **Fix:** replace the hex-suffix trick with `color-mix(in srgb, ${toCSS(color)} 94%, transparent)` (already the `else` branch of `getCardFillStyle`) everywhere, or normalize the token to hex before appending.

**M-2. TicketTailor embed edits can be silently dropped on unmount.** `src/components/editor/section-editors/TicketTailorEditor.tsx:34-47`.
It's the only section editor that debounces its store write (`onContentChange`) by 500 ms, and the unmount cleanup `clearTimeout`s the pending write **without flushing it**. Editing an embed and switching page/navigating within 500 ms loses the last change — it never reaches the store, so it's not autosaved and `useAutoBackup` never snapshots it (unrecoverable). **Verification:** proven by static read; window bounded to 500 ms, single section type. **Scope:** prod, data-loss (narrow). **Fix:** hold the latest value in a ref and flush on unmount + `onBlur`.

### [AI READABILITY IMPROVEMENTS] — doc drift that would misdirect an agent

- **R-1 (HIGH-impact).** `docs/publish-export-pipeline.md:133,93` describes a **removed** mechanism: export deps = root `package.json` minus an `EDITOR_ONLY_DEPENDENCIES` denylist in `scaffold.ts`, "installed lockfile-less." Reality: `scaffold.ts:14-19` reads a **committed** `server/worker/export-package/package.json` (+ `package-lock.json`), and `EXPORT_DOCKERFILE` does `COPY package-lock.json` + `npm ci`; `EDITOR_ONLY_DEPENDENCIES` no longer exists (0 hits). `remediation-progress.md:23` and `recovery-and-release.md:50` already document it correctly — internal contradiction. Fix: rewrite the Dependencies bullet + pin-deps gotcha; sweep the stale `EDITOR_ONLY_DEPENDENCIES` code-comment relics (`src/sentry.client.ts:10`, two test docstrings).
- **R-2 (HIGH-impact).** `docs/publish-export-pipeline.md:140-145` calls `railpack.json` the export builder; the emitted `railway.toml` sets `builder="DOCKERFILE"`, so the Dockerfile is authoritative and `railpack.json` is vestigial. Fix: describe the Dockerfile as authoritative.
- **R-3 (HIGH-impact, self-inflicted by #460).** `supabase/README.md:12` says "current as of `20260911070000` (33 migrations)"; the tree has `20260915000000_tenant_policy_hardening.sql` (34), and the README's RLS table still lists the dropped `"Users can manage own themes"` policy and the old `export_jobs` predicate (now requires `user_can_edit_page`). Fix: regenerate the tables + bump the pin.
- **R-4.** `supabase/README.md:34` names `20260911020001` as owner of `validate_page_navigation`; the current definition is the later `20260911030000_navigation_trigger_perf.sql:37`. An agent editing routing rules would edit the shadowed file. Fix: correct the owning migration.
- **R-5.** `docs/improvement-plan.md:72` LOC for `scaffold.ts` is 1,527; actual 1,641 (unchanged from round 2). Low; prefer the generated-graph reference.

### [NICE-TO-HAVE / LOW]

- **L-1 (server, A).** `POST /check-repo` (`server/web/routes/github.ts:37-70`) lets any authenticated owner enumerate repo existence under the org and always returns `owner` — bounded (30/min), org owner already public in export remotes. Fix: scope to the caller's page or drop `owner`.
- **L-2 (server, A).** `deleteMediaObjects` (`server/shared/r2-media.ts:479-496`) returns the submitted count and never inspects the S3 `Deleted`/`Errors` arrays, so a partial-failed admin cleanup reports full success and leaves orphaned media. Fix: count `Deleted`, surface `Errors`.
- **L-3 (server, A).** `x-request-id` is read `as string` but a doubled header is `string[]` — echoed as duplicate response headers and logged as an array (`request-id.ts:13-16`). Fix: coerce array → undefined.
- **L-4 (server, A).** Invalid-token verifications aren't cached, so rotating bogus JWTs drives one Supabase `getUser` per request up to the 1500/min/IP cap (`auth.ts:20-44`). Mitigated by the global limiter. Fix (optional): short negative-cache.
- **L-5 (worker, B).** `generateServerJs` (`scaffold.ts:265-268`) substitutes four markers with sequential `.replace`s that re-scan the growing string, so an earlier value containing a later marker's literal text would hijack it. **Downgraded from MEDIUM after refutation:** the only marker-carrier reachable from user input is `page_slug`, which the `validate_page_navigation` trigger (`20260911030000:67`) constrains to `^[a-z0-9]+(-[a-z0-9]+)*$` at save time — so the marker text can't be stored; other carriers are format-constrained (URL-normalized host, lowercased emails, last-replace formConfigs). Fragile but **not reachable**. Fix (defense-in-depth): single-pass substitution with a lookup table.
- **L-6 (worker, B).** No-R2 embed path swallows failed gallery *thumbnail* downloads out of `manifest.errors` (`media-embedder.ts:396-401`) — dev/local-embed only. Fix: collect into `errors[]`.
- **L-7 (client, C).** `use-before-unload.ts:6-8` calls `preventDefault()` without `e.returnValue=""` (some engines need it); `LivePreview.tsx:113-117` "scroll to section" has a dead parent-document fallback; `use-auto-backup.ts:75-89` restarts its debounce on status-only writes (defers, never loses a backup).
- **L-8 (render, D).** Unsanitized `background_image`/`background_image_mobile` interpolated into `url()` and a raw `<style>` block (`SectionWrapper.tsx:125,405`, `responsive-image-css.ts:39`) → owner self-CSS-injection on their own single-tenant site (React SSR escapes `<`, so CSS-only, no breakout). Fix: quote + reject `);{}`.
- **L-9 (persistence, E).** `page_settings.password_hash` readable via direct PostgREST SELECT by a viewer collaborator (RPC strips it; column deprecated/unused) — fix: `REVOKE SELECT (password_hash)` or drop the column. The `has_role`/`user_can_edit_page`/`user_can_access_page` DEFINER helpers are world-executable and accept a caller-supplied `user_id`, making a minor boolean oracle ("does user X hold admin / edit page Y") — fix: `REVOKE EXECUTE … FROM PUBLIC` or add an `_user_id = auth.uid()` guard. Orphaned `is_bootstrap_admin` branch (`20260910000002:4-5`) is fail-closed dead logic.

---

## 4. Prioritization

- **[CRITICAL]** none. **[HIGH code]** none.
- **[MEDIUM]** M-1 default-theme color idiom (broad cosmetic) · M-2 TicketTailor edit-loss (narrow data-loss).
- **[AI READABILITY]** R-1/R-2 (publish-export-pipeline describes a removed architecture) · R-3 (README stale from #460) · R-4/R-5.
- **[LOW]** L-1…L-9.
- **[EXCLUDED]** CSP; save-conflict/optimistic-concurrency.

## 5. Dismissed-suspects appendix (checked & cleared)

**Refuted by the coordinator pass:** the `server.js` marker-injection outage (L-5) — the DB slug-charset trigger blocks the only user-reachable carrier.
**Lane A:** SSRF/DNS-rebinding, XXE/SVG, missing-ownership on mutating routes, mass-assignment, CSRF, rate-limit key spoofing, readiness amplifier, token-cache growth — all cleared with the specific guard.
**Lane B:** SSRF via favicon/media (safeFetch), favicon path traversal (#460 `readContained`+allowlist confirmed present), ffmpeg/git injection (execFile), sharp NaN/OOM, JSON-LD/analytics/canonicalBase XSS, duplicate-commit-on-retry (#460 fix), export authz bypass.
**Lane C:** `updatePage` whole-object footgun (recipe form), autosave leak, undo/redo desync, auth re-subscribe loop (#460 fix), lazy-chunk white-screen (mitigation), useExport leak.
**Lane D:** null `hero_content` (NOT NULL DEFAULT), registry↔schema drift, JSON-LD injection, enum-from-DB crash, `toCSS`/`toCssColor` hydration flip, card-grid migration.
**Lane E:** 4-arg `save_full_page` (dropped), viewer direct writes (RESTRICTIVE policies), themes/export_jobs (closed by #460's `20260915000000`), `_build_full_page` grants, cross-page smuggling (v2 preflight + rollback), client-bundle secrets.

*Lane notes: `.context/analysis/deep-audit-lanes-3/`. Prior rounds: `docs/history/2026-09-10-deep-audit.md`, `docs/history/2026-09-15-deep-audit.md`.*
