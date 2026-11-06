# Re-audit round 5 — 2026-11-06 (after Wave 7, the leftovers and festival schema 13)

- **Commit:** `af243b0d` (main), after #666–#680:
  - Wave 7 (#666–#671);
  - the leftovers: L1 #673, L2 #672 and L3 #680 (festival schema 13);
  - #674 (Instagram poster export removed) and #675 (team glow always on);
  - the Actions major bumps (#676–#679).
- **Method:** six blind lanes in the same areas as rounds [1](2026-10-31-quality-audit.md),
  [2](2026-11-01-reaudit.md), [3](2026-11-02-reaudit.md) and [4](2026-11-06-reaudit.md). The lanes were weighted
  toward #666–#680 and given a specific check that the removals left nothing dangling. Lane reports are in
  `.context/reaudit-2026-11-06-r5/<LANE>.md` (local). Every MED was re-verified in code by the orchestrator.
- **Tooling:**
  - Green: typecheck, ESLint, knip, `knip:prod`, `graph:check`, `i18n:check`, `audit:security` and the `setup.sql`
    check.
  - `npm audit` (prod): 4 low (deepmerge via resend).
  - Full suite: 515 files, 7,646 tests, 1 flaky retry (`cloudflare-origin.test.ts` under load, 3/3 alone).
  - Coverage: 91.45% lines and 82.93% branches (floors 89 and 80). New executable lines since round 4 are 92.3%
    covered.
  - `test:db:security` passed on a disposable Postgres 17: RLS, re-run, partial re-run, and every upgrade 5…12 → 13.
  - All 12 regression contracts PASS, and the four Action SHA pins match their tags.

## Verdict

**No CRIT or HIGH, for the second round in a row.** The removals (#668, #673, #674, #675) left no dangling
callers, schema fields, locale keys, routes or dependencies. What they left behind is **prose**: comments, README,
one AGENTS.md sentence and about 14 graph prompts. The hash-only `graph:check` cannot catch stale prompt text.

The MEDIUM findings are small and independent. Most are one-file fixes.

| Lane | R1 | R2 | R3 | R4 | **R5** |
|---|---|---|---|---|---|
| SEC-APP (festival backend) | 1 HIGH | B+ | B+ | B | **B+** (SQL + tests A-) |
| SEC-PUB (servers/export) | 1 HIGH | B+ | B+ | B+ | **A-** |
| ARCH-SCHED | 1 HIGH | B+ | B | B | **B+** (model + reminder parity A-) |
| APP-CONSIST | — | B+ | B+ | B+ | **B+** (new code A-, removal tidy-up C) |
| DEAD-HYG | — | B | B+ | B+ | **B+** (dead code A-, docs currency C+) |
| TEST-REGR | — | B+ | A- | A- / A | **A- / A** |
| Confirmed CRIT/HIGH | 3 | 0 | 3 | 0 | **0** |
| Coverage (lines) | 85.09% | 85.93% | 86.07% | 91.43% | **91.45%** |

## MEDIUM findings

**A. Identity and tokens (festival app).**
- **SEC-APP-1 (CONFIRMED):** attendee sign-in can store an organizer token in localStorage.
  - Accounts sign-in verifies by email code (`amr` otp), so an organizer who signs in to the attendee app with
    their organizer email gets a full organizer session.
  - `adopt()` stores it in localStorage on the app origin (`attendee-account.ts:280`), where a co-editor's Script
    block can read it.
  - This reopens what the in-memory `/manage` session (#666) closed. The organizer's own code email carries the
    attendee link when Accounts is on.
  - Fix: after verify, ask `is_app_organizer`. If true, revoke the session and refuse it ("use another email").
- **ARCH-SCHED-1 (PLAUSIBLE):** a bookmark merge in one tab can undo a sign-out in another.
  - The pinned client's `session` getter (`attendee-api.ts:548`) does not re-read storage, so a merge that resumes
    after a sign-out in the other tab can write the account's bookmarks and baseline back to the shared phone.
    This happens when the other tab's storage event arrives late.
  - Fix: call `adoptStored()` in the getter and after each pinned request; add a late-storage-event test.
- **LOW items in the same area:**
  - `createOrganizerApi` defaults to the persistent store, so a new caller would fail open (SEC-APP-5 / TEST-REGR-5).
  - The `#sdc-login` fragment is stripped only inside the lazy chunk, after the PostHog snippet has recorded the URL
    (SEC-APP-3).

**B. Live scores.**
- **SEC-APP-2 (CONFIRMED in code, race):** `server.js` reads `live_scores_meta` and `live_scores` in two parallel
  requests (`live-scores.mjs:52`).
  - A publish committing between them pairs the new time with old points.
  - Phones refuse later copies with the same time, so stale points stick until the next publish.
  - Fix: a one-statement snapshot read, or a meta–rows–meta re-check.
- **LOW items in the same area:**
  - The CDN copy is written even when the project refuses (SEC-APP-6 / TEST-REGR-4).
  - Out-of-bound entries are silently dropped and then deleted by the publish (ARCH-SCHED-7).

**C. Exported and editor surface.**
- **SEC-PUB-1 (CONFIRMED):** `color_nav_hover` is any string (`src/schemas/page.ts:11`) and lands raw in a global
  `<style>` rule (`NavigationHeader.tsx:632`), bypassing the shared `toCssColor`.
  - A non-admin collaborator can inject CSS on the exported site and on the editor origin (overlays, IP beacons).
  - Fix: sanitize, or pass it as a custom property through a style object.

**D. App chrome.**
- **APP-CONSIST-1 (CONFIRMED by probe):** schedule Session/Share/Tutorial dialogs use `ui/dialog` at `z-50`, below
  the in-app banners (`APP_Z` 55/58).
  - A banner draws over an open dialog while Base UI has made it inert and hidden it from screen readers.
  - Fix: pass `APP_Z.dialog`, or move these dialogs onto `AppDialog`.
- **APP-CONSIST-2 (CONFIRMED by probe):** the early-captured `window.__sdcInstallPrompt` is never cleared.
  - After an accepted install, moving to a sub page shows the banner again. A second tap calls `prompt()` twice and
    throws an unhandled rejection.
  - Fix: clear the global when consumed, use try/catch, and mark the app installed.

**E. Removal tidy-up and guards.**
- **APP-CONSIST-3:** the status bar still advertises "⌘S Save", which has done nothing since #673.
- **APP-CONSIST-4 / DEAD-HYG-4:** about 14 graph prompts stamped "verified" still describe removed machinery.
  - Examples: `saveStatus`, `savePage`, `BackupRecoveryDialog`, "flag-off" builds, `teamGlow`.
  - Fix: re-verify them, and add a removed-vocabulary denylist to `graph:check`.
- **DEAD-HYG-1 / TEST-REGR-1:** the `limiterKey` /64 mirror (`core.mjs`) and the `isMissingValue` mirror
  (`forms.mjs`) have tests but are not on the PR drift list.
  - The meta-guard only matches file names containing "parity", so a one-sided edit fails only after merge.
  - Seven tested mirrors are missing from the AGENTS.md table.
- **DEAD-HYG-5:** two `@internal` tags give a false reason. `remapReferences` and `isExternalUrl` are
  production-dead; the scripts they cite don't import them. One tag broke a JSDoc.
- **ARCH-SCHED-2:** the editor tells organizers bookmarks stay "on their device only", which is false with reminders
  or Accounts.

LOW and INFO items (about 70) are in the lane reports. Notable among them:
- id-less schedule items get random UUIDs on editor load (ARCH-SCHED-8);
- offset paging of push subscriptions (SEC-APP-4);
- upstream bodies read whole before the 1 MiB cut (SEC-PUB-3);
- unsandboxed author iframes on the editor origin (SEC-PUB-2);
- the collab limiter refuses new keys at 10,000 before auth (SEC-PUB-4);
- the `pageData` denylist (SEC-PUB-6);
- the lazy-chrome chunk has no local error boundary (TEST-REGR-6);
- five base64url copies (DEAD-HYG-9).

## Wave 8 plan (proposed; awaiting owner go)

1. **8.1 Identity (A).**
   - Refuse organizer sessions in attendee sign-in (SEC-APP-1).
   - Cross-tab `adoptStored` in the pinned getter (ARCH-SCHED-1, with -6).
   - Memory as the default organizer store (SEC-APP-5).
   - Strip `#sdc-login` in an inline head script (SEC-APP-3).
   - README wording on password sessions and keeping "Secure email change" on (SEC-APP-7).
2. **8.2 Live scores (B).**
   - Snapshot-consistent server read (SEC-APP-2).
   - CDN written only after the project accepts (SEC-APP-6).
   - Refuse out-of-bound entries (ARCH-SCHED-7).
   - Streamed, capped upstream reads in `server.js` (SEC-PUB-3).
   - Keyset push paging (SEC-APP-4).
3. **8.3 Surface (C, D).**
   - Sanitize `color_nav_hover` (SEC-PUB-1).
   - Dialog layer (APP-CONSIST-1).
   - Install banner (APP-CONSIST-2).
   - Lazy-chrome error boundary (TEST-REGR-6).
   - Sandbox author iframes when scripts are inert (SEC-PUB-2).
4. **8.4 Guards and docs (E).**
   - Drift list and meta-guard (DEAD-HYG-1).
   - AGENTS table rows.
   - Graph prompt re-verify plus the vocabulary denylist.
   - Comment, README and AGENTS sweep.
   - `@internal` ledger fixes.
   - ⌘S hint.
   - Bookmark copy (ARCH-SCHED-2).
   - Upgrade-test wiring check (TEST-REGR-7).
5. **8.5 Polish (optional).**
   - Legacy schedule ids (ARCH-SCHED-8).
   - Base64url, record, uuid and deadline dedupe.
   - Collab limiter eviction (SEC-PUB-4).
   - `pageData` allowlist (SEC-PUB-6).
   - PWA icon pixel limit.
   - Accessibility LOWs.
