# Size budget history

`.size-limit.cjs` holds three kinds of budget (see the comments there for what each measures):

- **Startup (entry) JS**: the entry chunk plus every chunk `dist/index.html` loads or preloads. This is the real first-load cost.
- **Total JS**: every `dist/assets/*.js` chunk, gzipped and summed. It also grows when a build splits shared code into more chunks, so it is a guard against unbounded growth rather than a startup measure.
- **CSS**: every `dist/assets/*.css`, gzipped.

Each budget is measured twice: with collaboration disabled (`npm run size`) and enabled (`npm run size:collab`). CI measures roughly 1.5 to 1.8 KB more than a local clean build (different gzip and chunk hashing), so check the CI number before choosing a cap.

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
- +3 KB / +3 KB (2026-11-05, Wave 6.7b #660): public correctness (CanvasError + 2 translated share-error strings x 8 languages, shared showPlace rule, endMinutes, backdrop fallback, artist separators, hidden-schedule pick). Local clean build 892.55 KB against the 893 KB cap; CI measured 893.76 KB.
