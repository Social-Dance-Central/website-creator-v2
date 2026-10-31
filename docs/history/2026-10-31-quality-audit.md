# Deep quality audit — 2026-10-31 (post app-mode / festival wave)

- **Commit:** `9088423e` (main). **Window audited:** `0607866a..9088423e` (2026-10-10 → 2026-10-31): 59 PRs, about
  31.7k lines added across 364 files. Older code got a light pass only.
- **Method:** six independent read-only lanes worked from one shared brief, and all three HIGH findings were
  re-checked against the source by the orchestrator. The lanes were:
  - SEC-APP: the festival app backend.
  - SEC-PUB: the server, publish/export pipeline and exported sites.
  - ARCH-SCHED: the schedule domain.
  - APP-CONSIST: app mode, plugins, panels, schemas and i18n.
  - DEAD-HYG: dead code, hygiene and dependencies.
  - TEST-REGR: tests, CI and contract regressions.
- **Lane reports:** full per-finding evidence is in `.context/audit-2026-10-31/<LANE>.md` (local, gitignored).
  The shared brief is `.context/audit-2026-10-31/PROMPT.md`.
- **Baseline at HEAD:**
  - `typecheck`, `eslint` (0/0) and `graph:check` are green.
  - Full suite: 432 files, 6428 passed, 1 skipped.
  - Line coverage is **85.09% against an 85% floor**.
  - npm audit: 8 low/moderate, all bounded or excepted.

## Verdict

**The codebase got bigger faster than it got consistent.** The fundamentals held:
- No new critical issues.
- Every contract from the earlier audits still passes: timeouts, `withR2Slot`, escaping, path containment, module
  boundaries, `.js` imports, the export manifest, migration uniqueness, and the collab nav guard.
- New code is lint-clean, with no `any`, `@ts-ignore` or TODOs.
- The new app-backend database has strict RLS and grants, and its tests run on every PR.
- The schedule layout has one pure domain model and one shared canvas painter.

The debt is in **duplication, hand-kept mirrors and oversized files**:

| Evolution signal | Before (base) | Now / new code |
|---|---|---|
| Prod files > 500 lines | 18 | **31** (7 brand-new: ScheduleSection 959, schedule-poster 916, ManageApp 811, SchedulePanel 693, schedule.ts 624, app-backend-group 561, NotificationsPanel 523) |
| `express-server.mjs` (untyped template shipped in every export) | 284 lines | **875 lines**, ~465 of them executed by no test |
| Test LOC per prod LOC | 0.95 | **0.62** for added code |
| Coverage headroom over floor | ~3.9 pts | **18 lines** |
| Swallowed-error sites per kLOC | 0.71 | **1.90** (all commented best-effort, but no logging on push dispatch failure) |
| Inline timeout literals per kLOC | 0.28 | **0.87** |
| Size-limit budget | 751 KB | **862 KB** (+15%, raised 16× in 3 weeks to ~1 KB headroom) |
| Copies of `escapeHtml` | 4 | **7** |
| GoTrue REST clients | 0 | **2** (copy-adapted) |

The main structural risk is that **contracts live in comments and hand-written mirrors, not in code**. The plugin
gating is re-implemented 8+ times across the client, export and editor. App identity is resolved 3 different ways.
Schedule presentation rules are copied between the app and the poster, and the copies already disagree. The
admin-only field list is guarded only at the collab layer.

## HIGH findings (fix first)

| ID | Area | Finding | Verified |
|---|---|---|---|
| **H1** = SEC-APP-1 | Push (exported `server.js`) | `webpush.sendNotification` has no `timeout`. An anonymous attendee can register a push endpoint that never answers, because the DB only checks `like 'https://%'`. One hung send keeps `dispatchPending` pending forever, which blocks **every later announcement on that festival until restart**. The editor shows "Sending…" indefinitely. The same hole is a blind SSRF: the server POSTs to any https URL. | ✔ `express-server.mjs:547,626-633` |
| **H2** = SEC-PUB-1 | Authz | Admin-only page settings (`app_mode`, plugin switches, `app_backend_url`/`anon_key`) are enforced only by the collab Y.Doc observer. Owners and editor-collaborators can still `UPDATE page_settings` through PostgREST: the RLS policy is `FOR ALL`, with no trigger and no revoke. On publish the unchanged Y.Doc digest skips the save, so the export bakes the non-admin's values. That could point attendees at a foreign backend. | ✔ `20260524000000…sql:31-32`, no trigger/revoke |
| **H3** = ARCH-SCHED-1 | Schedule (user-facing) | `SectionRenderer` copies schedule fields one by one and omits `export_logo`, so the visitor's share image on published sites never shows the export logo shipped in #593. The test passes only because it bypasses `SectionRenderer`. | ✔ `SectionRenderer.tsx:445-458` |

## MEDIUM findings (deduplicated across lanes)

**Security / privacy**
- **SEC-APP-2:** "Send now" and "Clean" POST the organizer's festival access token (about 1 h of read/write on attendee
  data) to the origin of `canonical_url`, which any page editor can change, and `http:` is allowed.
- **SEC-APP-3** (PLAUSIBLE): organizer identity depends on unchecked Supabase auth settings. With confirm-email off,
  a pre-registered address becomes an organizer. Fix: require OTP `amr` in `is_app_organizer()` and add a health check.
- **SEC-APP-4:** no push payload size cap (body ≤ 4000 chars can exceed the 4 KB Web Push limit). Our own network
  errors also bump `failed_count`, so two long announcements make everyone look "stale" and the UI suggests "Clean",
  which deletes them all.
- **SEC-APP-5:** after VAPID key regeneration, old subscriptions silently re-register and reset `failed_count`, so
  they are never pruned.
- **SEC-APP-6:** `profile_public` defaults to `true`, so attendee names become public at the wristband URL without
  consent. **Owner decision.**
- **SEC-PUB-2:** `POST /api/v1/live-scores` uses `z.record` with the 200-key cap applied after validation. One 8 MB
  body measured about 540 MB of heap and a 30 MB error response. It doesn't use the bounded idiom from `forms.ts`
  (#566).
- **SEC-PUB-3** = SEC-APP-14: the service-worker "same-origin" notification URL check is a prefix match. `//evil`,
  `/\evil` and `https://<origin>.evil` all pass, and the DB CHECK accepts `/\host`.
- **SEC-PUB-4:** the Cloudflare purge `fetch` has no timeout and now runs on every publish (self-heal), which breaks
  the outbound-timeout contract.
- **SEC-PUB-5:** the admin-field guard fails open on unknown Y.Doc origin shapes, so a Hocuspocus upgrade could
  silently disable it.

**Correctness (user-visible)**
- **ARCH-SCHED-2:** day selection reads `new Date()` during hydration, causing a hydration mismatch and re-render on
  every festival day after the first.
- **APP-CONSIST-1** = SEC-APP-7 = ARCH-SCHED-12: `app_timezone` has no reader, and nothing implements bookmark
  reminders. The `bookmarks`, `reminders_sent` and `live_scores*` tables are unused. The UI copy (en/es) promises
  "reminders 10 minutes before" and an inbox. **Owner decision: build it or reword it.**
- **APP-CONSIST-4:** a backend-bound plugin switch that is on can't be switched off once the backend config becomes
  invalid.
- **APP-CONSIST-5:** editing `page_subtitle` while working in a non-default language overwrites the default-language
  text, because it doesn't go through the translation-aware `setContentField`.
- **ARCH-SCHED-5:** the poster has no start-label gap, so back-to-back cards in the same room touch (0 px).
- **SEC-APP-8:** the organizer client is memoized on `page`, so every keystroke in the wristband-address field (saved
  while typing since #609) refetches announcements and stats.

**Structure / consistency**
- **APP-CONSIST-2:** plugin gating is hand-mirrored 8+ times (`webapp-generator`, `pwa-assets`, `scaffold`,
  `NotificationsPanel`, `app-config`, `admin-only-fields`). `defaultOn` and `needsBackend` are not honoured
  uniformly, and the server mirrors have no parity test.
- **APP-CONSIST-3:** app identity (name, short name, theme) is resolved 3 times with different rules. For example the
  manifest `short_name` is "Bachata Beyo" while the iOS title is the full name.
- **ARCH-SCHED-3/4:** there are four schedule normalization entry points, which is how H3 happened. About 30 lines of
  presentation rules (misaligned/own-time, end-gap cap ×3, track headers, fallback colour) are copied between the app
  and the poster, and they diverge.
- **ARCH-SCHED-9:** three god modules: ScheduleSection (958 lines, 7 components), SchedulePanel (a 600-line
  function) and schedule-poster (915).
- **DEAD-HYG-2/3/4:** 7 `escapeHtml` copies; two copy-adapted GoTrue clients (`attendee-api` and `organizer-api`);
  9+ hand-rolled `localStorage` guards next to the unused export-safe `src/lib/storage.ts`.
- **ARCH-SCHED-7** = APP-CONSIST-7 = SEC-APP-19: public-chrome i18n is half done. About 60 English-only strings in
  the schedule, scoreboard, app header and `/manage`, including text burned into the share images.
- **ARCH-SCHED-8:** the hand-built filter dropdown and day tabs lack keyboard/ARIA support, while the accessible
  `ui/select` is already used on public pages.
- **APP-CONSIST-6:** the app-only rule is applied unevenly at render time. `teams` is render-gated; `schedule`,
  `session_list` and `page_menu` are not. **Owner decision.**
- **APP-CONSIST-8:** the editor-only `wristband-print.ts` sits in `src/lib/public/`, so `uqr` ships in every export.

**Tests / CI / observability / docs**
- **TEST-REGR-1:** the coverage floor margin is 18 lines, and it is enforced only post-merge, so the next ordinary PR
  can turn `main` red.
- **TEST-REGR-2:** ~465 lines of `express-server.mjs` (`/:wristbandId` precedence, the profile limiter, live-scores
  204/404, push CORS, the organizer gate, cache headers) are checked only with `toContain` string matches.
- **TEST-REGR-3/4:** `schedule-canvas.ts` is at 26% coverage (the font-load race behind the iPhone fix #585).
  `attendee-api` 401-retry and refresh are untested.
- **SEC-APP-9** = TEST-REGR-8: the PR `database-security` job tests the committed `setup.sql` but never checks it
  matches the migrations. `build-app-setup-sql.mjs --check` exists and is wired nowhere.
- **DEAD-HYG-6:** scheduled push dispatch failures are swallowed with `.catch(function(){})` and never logged.
- **DEAD-HYG-1:** `jszip` is a prod dependency with zero importers.
- **DEAD-HYG-5** = APP-CONSIST-9: AGENTS.md has no app-mode/plugin section. The 6-link recipe points at the wrong
  panel and says "3 shared modules" while eslint allows 9. The mirror contracts are undocumented.

LOW/INFO items (about 45) are in the lane reports. Notable ones:
- SEC-APP-10: `?ntitle=&nbody=` lets anyone show a fake announcement popup.
- SEC-APP-12: the unauthenticated health endpoint reveals the RLS/secret state.
- SEC-APP-13: editor logout leaves the organizer refresh token in localStorage.
- SEC-APP-16 = TEST-REGR/APP notes: `app_wristband_url`, which is printed permanently on wristbands, is not admin-only.
- SEC-PUB-8: self-heal re-enqueues permanently-skipped images on every publish.
- SEC-PUB-10 = ARCH-SCHED-19: the `poster-layout` repair splices array items in ascending order.
- DEAD-HYG-11 = SEC-APP-20: the `supabase-app/README.md` lists a nonexistent `0004_push_stats.sql`.
- DEAD-HYG-14 = TEST-REGR-9: the size-limit is a ratchet with no entry-chunk budget.

## What is good (keep doing it)

- **Persistence chain:** all ~30 new page fields pass schema → adapter registry → roundtrip, and generic registry
  tests guard both directions.
- **Section types:** zod and SQL enum parity hold for `schedule`, `teams`, `session_list` and `page_menu`.
- **App-backend SQL:** RLS on every table, default grants revoked plus column grants, and pinned `search_path`.
  `rls.sql` runs on PRs, and `setup.sql` is applied twice to prove idempotency.
- **Secrets:** the service key never enters the editor, Y.Doc, export, logs or Sentry, and the VAPID private key is
  shown once.
- **Contract tests:** `app-plugins.test.ts` (plugins ↔ admin-only ↔ adapter), `app-setup-sql.test.ts` and the
  wristband TS ↔ server mirror.
- **Clean subsystems:** a single `track()` bus with no GTM, and the editor-chrome kit used in new panels.
- **Feature exemplars:** the form "submit another" (#597) and blog CTA (#559) chains are complete end to end.

## Improvement plan

Rule for every PR below: **no behaviour change unless the item is a security fix or a listed defect.** Each PR states
how equivalence is proven (snapshot or byte-compare, targeted tests). Batches are ordered so the cheap, risk-reducing
ones land first.

### Wave 0 — security and user-visible defects (before building more)

| PR | Content | Verify |
|---|---|---|
| **0.1 Push hardening** (H1) | Per-send `timeout` plus an overall dispatch deadline; push-service host allowlist (schema 6 migration plus a client-side check); classify failures (only 404/410 or remote 4xx count toward `failed_count`); payload byte cap with truncation; re-subscribe when the VAPID key changes (SEC-APP-5); `new URL(u, origin).origin` check in the SW (SEC-PUB-3); log failed dispatch passes (DEAD-HYG-6); drop or sign the `?ntitle` popup (SEC-APP-10) | `app-push.test.ts`: hanging send, oversized body, 500 vs 410; `pwa-assets.test.ts`: `//`, `/\`, origin-prefix; `rls.sql` endpoint allowlist |
| **0.2 Admin-only settings in the DB** (H2) | `page_settings` BEFORE INSERT/UPDATE trigger rejecting changes to admin-only keys when `auth.uid()` is not admin (modelled on `protect_advanced_fields`), with the key list sourced from `ADMIN_ONLY_PAGE_FIELDS` plus a parity test; fail-closed origin allowlist in `admin-only-fields.ts` (SEC-PUB-5); refresh `isAdmin` on reauthorize (SEC-PUB-6); bind "Send now"/"Clean" to an https origin derived from the backend config, not `canonical_url` (SEC-APP-2) | `supabase/tests`: owner/editor rejected, admin and service_role pass; a real-Hocuspocus test |
| **0.3 Server bounds** | Bounded `z.record` in live-scores (SEC-PUB-2); CF purge `AbortSignal.timeout` plus truncated log (SEC-PUB-4); live-scores poll timeout (ARCH-SCHED-20); narrow `competition_logo` select (SEC-PUB-9) | `live-scores.test.ts` (201 keys, flood of invalid values); `r2-media-extended.test.ts` hanging fetch |
| **0.4 Schedule defects** | Pass `export_logo` (H3); start on `days[0]` and switch to today after mount (ARCH-SCHED-2); poster label gap (ARCH-SCHED-5); bookmark count of live sessions only | New `SectionRenderer` export-field test; SSR → hydrate test; "no touching cards" poster test; Bachata Beyond fixture golden |
| **0.5 Editor defects** | Unlockable checked plugin switch (APP-CONSIST-4); translation-aware subtitle (APP-CONSIST-5); `failed` i18n fragment (APP-CONSIST-13); memo organizer client on URL/key strings (SEC-APP-8); `TimeZoneField` label | Existing panel tests plus a new case per fix |
| **0.6 CI guard + coverage headroom** | `build-app-setup-sql.mjs --check` in the PR `database-security` job (SEC-APP-9); tests for `attendee-api` refresh/401, `schedule-canvas` font race and `paintOp`, `PageMenuEditor`/`TeamsEditor`, `liveScoresLimiter`, SQL ↔ TS wristband regex; fix the stale floor comment | One `test:coverage` run ≥ 86% |

**Owner decisions (2026-10-31):**
1. **`profile_public` defaults to false (SEC-APP-6).** A profile is public only when the attendee makes it public.
   The attendee opt-in (with attendee log-in) is a later stage. Until then the default is private, and the
   organizer's add/create paths must not make profiles public by default.
2. **Reminders (APP-CONSIST-1): build the feature.** Bookmarked-session reminders by push, scheduled in
   `app_timezone`, as its own PR after 0.1.
3. **App-only rendering (APP-CONSIST-6): hide all four.** `schedule`, `teams`, `session_list` and `page_menu` don't
   render when app mode is off. Support on normal pages may come later.
4. **`app_wristband_url` stays editable by non-admins (SEC-APP-16).** It is also the public-profile URL. Document
   this; no change.
5. **`clone_page` clears `app_backend_*` (SEC-PUB-14).** Backend URL, anon key and push public key are cleared on
   clone.
6. Still open: Turnstile on anonymous sign-in and a separate OTP sender (SEC-APP-15/21).

### Wave 1 — one source of truth per concept (behaviour-preserving refactors)

| PR | Content | Equivalence proof |
|---|---|---|
| **1.1 Plugin contract** | Move the registry to pure `server/shared/app-plugins.ts` with `resolveAppPlugins(page, {backendOk, pushKeyOk}) → {switch, enabled, ready}`. Generate `SETTINGS_JSONB_FIELDS`, `ADMIN_ONLY_PAGE_FIELDS` and the schema booleans from it. Replace the 8+ mirrors. Section types declare `plugin` only. | Byte-identical generated `server.js`, `sw.js`, `index.html` and manifest over {app on/off} × {each plugin} × {backend ok/bad} |
| **1.2 App identity** | One `resolveAppIdentity()` used by `app-config`, `pwa-assets` and the scaffold head | 3-way parity test first; any output change is an explicit decision (iOS title) |
| **1.3 Schedule model boundary** | `scheduleFromContent()` as the only normalizer (4 call sites); pure `planScheduleDay()` consumed by both the app grid and the poster; memoize at the boundary | Unchanged `data-schedule-*` attributes and poster op tests; Bachata Beyond golden |
| **1.4 Shared helpers** | `src/lib/public/html-escape.ts` (replaces 7 copies); raw-string helpers in `storage.ts` (replaces 9 guards); `app-backend-client.ts` under the two API facades; named timeout constants; `JSON_BODY_LIMIT` actually used | Characterization tests for refresh/expiry first; existing `organizer-api`, `attendee-api`, `app-push`, `wristband-print` and `scaffold` tests |
| **1.5 Export boundary** | Move `wristband-print.ts` to `src/lib/editor/` and drop `uqr` from `export-package`; move `appBackendFromPage`; narrow the eslint public-zone `@shared/*` allowlist to what `sharedRegistryFiles` ships | Export collector test; local `export:local` of an app fixture with and without wristbands |

### Wave 2 — make the big files small and testable

| PR | Content | Proof |
|---|---|---|
| **2.1 `express-server.mjs` runtime harness** | Boot the template with placeholders substituted and a temp `dist/`; real-request tests replace the `toContain` checks (`/:wristbandId` precedence, limiter eviction, live-scores, push CORS/organizer gate, no-cache headers) | Hand-mutation: removing `existsSync` precedence or `no-cache` must fail a test |
| **2.2 Split the template** | Move the marker blocks (live scores, push, app-backend health, wristband profile) into separate template modules assembled by `scaffold.ts`, typechecked via JSDoc `// @ts-check` | 2.1 harness green; byte-identical assembled output |
| **2.3 Split god components** | ScheduleSection: filter bar, card, dialog, grid, my-schedule, legend/header hooks. SchedulePanel: one component per group plus `useScheduleList`. schedule-poster: model / layout / render, caching block plans. ManageApp: screens plus a session hook. | Tests change only import paths; axe tests; size-limit |

### Wave 3 — public i18n and accessibility

- Add `schedule*`, `scoreboard*`, `appHeader*` and `manage*` keys to `ui-strings` (en/es/ca at minimum) and thread
  `usePublicLanguageCode()` through them.
- Use locale-aware dates and titles in the share and poster images.
- Map Postgres errors to friendly `/manage` messages.
- Use the `ui/select` filter, add day-tab keyboard support and include room/level/category in card labels.
- **Verify:** Spanish render tests, unchanged English snapshots, axe, a keyboard test.

### Wave 4 — hygiene, tooling and docs (cheap, can run in parallel with any wave)

- **Dependencies and knip:** remove `jszip`; add pinned `esbuild` and `@hocuspocus/common` devDependencies. Commit the
  `knip.json` proposed in `DEAD-HYG.md` (entries for the worker/collab/scripts/railway, the yjs runtime alias, the dev
  harnesses) and run it in the main-push job.
- **Dead code:**
  - Delete the schedule-share barrel and aliases (`SDC_LOGO`, `readStoryTheme`), `toggle-group.tsx`, the dead
    `constants/defaults.ts`/`limits.ts` exports, `dayRows` and the `ManageApp` default export.
  - Archive the applied `scripts/migrate-*.mjs` under `scripts/archive/<yyyy-mm>-<name>/`. Policy: the PR that applies
    a one-off moves it there.
- **Size-limit:** split into an entry-chunk budget (startup) and a total budget with a real margin; track `zod/mini`.
- **AGENTS.md:**
  - Add "Add an app plugin" and "Mirror contracts" sections (plugin registry ↔ admin-only ↔ export,
    `express-server.mjs` marker blocks, wristband id mirror, `supabase-app` schema bump: migration → `setup.sql` →
    `EXPECTED_APP_SCHEMA_VERSION` → `rls.sql`).
  - Fix the 6-link recipe (panel locations, 9 `@shared` modules) and list `/dev/manage`, `?notifications=1` and
    `?pagemenu=`.
  - Teach `new-section` Next steps about the SQL enum, `section-enums.ts`, `appModeOnly`/`plugin` and both parity
    tests.
- **Other docs:** fix the `supabase-app/README.md` table; add app-mode terms to `docs/GLOSSARY.md`.
- **Editor chrome:** a `PanelNote` component using `--chrome-help-size` in place of 28 hard-coded `text-[11px]`
  helpers; move the `DevEditorPreview` fake backend to `src/dev/`.
- **Open question:** retire the Immer store path now that `VITE_YJS_EDITOR` is on everywhere (DEAD-HYG-15).

### Guardrails so this stays consistent

1. **Every hand mirror gets a parity test** or disappears. This applies to the plugin flags, app identity, blog order,
   and the wristband regex in SQL ↔ TS.
2. **PR-time cheap guards:** `setup.sql --check`, export import resolution, section-type SQL parity and plugin parity
   join the PR `checks`/`database-security` jobs. These are seconds-long, deterministic, and consistent with the
   accepted "no full suite on PRs" policy.
3. **Coverage floor with real headroom:** re-baseline after Wave 0.6, and require new `src/lib/**` modules to ship
   with a dedicated test.
4. **New public strings go through `ui-strings`.** Add a lint or test that flags JSX text literals in
   `src/components/public/**`.
5. **Outbound calls:** a shared `fetchWithTimeout` and named timeout constants; no bare `fetch` in server/template
   code.
6. **File size:** a soft lint warning above 500 lines for new files, with a split plan in the PR description.
