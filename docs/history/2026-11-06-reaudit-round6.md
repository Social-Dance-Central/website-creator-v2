# Re-audit round 6 — 2026-11-06 (final round, after Wave 8 and the owner PRs #685–#694)

- **Commit:** `5233c58b` (main), after Wave 8 (#682–#684, #687, #691, #692) and the owner PRs #685, #686, #688,
  #689 and #690, plus #693/#694 (Node 24.22.1).
- **Method:** six blind lanes in the same areas as rounds 1–5. Each lane had a specific mandate: verify every Wave 8
  fix and look for regressions. Lane reports are in `.context/reaudit-2026-11-06-r6/<LANE>.md` (local). Every MED
  was re-verified in code by the orchestrator.
- **Tooling:** GitHub Actions are blocked by billing, so the full CI gate ran locally.
  - Green: typecheck, ESLint, knip, `knip:prod`, `graph:check` (with the removed-vocabulary guard), `i18n:check`,
    `audit:security`, the `setup.sql` check, build, `size` and `size:export`.
  - Full suite: 528 files, 7,800 tests, 0 flaky retries.
  - Coverage: 91.69% lines and 83.12% branches.
  - `test:db:security` passed on a disposable Postgres 17.
  - All 14 regression contracts PASS. A 17-mutant check on Wave 8 caught all but two guards.

## Verdict

**No CRIT or HIGH for the third round running.** The Wave 8 fixes are correct and caused no regression:
- the `pageData` allowlist drops nothing public code reads (210 of 211 field mutants caught);
- the iframe sandbox breaks no common embed;
- the fail-closed organizer check keeps the device's identity;
- positional ids equal what the app already derived.

The new MEDIUMs fall into three kinds:
- **edges of Wave 8 fixes:** the organizer check runs at sign-in only; the iframe sandbox does not cover same-origin
  frames; the id backfill does not run on imports; the blog bundle skips the allowlist; the seqlock compare is
  untested;
- **three owner feature PRs** that break outside their tested paths (#686, #688, #690);
- **guards and docs** that are narrower than they claim.

| Lane | R4 | R5 | **R6** |
|---|---|---|---|
| SEC-APP | B | B+ | **A-** |
| SEC-PUB | B+ | A- | **B+** (editor-origin framing) |
| ARCH-SCHED | B | B+ | **B+** |
| APP-CONSIST | B+ | B+ | **B** (owner PRs #686/#688/#690) |
| DEAD-HYG | B+ | B+ | **B+** (code A-, docs and guards B-) |
| TEST-REGR | A- / A | A- / A | **A- / A** |
| Confirmed CRIT/HIGH | 0 | 0 | **0** |
| Coverage (lines) | 91.43% | 91.45% | **91.69%** |

## MEDIUM findings

**A. Identity and the editor origin.**
- **SEC-APP-1:** `is_app_organizer` is checked only at sign-in (`attendee-account.ts` `verify`).
  - An attendee whose address is later listed in `app_organizers` keeps a stored code session.
  - That session becomes a full organizer token in localStorage on the app origin.
  - Fix: re-check on load and after each refresh; if the session is an organizer's, revoke it and sign the device out.
- **SEC-PUB-1 (gap CONFIRMED, chain PLAUSIBLE):** the editor-origin iframe sandbox keeps
  `allow-scripts allow-same-origin` for a frame pointing at the editor itself.
  - `isAllowedIframeSrc` accepts any https URL.
  - helmet allows same-origin framing.
  - The editor's Supabase client uses the default implicit flow and reads `#access_token` from the URL.
  - So an HTML block can swap the session of whoever opens the preview, and the same setup allows clickjacking.
  - Fix: drop same-origin iframes and send `X-Frame-Options: DENY` on the editor.
- **SEC-PUB-2 (PLAUSIBLE):** the collab pre-auth `/api/session` and `/api/flush` limits are keyed on `X-Real-IP`,
  which the same file says is the shared Cloudflare edge IP. One client could make every editor get 429.

**B. Data and the export.**
- **ARCH-SCHED-1:** the positional-id backfill runs only on room hydration and migration.
  - Section and full-page imports write id-less schedule items straight into the live Y.Doc.
  - Later edits then shift ids that visitors have bookmarked.
  - Days with no id also break "Add session" in the editor.
- **ARCH-SCHED-2 (needs a read-only prod check):** rooms hydrated before #691 may hold random UUIDs for id-less
  items, which would orphan bookmarks on the next publish.
- **SEC-PUB-3:** `blog_posts` is exported with `select *`, bypassing the allowlist. `focus_keyword` and `page_id`
  ship in `blogData.ts`.
- **SEC-PUB-4 / DEAD-HYG-5:** Dependabot cannot see the exported Dockerfile, which is a template string, so every
  Node bump breaks main until a manual follow-up (#693 → #694).
- **DEAD-HYG-4:** the exported stale-chunk snippet reloads with no guard when sessionStorage throws, so a blocked
  storage plus a failing chunk can loop. The editor's version fails closed.
- **TEST-REGR-1:** deleting the seqlock compare (`after !== before`, `live-scores.mjs`) keeps the suite green.

**C. Owner feature PRs.**
- **APP-CONSIST-1 (#688):** "Database login" sits inside the switchable Notifications group. With Notifications off
  it cannot be clicked, yet wristband code lists say "log in first".
- **APP-CONSIST-2 (#690):** the footer offset is measured only on the footer's first render. A footer that appears
  later lets the banners cover the bell again.
- **APP-CONSIST-3 (#686):** the lazy footer links sheet has no error boundary, so a failed load (an offline
  installed app at the venue) blanks the page.

**D. App chrome.**
- **APP-CONSIST-4:** public chrome is still partly English: the dialog close label, the lightbox counter, "Choose
  file", the "Home" nav default, the language-switcher title, and the export's top-level error fallback.
- **APP-CONSIST-5:** the gallery lightbox uses `z-[9999]`, has no dialog role and no focus trap, and is portalled
  outside the themed root.

**E. Guards and docs.**
- **DEAD-HYG-1:** `publish-export-pipeline.md`, `recovery-and-release.md` and GLOSSARY still describe the explicit
  save and the editor flag.
- **DEAD-HYG-2:** the removed-vocabulary guard skips `docs/**`, exempts whole paragraphs on any "removed in #N", and
  matches identifiers only.
- **DEAD-HYG-3:** "verified" prompts name test files that no longer exist (the prompt's `Run:` command fails).

## Wave 9 plan (final wave)

1. **9.1 Identity + editor origin:**
   - SEC-APP-1, -2 (spent-code message), -5 (verify the link before signing out);
   - SEC-PUB-1, -5 (`target=_top`), -11 (sandbox flags).
2. **9.2 Server + export:**
   - SEC-PUB-2, -3;
   - Dockerfile as a real file Dependabot sees (SEC-PUB-4 / DEAD-HYG-5);
   - fail-closed stale-chunk snippet (DEAD-HYG-4);
   - seqlock test (TEST-REGR-1);
   - delete with a row-count check plus a benign delivery-log 409 (SEC-APP-3/-4);
   - image and body-read bounds (SEC-PUB-6..9);
   - limiter and client-IP parity (DEAD-HYG-6).
3. **9.3 Schedule:**
   - backfill on import, plus trim and dedupe of ids (ARCH-SCHED-1, -4);
   - editor time inputs for 24:30;
   - one shared points reader;
   - translated project errors;
   - accessibility LOWs.
4. **9.4 App chrome:**
   - APP-CONSIST-1..5 and the LOWs;
   - the localized export error fallback.
5. **9.5 Guards and docs (last):**
   - guard covers `docs/**`, a sentence-bound "removed in #N", and a path-existence check;
   - docs rewritten;
   - mirror-table cross-check;
   - dead scripts and symbols.
6. **Owner:** a read-only check for ARCH-SCHED-2, and GitHub billing.
