# Size budget history

`.size-limit.cjs` holds three kinds of budget for the **editor** bundle (see the comments there for what each measures); `.size-limit.export.cjs` budgets the **exported customer site** (see "Exported site budget" below):

- **Startup (entry) JS**: the entry chunk plus every chunk `dist/index.html` loads or preloads. This is the real first-load cost.
- **Total JS**: every `dist/assets/*.js` chunk, gzipped and summed. It also grows when a build splits shared code into more chunks, so it is a guard against unbounded growth rather than a startup measure.
- **CSS**: every `dist/assets/*.css`, gzipped.

The editor budget is measured once (`npm run size`). Until 2026-11-06 it was measured twice, with the `VITE_YJS_EDITOR` flag off and on; the flag and the Immer store behind it are gone, so only the former collaboration-enabled caps remained (startup 784 KB, total 956 KB until the lazy app chrome entry below: startup 769 KB, total 967 KB). Entries below that list two numbers (`+default / +collab`) are history: the second is the one that carries on. CI measures roughly 1.5 to 1.8 KB more than a local clean build (different gzip and chunk hashing), so check the CI number before choosing a cap.

## Policy

- Keep real headroom: the total budget sits about 5 KB above the CI measurement and the startup budget about 15 KB. A cap that leaves ~1 KB of room turns every unrelated PR red.
- Raise a cap only with an owner-visible reason (new feature, dependency upgrade) and add one line below, newest last. Do not add dated history comments to `.size-limit.cjs`.
- A budget that is exceeded by a lazy chunk (a panel behind a dynamic import) is not a startup regression: raise the total, not the startup budget.

## Ratchet log (total JS budget, default / collaboration build)

Moved here verbatim from `.size-limit.cjs` on 2026-11-01. Entries are `+default / +collab` unless a single number is given.

- +1 KB (default build, earlier): covers bounded auth/export safety code; the enabled build separately accounts for the Yjs/Hocuspocus runtime.
- +1 KB (enabled build, 2026-10-13): main had drifted to within ~0.3 KB of the cap; the analytics track() bus + per-site GA4 event-name settings (#560) tipped it over.
- +1 KB (enabled build, 2026-10-14): main sat ~0 KB under the cap; the spacing contract (#564: in-band dividers, boxed insets, --nav-offset anchor offset) tipped it over by 0.1 KB.
- +14 KB / +15 KB (2026-10-24): vite 8.1.3 -> 8.3.5 (security fix; rolldown 1.1 -> 1.2) splits shared code out of the entry chunk into more, smaller chunks. The entry chunk shrank ~28.6 KB gzipped, but per-chunk gzip overhead raises this summed total by ~13.5 KB with no new code shipped.
- +13 KB / +14 KB (2026-10-24): zod 3.25 -> 4.6 (GHSA-mrhx-c7xc-m3w5 fix). The chunk holding zod + src/schemas grew 12.9 -> 25.8 KB gzipped; zod 4 classic is that much bigger. Getting it back means moving client schemas to `zod/mini`.
- +3 KB / +3 KB (2026-10-28): page_menu section, app home-menu depth and the site-wide Page title group (+ their es/en editor strings) add ~2.9 / ~3.1 KB gzipped; main already sat within ~2.5 KB of both caps.
- +2 KB / +2 KB (2026-10-28): schedule artist photos (Artists group, half-body card crop, name/alias matching + es/en strings) tipped CI over by 0.6 KB; both caps sat within ~1 KB of main.
- +5 KB / +5 KB (2026-10-28): app-mode plugins — the plugin registry, Admin → Plugins group and the My schedule share-as-Instagram-story dialog (team picker) + canvas renderer (no new dependency) add ~4.8 / ~4.6 KB gzipped measured against main; main sat within ~1 KB of both caps.
- +2 KB / +2 KB (2026-10-28): Teams & scores "Publish scores" (button, publish hook, es/en strings) + the app scoreboard's live-scores polling hook tipped the enabled build over by 0.1 KB; the default build sat ~1.9 KB under its cap.
- +3 KB / +3 KB (2026-10-28): schedule bookmarks UX — header eye + edit-mode buttons via the generic header-actions slot, edit mode, Share on top and the first-visit tutorial. CI measured 790.99 / 827.16 KB gzipped against the 791 / 827 caps (local builds ~1.5-1.8 KB smaller).
- +6 KB / +6 KB (2026-10-28): schedule Instagram export (editor group, lazy day-poster layout/renderer chunk, shared canvas module chunk, es/en strings; no new dependency) — measured +6.1 / +6.0 KB gzipped over the schedule bookmarks PR (#578) (local 789.2 -> 795.3 / 825.7 -> 831.7; CI builds ~1.5-1.8 KB larger).
- +2 KB / +2 KB (2026-10-28): Install banner app plugin (phone-only install card, 5 ui-strings × 8 languages, early beforeinstallprompt capture); local default build 797.6 KB left too little room for CI's ~1.5-1.8 KB larger measurement.
- +4 KB / +4 KB (2026-10-29): schedule levels + Level/Category filter row (level badge, native-select filter pills, editor Levels group + session Level select, es/en strings) on top of the Instagram export rework (#588/#590). Local clean builds 801.05 / 837.64 KB; CI measured 802.86 KB against the 802 cap.
- +4 KB / +4 KB (2026-10-29, #593): staggered rows + continuous blocks in the app grid (block grouping, rise, start labels, export logo on the share image). Local clean build 803.32 KB; CI measured 842.10 KB against the 842 collab cap.
- +6 KB / +6 KB (2026-10-29): Instagram export layout config (zod schema + parser, Layout upload/template/remove UI in the panel, es/en strings). Local clean build 807.29 KB.
- +16 KB / +17 KB (2026-10-29): festival app backend (N1) — Admin → App backend group (setup steps, public connection fields, browser VAPID generation, Check setup checklist), Settings → App time zone picker, ~90 es/en strings, and the lazily-loaded setup.sql chunk (~4.2 KB) for "Copy setup SQL". Measured locally against its base: 801.05 -> 814.49 KB / 837.64 -> 851.13 KB (+13.4 / +13.5).
- +3 KB / +3 KB (2026-10-31): App backend "Organizer sign-in emails" (Resend SMTP copy rows, code-template copy buttons, es/en strings) plus #600/#602/#603 on top of N1. Local clean builds 830.01 / 866.74 KB; CI measures ~1.5-1.8 KB more, which would cross the 832 / 869 caps.
- +17 KB / +17 KB (2026-10-31): Notifications tab with the wristband code lists (lazy NotificationsPanel chunk: plugin switches, festival sign-in, QR address, batch generator; organizer client; CSV + print-sheet module; lazy `uqr` QR encoder chunk ~4 KB; ~60 es/en strings). Local clean builds 847.01 / 883.67 KB (CI ~1.5-1.8 KB more). The panel is its own chunk, so the editor's startup bundle does not carry it.
- +10 KB / +10 KB (2026-10-31): Notifications plugin v1 ported from the BCR app — attendee anonymous session + push subscription client, the push hook, prompt / bell / popup, 13 ui-strings × 8 languages, and the announcement composer in the Notifications tab (compose, schedule, history; es/en). Local clean builds after merging the wristband code lists: 857.87 / 894.71 KB (CI ~1.5-1.8 KB more).
- +2 KB / +2 KB (2026-11-01): Wave 0 editor fixes (#619: app-address confirmation for organizer token sends, translatable page subtitle, plural announcement results, es/en strings) on top of #616/#618. Local clean build 860.58 KB; CI measured 862.12 KB against the 862 KB cap.
- +3 KB / +3 KB (2026-11-01): Wave 0 push hardening (#613: allowlisted push endpoints in the subscribe path, key-mismatch resubscribe, id-only notification popup that loads the published announcement) on top of the other Wave 0 PRs. Local clean build 863 KB against the 864 KB cap; CI measures ~1.5 KB more.
- +2 KB / +2 KB (2026-11-01): session reminders (bookmark sync hook + attendee bookmark calls, Intl time-zone helpers in @shared/session-reminders, es/en strings) on top of #621. CI measured 867.36 KB against the 867 KB cap.
- +10 KB / +10 KB (2026-11-01): the notifications bell's outcome bubble is a Base UI anchored toast (Toast + its Floating UI positioner) instead of hand-placed CSS: +7.17 KB measured on a clean build of main (867.29 → 874.46 KB). With #624 merged in, the local clean build is 875.3 KB; CI measures ~1.5-1.8 KB more.
- +6 KB / +6 KB (2026-11-01, main #635): Wave 3a: the festival-app chrome in 8 languages (~90 ui-strings x 8, lazy chunks of ScheduleSection / Teams / SessionList and the shared ui-strings module), the Level/Category dropdowns on the shared ui/select (base-ui, already in the Form chunk but now also pulled by Schedule) and the day tabs. Local clean build 882.53 KB against the old 879 KB cap; CI measures ~1.5-1.8 KB more.
- Restructure (2026-11-01, audit Wave 4a): added the startup budget (703.86 / 740.64 KB before #635, cap +20 KB) and reset the totals to about +5 KB over the CI number (local clean builds 882.66 / 919.49 KB on top of #635; caps 890 / 927 KB, startup caps 732 / 769 KB, startup measured 710.41 / 747.24 KB).
- +3 KB / +3 KB (2026-11-02, Wave 6.1 #650): inert author-script note + sandboxed block preview (AuthorScriptsContext, InertAuthorScript, es/en strings) on top of Wave 5 and #651/#652. Local clean build 888.43 KB against the 890 KB cap; CI measures ~1.5-1.8 KB more. Startup unchanged at 714.78 / 732 KB.
- +12 KB / +12 KB (2026-11-05, app inbox PR A): the Notifications announcements inbox (Base UI popover anchored to the bell, push row, typed list), the unread badge + new-announcement banner, the in-app session-reminder fallback (the reminder plan moved to @shared/reminder-plan and now ships to the app too), push registration retries + sw.js pushsubscriptionchange, announcement types (@shared/announcement-kinds) and ~22 ui-strings x 8 languages. Measured against origin/main a3499f43 (#660) on clean local builds: total 889.40 -> 899.22 KB / 926.07 -> 935.87 KB (+9.8 / +9.8); startup 714.59 -> 723.36 / 751.25 -> 759.95 (+8.8 / +8.7, still under the unchanged 732 / 769 caps). Loading the inbox as its own chunk was measured and made both numbers larger, so it stays in the bundle. Caps 905 / 942 leave ~4 KB over CI's usual +1.5-1.8 KB.
- +15 KB / +14 KB total, +15 KB / +15 KB startup (2026-11-05, after the inbox #662 and live scores #663): Accounts plugin — optional attendee sign-in in the festival app (account client, account button + sign-in sheet, account bookmark merge, session switching in the attendee client and push hook, 38 ui-strings × 8 languages, Admin → App backend attendee sign-in steps, es/en editor strings). The public chrome is statically imported by the editor (PageChrome), so it lands in the startup bundle: measured against a clean build of main 26315aca, startup 724.89 -> 735.50 / 761.48 -> 771.88 KB and total 900.30 -> 912.64 / 936.90 -> 949.04 KB. Main's startup already sat ~5 KB under its cap at CI, so the startup cap also gets back some of the policy headroom. Loading the sheet lazily saved 0.9 KB of startup but added 1.7 KB to the total, so it stays static. CI measures ~1.5-1.8 KB more.
- Consolidation (2026-11-06, re-audit Wave 7 PR 7.3a, DEAD-HYG-4): removed the `VITE_YJS_EDITOR` flag, the Immer + Zundo editor store and the second CI build + `size:collab`. One set of caps, the old collaboration-enabled ones (startup 784 KB, total 956 KB). Clean local builds of origin/main cd198ac7: flag off 735.46 / 912.84 KB (startup / total), flag on 772.32 / 949.76 KB; after this PR 772.15 / 949.56 KB (the only build). The default (flag-off) caps 747 / 920 KB are retired.
- Startup -15 KB, total +11 KB (2026-11-06, re-audit Wave 7 PR 7.3b, TEST-REGR-1 / DEAD-HYG-15): the app-mode-only chrome of `PageChrome` (install banner, Notifications + Accounts plugins, the editor preview's still bell and account button) moved behind one `lazyWithReload` boundary (`AppPluginChrome`), requested only when `app.enabled`. Clean local builds of origin/main e62265e5 -> this PR: editor startup 774.97 -> 752.14 KB (-22.8), total 953.51 -> 959.68 KB (+6.2). Startup cap 784 -> 769 KB (measured + ~15 KB), total cap 956 -> 967 KB (measured + ~5 KB for CI's +1.5-1.8 KB). The total rises because the moved code is now its own chunk (per-chunk gzip loses cross-module compression, plus a few more shared-code splits); nobody downloads it unless the page is an app. Exported caps in the table below were re-set in the same PR.
- Startup -4.8 KB, total -5.4 KB (2026-11-06, remove the inert non-collab save machinery): the toolbar Save button + `BackupIndicator`, the status-bar save strip, `use-auto-backup` / `use-backup-recovery` / `BackupRecoveryDialog` / `lib/backup`, the error-boundary localStorage snapshot, `history.ts`, the fetch + `setPage` path of `use-page-crud`, the save-lifecycle store state and the `PageSelector` unsaved-changes dialog. Clean local builds of origin/main b4d20082 -> this PR: editor startup 759.48 -> 754.69 KB, total 961.41 -> 956.06 KB. Total cap 967 -> 962 KB (measured + ~6 KB for CI's +1.5-1.8 KB); the startup cap stays 769 KB (measured + ~14 KB).
- No cap change, +0.7 KB startup / +0.8 KB total (2026-11-06, wave 9.6 leftovers): five more site-chrome strings × 8 languages in ui-strings (gallery alt fallback, form "Accepted" hint, three video placeholders), the organizer input-check reasons + es/en strings, the sign-in handoff drop and the account re-check with Accounts off. Clean local builds, origin/main 9718111f -> this PR: startup 760.33 -> 761.04 KB, total 959.41 -> 960.24 KB (caps 769 / 962). Exported sites (same PR, caps unchanged): plain 248.76 -> 249.32 / 373.37 -> 373.93 KB, app-mode 265.95 -> 266.55 / 436.26 -> 436.84 KB (startup / total; caps 251 / 375, 268 / 438). Total headroom left: editor ~1.8 KB, app-mode export ~1.2 KB before CI's +0.5-1.8 KB.
- Total +5 KB (2026-11-06, headroom reset after #702 / #703 / #705): the share image's full-width layout + "Powered by" credit, the wave 9.6 strings and the share dialog's account-name prefill left the total 1.06 KB under its cap on a clean local build, less than CI's usual +1.5-1.8 KB. Clean local build of origin/main f59f81b4: startup 761.65 KB (cap 769, unchanged), total 960.94 KB. Total cap 962 -> 967 KB (measured + ~6 KB).
- Total +13 KB (2026-11-07, festival schema 14, one identity per person): the lazily-loaded setup.sql chunk behind "Copy setup SQL" carries the new migration (tickets, account links, wristband history and their functions), +13.2 KB gzipped; no other chunk changes and startup is unchanged. Clean local builds, origin/main 10b84784 -> this PR: startup 761.77 -> 761.67 KB (cap 769, unchanged), total 961.06 -> 974.22 KB. Total cap 967 -> 980 KB (measured + ~6 KB).
- Total +9 KB (2026-11-07, ticket list import + festival pass + person-first entrance): the editor's lazy NotificationsPanel chunk gains the ticket import (CSV parser, column guessing, dry-run preview; +3.1 KB with its es/en strings), the lazy app chrome gains the account sheet's festival pass with its own 8-language string module (+2.7 KB, kept out of the preloaded ui-strings table on purpose), and the startup bundle +2.0 KB (the editor catalogs' new strings). Clean local builds, schema-14 PR -> this PR: startup 761.67 -> 763.67 KB (cap 769, unchanged), total 974.22 -> 983.39 KB. Total cap 980 -> 989 KB (measured + ~6 KB).
- Total +6 KB (2026-11-07, festival schema 15, pass kinds and the door list's details): the setup.sql chunk carries the new migration (the import function restated with buyer/attendee names, pass kinds, team, role and the grouping switch), the editor's NotificationsPanel chunk the pass-kind and team review tables and the batch pass field (+es/en strings), and the app's /manage the pass-kind badge, team field and band-kind warning. Clean local builds, origin/main 73fbff02 -> this PR: startup 763.70 -> 764.25 KB (cap 769, unchanged), total 983.42 -> 988.63 KB. Total cap 989 -> 995 KB (measured + ~6 KB). Exported sites stay under their caps (app-mode 271.68 / 445.01 KB against 276 / 449).
- Total +5 KB (2026-11-08, festival schema 16: public profile, personal points, admins and staff): the setup.sql chunk carries the migration; the app chrome chunk the redesigned account screen (team card with the attendee's own points, public profile switch and editor with a live branded card, 8-language strings kept in ui-strings-pass); /manage the points control and the Team tab. The inbox push row became one switch, so startup dropped a little. Clean local builds, origin/main 988053b7 -> this PR: startup 764.86 -> 763.80 KB (cap 769, unchanged), total 989.00 -> 993.46 KB. Total cap 995 -> 1000 KB (measured + ~6 KB).
- Total +6 KB (2026-11-08, ticket codes from a list imported while /manage is open): origin/main 30b13f1c already measured 1000.05 KB against the 1000 KB cap (#723-#729 grew the setup.sql and app chrome chunks); this PR adds ~0.1 KB (the tickets changed-since query the door screen polls, its merge, typed ticket codes before "no one has that pass"). Clean local builds, origin/main 30b13f1c -> this PR: total 1000.05 -> 1000.15 KB, startup 764.53 KB (cap 769, unchanged). Total cap 1000 -> 1006 KB (measured + ~6 KB).
- Total +3 KB (2026-11-08, festival schema 21: door and score team members, points scored by scanning): the setup.sql chunk carries the new migration (three roles, points per class, special events, `score_class()` / `score_event()` and their answers) and 0016's widened role check. Startup unchanged. Clean local builds, origin/main 61a8e40d -> this PR: total 1000.15 -> 1003.65 KB, startup 765.03 KB (cap 769, unchanged). Total cap 1006 -> 1009 KB (measured + ~5 KB for CI's +1.5-1.8 KB).
- Startup +15 KB, total +23 KB (2026-11-08, Store plugin): the Store section (products imported from The Role Rotation Store, options popup, basket, checkout link) and its editor (product picker, refresh) are lazy chunks; their 8-language visitor strings live in their own module (`ui-strings-store`, kept out of the preloaded ui-strings table) and the stored-product parsing runs inside the lazy section, so startup only gains the content schema, the Admin Plugins copy and the es/en editor strings. Clean local builds, origin/main 30b13f1c -> this PR: startup 764.50 -> 767.78 KB, total 1000.05 -> 1016.31 KB (main already sat at its then 1000 KB cap; #730/#731 raised it to 1009 KB). Startup cap 769 -> 784 KB (back to the policy's ~15 KB over CI), total cap 1009 -> 1026 KB (measured + ~6 KB; after merging #731 the build measures 768.34 / 1019.83 KB).
- Total +5 KB (2026-11-12, festival schema 23: the door gives a friend's ticket to the friend, Artist and Quest Dancer tickets show as full passes): the setup.sql chunk carries the new migration and the lazy /manage chunk gains the door's email form, the full-pass rule and their en/es/ca strings. Startup unchanged. Clean local builds, main 9eeec9bf -> this PR: total 1025.92 -> 1026.34 KB (main sat 0.08 KB under its 1026 KB cap), startup 771.14 -> 771.13 KB (cap 784, unchanged). Total cap 1026 -> 1031 KB (measured + ~5 KB).
- Total +5 KB (2026-11-12, festival schema 25: house announcements): the setup.sql chunk carries the new migration, the lazy Notifications tab gains the House type (house picker, "Only this house" switch, house-coloured history) and the app chrome chunk the house mark (name and colour) in the inbox, banner and popup plus the account-token inbox read. Startup unchanged in kind (772.80 KB, cap 784). The PR adds ~3.5 KB (1026.34 -> 1029.81 KB measured on its original base 9eeec9bf); rebased on main e8b0af0c (#741-#744) the clean build measures 1032.95 KB against the 1031 KB cap. Total cap 1031 -> 1036 KB (measured + ~3 KB).
- +7 KB (2026-11-18): Analytics → Visitors (visitor statistics panel: range picker, headline tiles, daily chart, top countries/pages/sources/devices, es/en strings). Clean local builds: main c49cdbfa 1.03 MB -> this PR 1036.15 KB against the 1036 KB cap; re-set to measured + ~7 KB for CI's larger measurement.
- +10 KB (2026-11-24): Team points in the app (schema 27: TeamPointsPanel in the lazy /manage chunk, adjustTeamScore/teamPointsSetup/presets client methods, Trophy entry in ScorePanel) + repeatable special events (schema 28: ScoreSettings checkbox, score_event flag) + es/en/ca manage strings; minus the removed editor Publish-scores UI/hook. Net lands on the lazy manage chunk + shared organizer-api/manage-strings, so startup is unaffected (776.8 KB under the 784 cap). Clean local total 1046.73 KB over the 1043 cap; re-set to 1053 KB (measured + ~6 KB for CI's ~1.5-1.8 KB larger measurement).
- +12 KB (2026-11-27, #811 "Name the mascot" polls): the app-only `poll` section (PollSection renderer + its editor) and the attendee vote client/admin tallies. The public PollSection is rendered by the editor's preview too, so its import of the account sign-in sheet (reused for the "log in to vote" pop-up) and the attendee/account clients land in the editor's chunk graph; plus the PollEditor, organizer `pollResults`, StatsPanel block and es/en editor strings. Startup unchanged (779.31 KB, cap 784). Clean local build total 1057.71 KB over the 1053 cap; re-set to 1065 KB (measured + ~5 KB for CI's ~1.5-1.8 KB larger measurement). Exported sites stay under their caps (plain total 403.02 / 405, app-mode 505.27 / 536).

## Exported site budget (`npm run size:export`)

`.size-limit.export.cjs` budgets what a visitor of a **published** customer site downloads. `scripts/size-export.ts` generates two sites with the real generator (a plain site with a blog, and the app-mode festival fixture from `app-mode-export-fixture.ts`), runs each generated project's client `vite build` against the repo's `node_modules` (nothing is installed, no service is needed, about 10 s in total) and lets size-limit measure `.size-export/<site>/dist`: **startup JS** (the entry script plus every chunk its `index.html` preloads) and **total JS** (every chunk, gzipped). Caps sit +5 KB over the measured value; raise one with a line below, never in the config. It runs in the PR `checks` job right after the editor size step.

Measured on 2026-11-06 (size-limit KB = 1000 bytes), with the caps set at +5 KB rounded up:

| Site | Startup JS | Cap | Total JS | Cap |
| --- | --- | --- | --- | --- |
| plain (blog) | 278.08 | 284 | 354.79 | 360 |
| app-mode | 294.01 | 300 | 416.92 | 422 |

Re-measured on 2026-11-06 after the lazy `AppPluginChrome` chunk (PR 7.3b; same builder, origin/main e62265e5 as base: plain 280.84 / 357.59, app-mode 296.74 / 419.75 KB), caps again +5 KB rounded up:

| Site | Startup JS | Cap | Total JS | Cap |
| --- | --- | --- | --- | --- |
| plain (blog) | 243.32 | 249 | 364.44 | 370 |
| app-mode | 260.04 | 266 | 426.90 | 432 |

A plain site's first load drops by 37.5 KB gzipped and never requests the new chunk (it still sits in `dist/assets`, which is why the total, a sum of every file, grows 6.9 KB); an app-mode site's first load drops 36.7 KB and the chunk is requested right after the entry script.

Dropping the 13 unreachable `src/components/ui` primitives (and `react-resizable-panels`) from exports in the same PR does not change these numbers (the bundler already tree-shook them); it removes source files, an install-time dependency and its CVE surface from every customer repository.

Raised on 2026-11-06 for the compact footer's folded contact & social links button (#686: the button + its 3 × 8-language strings in the static footer, the `AppFooterLinksSheet` dialog as its own lazy chunk). Local clean builds, origin/main 7d03de5b -> this PR: plain 244.14 -> 245.69 / 366.38 -> 369.46 KB, app-mode 260.94 -> 262.50 / 428.74 -> 431.85 KB (startup / total); CI measured 246.07 / 369.71 and 263.00 / 432.39 KB. Caps re-set to CI + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 249 -> 251 | 370 -> 375 |
| app-mode | 266 -> 268 | 432 -> 438 |

Raised on 2026-11-06 because both sites sat within CI's usual +0.5-1.8 KB of their caps after the share image rework (#702), the wave 9.6 leftovers (#703) and the share dialog's account-name prefill (#705). The largest app-mode chunk outside the entry is `jsQR` (46.24 KB gzipped), the organizer scanner's fallback decoder for phones without `BarcodeDetector`: it is a lazy chunk that attendees never request, but it counts in the total. Clean local builds of origin/main f59f81b4: plain 249.24 / 374.29 KB, app-mode 266.54 / 437.02 KB (startup / total). Caps re-set to measured + ~5 KB rounded up:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 251 -> 255 | 375 -> 380 |
| app-mode | 268 -> 272 | 438 -> 443 |

Raised on 2026-11-07 for the identity UI (ticket list import, festival pass, person-first entrance). The exported app's `/manage` screens are part of its entry chunk (already so before this change), so the person view, the blocked-band result and the schema-14 organizer calls add +3.6 KB to the app-mode startup; the account sheet's festival pass is a lazy chunk (`AppPluginChrome`, +2.8 KB) that every export carries, which is the plain site's +3.0 KB total. Clean local builds, schema-14 PR -> this PR: plain 249.24 -> 249.24 / 374.29 -> 377.28 KB, app-mode 266.54 -> 270.09 / 437.02 -> 443.33 KB (startup / total). Loading `/manage` lazily in exported apps would take it out of every attendee's startup (follow-up). Caps re-set to measured + ~6 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 380 -> 383 |
| app-mode | 272 -> 276 | 443 -> 449 |

Raised on 2026-11-08 for festival schema 16 (public profile, personal points, admins and staff): `/manage` sits in the exported app's entry chunk, so its points control, Team tab and staff gating add to the app-mode startup; the account screen's redesign is in the lazy app chrome every export carries. Clean local builds, origin/main 988053b7 -> this PR: plain 249.37 -> 248.81 / 377.53 -> 379.31 KB, app-mode 271.68 -> 273.78 / 445.04 -> 449.37 KB (startup / total). Caps re-set to measured + ~5-6 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 383 -> 385 |
| app-mode | 276 -> 279 | 449 -> 455 |

Raised on 2026-11-07 for the account's pass QR (#717: `uqr`, lazy, only when the pass screen opens) and festival schema 18 (friends' tickets: the screen, its hook and 8 × 8-language strings). Both live in the lazy app chrome every export carries, so they count in the totals but not in any startup. Clean local builds, origin/main 3f4edc17 + #717 (0ad71bef) -> this PR: plain 248.85 -> 248.88 / 383.73 -> 385.82 KB, app-mode 274.32 -> 274.50 / 454.27 -> 456.20 KB (startup / total). Totals re-set to measured + ~4-5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 385 -> 390 |
| app-mode | 279 | 455 -> 461 |

Changed on 2026-11-08: #727 made `/manage` its own chunk (attendees no longer download the organizer screen: app-mode startup 274.49 -> 247.84 KB, total +1.9 KB from the split), then #726 (door sync for slow internet: kept list, change polling, queued wristbands and points, ticket-code scans) added ~4.3 KB inside that lazy chunk. The startup cap drops to keep the #727 win; the total rises for code attendees never load. Clean local builds, origin/main b6e9c3c2 + #726: app-mode 247.86 / 462.90 KB (startup / total); plain unchanged.

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 390 |
| app-mode | 279 -> 263 | 461 -> 468 |

Raised on 2026-11-08 for festival schema 21 (door and score team members, points scored by scanning): the lazy `/manage` chunk gains the points scanner (rooms and classes from the schedule, the scan queue for slow internet, the special events and points settings, View as) and its en/es/ca strings. Attendees never load it; the app-mode startup is unchanged. Clean local build of this PR (origin/main 61a8e40d + schema 21): plain 248.42 / 385.98 KB, app-mode 248.19 / 470.36 KB (startup / total). The app-mode total is re-set to measured + ~6 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 390 |
| app-mode | 263 | 468 -> 476 |
Raised on 2026-11-08 for the Store plugin: every export carries the lazy Store section chunk (grid, options popup, basket, its own 8-language strings), so the totals grow while no startup does (the section's parsing and strings stay out of the entry on purpose). Clean local builds, origin/main 30b13f1c -> this PR: plain 248.42 -> 248.22 / 385.96 -> 394.14 KB, app-mode 247.85 -> 247.64 / 463.03 -> 471.19 KB (startup / total). Totals re-set to measured + ~6 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 390 -> 400 |
| app-mode | 263 | 476 -> 485 (with #731 merged: 247.97 / 478.54 KB) |

Raised on 2026-11-18 for scheduled blog posts: App merges the posts server.js releases (`released-blog-posts.ts`, ~0.4 KB in every export). origin/main c49cdbfa was already over the app-mode total (486.20 KB against 485). Clean local builds, origin/main c49cdbfa -> this PR: plain 397.18 -> 397.54 KB, app-mode 486.20 -> 486.57 KB (totals). The app-mode total is re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 400 |
| app-mode | 263 | 485 -> 492 |

Raised on 2026-11-18 (visitor statistics PR, merged with origin/main b12681fa): main itself measured 492.89 KB against the 492 KB app-mode total right after the scheduled blog posts raise; the visitor statistics beacon is inline in index.html and adds nothing to the bundle (this branch measures the same 492.89 KB). Re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 400 |
| app-mode | 263 | 492 -> 498 |

Raised on 2026-11-24 for team points in the app (schema 27) + repeatable special events (schema 28): the lazy `/manage` chunk gains the TeamPointsPanel screen and the ScoreSettings repeatable toggle; attendees never load it, so the app-mode startup is unchanged (251.09 KB) and plain is untouched. Clean local build of this PR: app-mode total 498.24 KB against the 498 KB cap. Re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 400 |
| app-mode | 263 | 498 -> 503 |

Raised on 2026-11-26 for the hide-points toggle + big-screen podium reveal: the scoreboard's hide logic (`useFrozenRanking`, `??`) rides in the shared public bundle every export carries, and the `PodiumReveal` ceremony stays in the lazy `/manage` chunk attendees never load. Clean local build of this PR: plain total 400.09 KB against the 400 KB cap (app-mode total 500.5 KB, still under 503). The plain total is re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 400 -> 405 |
| app-mode | 263 | 503 |

Raised on 2026-11-26 for editing scheduled announcements on /manage: the lazy `/manage` chunk's AnnouncementsPanel gains the edit flow (prefilled composer, `updateAnnouncement`, an Edit button + Pencil icon) and its en/es/ca strings; attendees never load it, so the app-mode startup is unchanged (251.21 KB) and plain is untouched. Clean local build of this PR: app-mode total 503.49 KB against the 503 KB cap. Re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 405 |
| app-mode | 263 | 503 -> 509 |

Raised on 2026-11-27 for the podium reveal's physics bubbles: the big-screen `/podium` (and the /manage "Big screen") fills each pedestal with "+1" coins that drop and settle with matter.js, dynamically imported so it sits only in the lazy podium/manage chunk — attendees and plain sites never load it. Clean local build of this PR: app-mode total 530.65 KB against the 509 KB cap (matter.js ≈ 22 KB gzipped); plain total 399.99 KB, unchanged (no podium without Teams & scores). The app-mode total is re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 405 |
| app-mode | 263 | 509 -> 536 |

Raised on 2026-11-28 for moving the jsQR decode into a Web Worker (off the main thread, so a slow phone's long decode no longer freezes the camera preview): the worker chunk inlines jsQR, and the synchronous same-thread decoder is kept as a fallback for browsers that cannot create the worker — so jsQR now exists in two lazy `/manage` chunks (~18 KB gzipped duplicated). Both ride only in the scanner's lazy chunk, so app-mode startup is unchanged (252.88 KB) and plain is untouched. Clean local build of this PR: app-mode total 554.13 KB against the 536 KB cap. Re-set to measured + ~6 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 405 |
| app-mode | 263 | 536 -> 560 |

Raised on 2026-12-01 for the app-only Survey section (festival schema 39): every export ships every section's lazy chunk, so the SurveySection chunk (step-by-step questions, the device draft, the reused account sign-in sheet) and the /manage Surveys report add ~5 KB gzipped to both totals, while startup is unchanged (plain 253.23, app-mode 253.53 KB). Clean local export builds, main 23f4144d -> this PR: plain total 405.64 -> 411.54 KB, app-mode total 556.57 -> 565.00 KB. Re-set to measured + ~5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 | 406 -> 416 |
| app-mode | 263 | 560 -> 571 |

Raised on 2026-12-02 for the Ticket store section (Ticket store plugin, websites and apps): every export ships every section's lazy chunk, so the TicketStoreSection chunk (pass cards, the per-ticket form, the Stripe.js loader and the embedded-checkout flow; Stripe.js itself is loaded from js.stripe.com, never bundled) and its visitor strings in eight languages add ~7 KB gzipped to both totals. Startup moves only by the renderer case (plain 254.77, app-mode 254.58 KB); plain startup sits 0.2 KB under its cap and CI measures a little more, so it gets 2 KB of room. Clean local export builds of this PR: plain total 423.35 KB, app-mode total 576.47 KB. Re-set to measured + ~4.5 KB:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 255 -> 257 | 416 -> 428 |
| app-mode | 263 | 571 -> 581 |
- Total +19 KB, startup +2 KB (2026-12-01, festival schema 39: surveys): the app-only `survey` section (SurveySection renderer with the step-by-step questions, draft-on-device and the reused account sign-in sheet; the editor preview renders it too, so it lands in the editor's chunk graph, ~5.6 KB), its SurveyEditor (~3.8 KB), the setup.sql chunk carrying migration 0039 (~2.5 KB), the /manage Surveys report and the publish sync; startup +1.3 KB for the section schema, organizer/attendee client methods and es/en editor strings. Clean local builds: main 23f4144d 783.53 / 1072.32 KB -> this PR 784.86 / 1085.30 KB against the 784 / 1073 caps. Re-set to total 1092 KB (measured + ~6 KB for CI's larger measurement) and startup 788 KB (CI measured 786.02 KB against a first 786 KB cap).
- Startup +4 KB (2026-12-01, #837: hero image carousel): the public HeroCarousel (rendered by the editor preview's page hero, so it is in the startup graph), the Image carousel editor list (HeroSlidesEditor in the statically imported hero media panel) and es/en strings add ~1.4 KB gzipped to startup. Clean local build on main 649ba0ac: 786.93 KB; CI measured 788.23 KB against the 788 KB cap. Re-set startup to 792 KB (CI + ~4 KB); total (1.09 MB vs 1092 KB) and both export caps still fit.
- Total +5 KB, startup +3 KB (2026-12-02, #844: Ticket store plugin + its own Turso database): the Admin → Ticket store group (create the site's Turso database through the editor route, show the token once, rotate), its editor client and es/en strings, plus the Ticket store plugin copy; the group is statically imported by AdvancedPanel, so it lands in startup too. Clean local build 789.25 / 1090.4 KB (local, under the 792 / 1092 caps); CI measured 790.68 / 1093.17 KB. Re-set startup to 795 KB and total to 1097 KB (CI + ~4 KB headroom).
- Total +15 KB (2026-12-02, Ticket store section): the TicketStoreSection renderer (the editor preview renders it, so it is in the editor's chunk graph), its 8-language visitor strings, the TicketStoreEditor and the Admin → Ticket store Payments settings. Clean local build: 790.97 / 1106.31 KB against the 795 / 1097 KB caps. Re-set total to 1112 KB (local + ~1.5 KB CI difference + ~4 KB); startup still fits.
- Total +8 KB (2026-12-02, #845: festival schema 41): the editor ships `supabase-app/setup.sql` for admins to copy, so migration 0041 (parallel quiz answers stored once, bounded class scans) grows its lazy chunk; main had no headroom left after the ticket-store PRs. Clean local build: 791.63 / 1110.85 KB; CI measured 1112.41 KB against the 1112 KB cap. Re-set total to 1120 KB (CI + ~8 KB); startup unchanged at 795 KB.


Raised on 2026-12-02 for the react-router 7.18.2 -> 7.18.7 security bump (six high advisories): the plain site's startup chunk grows by ~0.3 KB gzipped with no new code of ours. CI measured 255.26 KB against the 255 KB cap (clean local build 254.99 KB). Plain startup re-set to CI + ~3 KB; every other export cap unchanged:

| Site | Startup cap | Total cap |
| --- | --- | --- |
| plain (blog) | 257 -> 258 | 428 |
| app-mode | 263 | 581 |
- Startup +4 KB (2026-12-02, #846: poll/survey backend ids, safe CSV, publish sync once): the backend-id helper runs inside the editor store (duplicate, page-node copy, import), the shared formula-safe `csvCell`, the Publish-time duplicate-id refusal and its es/en toast strings add ~2 KB gzipped to the startup graph. Clean local build: 793.60 / 1113.11 KB; CI measured 795.19 KB against the 795 KB cap. Re-set startup to 799 KB (CI + ~4 KB); total unchanged at 1120 KB.
- Total +8 KB (2026-12-03, Ticket store promo codes): the Promo codes editor block (list, make, pause, delete), its editor client and es strings, and the visitor's promo field with 8-language strings; the ticket email work of the same day (logo band, languages, ticket colour) had used up the headroom. Clean local build: 781.44 / 1115.60 KB against the 799 / 1120 KB caps (CI measures ~1.4 KB more). Re-set total to 1128 KB (CI + ~6 KB, room for the Free passes block next); startup unchanged.
- Total +4 KB (2026-12-04, #882: themed dropdowns everywhere): ThemedSelect (the themed Base UI select with its page-drawn listbox) replaces every native <select> in the ticket/store/form sections and the staff app, all rendered by the editor preview, so the select chunk and the wrappers land in the editor's chunk graph. Clean local build: 783.5 / 1.13 MB; CI measured 1128.90 KB against the 1128 KB cap. Re-set total to 1132 KB (CI + ~3 KB); startup unchanged (784.98 / 799 KB).
- Export totals +4 KB (2026-12-04, Ticket store promo codes): the visitor's promo field (apply/remove, discount line, the code's math mirrored from server.js) and its 8-language strings in the lazy TicketStoreSection chunk. CI measured app total 581.07 KB against the 581 KB cap and plain total 427.66 / 428 KB. Re-set plain total 428 -> 432 KB and app total 581 -> 585 KB; startup caps unchanged (256.6 / 258, 256.4 / 263).
- Export totals +4 KB (2026-12-04, #879: section background "Show the whole image"): the `BackgroundImageSizer` (an invisible in-flow `<picture>` that lets a grid band grow to the image's height) in BackgroundMedia, plus its wiring in CardGridRow/SectionWrapper; main had used the headroom with the ticket form-colour PRs (#877/#878). CI measured app total 585.07 KB against the 585 KB cap and plain total 431.64 / 432 KB. Re-set plain total 432 -> 436 KB and app total 585 -> 589 KB; startup caps unchanged (256.94 / 258, 256.74 / 263).
- Total +8 KB (2026-12-05, #859: festival schema 42): the editor ships `supabase-app/setup.sql`, so migration 0042 (quiz correctness from the option's own points, survey answer cleaning with JS-trim parity, 5000-response cap, bounded report) grows its lazy chunk; plus the survey Start guard/closed notice and the shared `useVisiblePoll` in /manage Stats. Clean local build on main 276a5ef2: 783.96 / 1135.34 KB; CI measured 1136.22 KB on the pre-review commit against the 1132 KB cap. Re-set total to 1140 KB (CI + ~4 KB); startup unchanged at 799 KB.
- Total +6 KB (2026-12-07, #889: drag a page between the two Pages lists): the Pages tab's drop on the other list (the drop planner, droppable list titles, the pointer-on-target collision rule, the insertion line and the overlay preview, es/en strings) adds ~1.2 KB gzipped. The Page type picker (#888) had left 2.4 KB of room on a clean local build, less than the ~1.5 KB CI measures on top plus this change. Clean local build: 785.95 / 1138.87 KB; CI measured 1140.14 KB on the pre-review commit against the 1140 KB cap. Re-set total to 1146 KB (CI + ~5 KB); startup unchanged at 799 KB.
- Total +21 KB (2026-12-07, Image carousel section): the lazy `image_carousel` section (ImageCarouselSection with its motion hook 4.7 KB, the `image-carousel` geometry module 1.7 KB, the full-screen viewer moved out of the gallery chunk into a `GalleryLightbox` chunk both sections share), its ImageCarouselEditor (2.8 KB), the `GalleryUploadTile` chunk now shared by two editors and the es/en editor strings add ~13 KB gzipped. The other ~7 KB is the bundler, not code: ImageCarouselEditor is the first lazily loaded editor that uses `ChromeSlider` (the Base UI slider), and sharing the slider with a lazy chunk makes rolldown split 13 shared controls (select, switch, MediaUpload, media-upload, ChromeSegmented, ChromeDropBox, ...) out of the entry chunk into their own preloaded chunks. The entry shrinks about 14 KB while those chunks add about 21 KB; building the editor with and without that one import gave 786.26 vs 792.39 KB startup on the previous main. Clean local builds, main 59e67ece -> this change: startup 786.64 -> 794.61 KB (cap 799 unchanged, which leaves about 2.5 KB in CI: the next change that grows startup will need a raise), total 1139.55 -> 1159.99 KB against the 1146 KB cap. Re-set total to 1167 KB (local + ~1.6 KB CI difference + ~5 KB).
- Export totals +10 KB, plain startup +2 KB (2026-12-07, Image carousel section): every export ships every section's lazy chunk, so the ImageCarouselSection chunk (strip and motion hook), its geometry module and the shared `GalleryLightbox` chunk add ~7 KB gzipped to both totals. Its three visitor strings live in their own module (`ui-strings-carousel`, kept out of the preloaded ui-strings table), so startup only gains the section's registry entry and renderer case (~0.3 KB). Clean local export builds, main 59e67ece -> this change: plain 256.85 / 434.21 -> 257.16 / 441.37 KB, app 256.63 / 586.99 -> 256.93 / 594.17 KB. Re-set plain total 436 -> 446 KB and app total 589 -> 599 KB (local + ~0.4 KB CI difference + ~4.5 KB). Plain startup 258 -> 260 KB: main already sat within 1 KB of that cap (256.85 local, about 257.2 in CI) and this leaves it about 2.5 KB; app startup unchanged at 263 KB.
- Startup +7 KB, total +4 KB (2026-12-07, floating button as a social network icon): the public `FloatingCTA` is rendered by the editor preview, so its icon form lands in the editor's startup graph: six one-path network logos from Simple Icons (WhatsApp, Telegram, TikTok, Threads, Pinterest, YouTube; ~2.4 KB gzipped together), the link-to-network detection (`social-platform.ts`), the `FloatingCtaIconSwitch` in the CTA panel and the per-page Floating button group, and its es/en strings: ~4 KB gzipped, all of it startup. Clean local builds, main 0c4191cf (the Image carousel entry above) -> this PR: startup 794.61 -> 798.67 KB, total 1159.99 -> 1164.36 KB. Both fit their caps locally (799 / 1167 KB) but not with the ~1.5 KB CI measures on top; the Image carousel entry had already noted that the next startup growth would need a raise. Re-set startup to 806 KB (local + ~1.5 KB CI difference + ~6 KB) and total to 1171 KB (local + ~1.6 KB + ~5 KB).
- Export startup and totals +4 to +5 KB (2026-12-07, floating button as a social network icon): `FloatingCTA` is in every exported site's startup graph, so the same logos, detection and icon form add ~3.6 KB gzipped to the startup and the total of both sites. Clean local export builds, main 0c4191cf (the Image carousel entry above) -> this PR (startup / total): plain 257.16 / 441.37 -> 260.77 / 445.05 KB, app 256.93 / 594.17 -> 260.55 / 597.91 KB, against the 260 / 446 and 263 / 599 KB caps. The logos stay in the bundle: a chunk of their own would need a loading and a failure state on the button to save ~2.4 KB of startup (not measured). Re-set to local + ~0.4 KB CI difference + ~4 KB: plain 260 -> 265 / 446 -> 450 KB, app 263 -> 265 / 599 -> 603 KB.
- Total +22 KB, startup +4 KB (2026-12-07, Search & AI visibility check and the Claude connector's editor side): the Analytics group's panel is one lazy chunk (`VisibilityCheckPanel`, ~13 KB gzipped: the page analysis, the prompt, the answer reader with its fixed-rule score, applying changes, Send to Claude with its wait for the answer), requested when the group is opened; the `/oauth/consent` approval page is a lazy route (~2 KB); 88 es/en editor strings. Startup grows only by the English strings and a 20-line date reader for the group's summary (`visibility-summary.ts`): the answer's schema and scoring load with the panel. `site-facts.ts` follows the export's `buildRouteHead` without importing it, because that module carries the staff app's `manage-strings`: importing it was measured at +29 KB of editor startup (`site-facts.parity.test.ts` keeps the two equal). Clean local builds, main e9397aa7 (the floating-button entry above, 798.67 / 1164.36 KB) -> this change: startup 801.92 KB, total 1186.65 KB. Re-set startup 806 -> 810 KB and total 1171 -> 1193 KB (local + ~1.5 KB CI difference + ~5-6 KB, as the entry above). Export sizes unchanged.
- Total +6 KB (2026-12-09, #900: search setup review before the visibility check): the Search setup block in the lazy `VisibilityCheckPanel` chunk (current fields, nudges, the review sentence, Claude's proposal with Apply rows), its `use-search-setup-proposal` hook and client, the shared `search-setup` rules and proposal schema, and 22 es/en editor strings. Startup is unchanged in substance (803.01 KB local against 810 KB). Clean local build: total 1191.87 KB; CI measured 1193.67 KB against the 1193 KB cap (#897/#898 had used most of the headroom). Re-set total to 1199 KB (CI + ~5 KB); startup unchanged at 810 KB.
