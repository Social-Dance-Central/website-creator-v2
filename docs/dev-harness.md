# Dev harness (`npm run dev` only, never in production)

Linked from `AGENTS.md` ("Verify a UI change visually"). This is the one place the harness
parameters are listed: add a new parameter here in the PR that adds it.

Dev-only routes are lazy-loaded behind `import.meta.env.DEV` in `src/App.tsx` (the `src/pages/Dev*.tsx`
files). They need no Supabase session and no `.env`; both mount real components against in-memory
data. The parameters are parsed in
`src/pages/DevEditorPreview.tsx` and `src/dev/fixtures/{app-harness,perf-sections,page-menu-demo,store-demo,ticket-store-demo,class-schedule-demo}.ts`.

- `/dev/editor` (`DevEditorPreview.tsx`) mounts `EditorLayout` on a sample page with an admin session
  already set. Query parameters, combinable:
  - `?tab=<content|pages|sections|blog|schedule|notifications|design|analytics|settings|advanced>`
    deep-links a sidebar tab (`schedule` and `notifications` need app mode, e.g. `&app=1`).
    `&slug=<page>` opens a sub-page in the preview, `&open=<scope>:<group id>` pre-opens one
    `PanelList` group (e.g. `?open=personalise:main-hero-section`), `&chrome-theme=dark|light`
    previews the chrome dark toggle.
  - `?app=1` turns the sample into a festival app (menu pages, a Workshops page with a Schedule,
    teams, an email footer), e.g. `?app=1&tab=schedule&slug=workshops`. With it: `&friday=N` adds N
    extra Friday sessions (stress test), `&lang=es` sets the site language (the built-in app chrome
    is translated), `&dark=1` applies a dark festival theme, `&survey=1` adds a Feedback page with a
    demo Survey section (`&slug=feedback` opens it; the preview walks through it without sending), and any `&app_<field>=<value>` sets an
    `app_*` page field (`true`/`false` become booleans, e.g. `&app_menu_depth=top`).
  - `?notifications=1` (with `?app=1`) switches the Notifications plugin on against a fake festival
    backend, so the Notifications tab and the wristband code lists work end to end. `?accounts=1`
    does the same for the Accounts plugin (alone or together with `&notifications=1`): the editor
    preview draws the account button, still.
  - `?pagemenu=1` adds an "Info" page with "Venue" and "FAQ" sub-pages; `?pagemenu=app` also turns
    app mode on and adds Page menu sections (use `&slug=info` to look at the sub-pages).
  - `?page_url=<url>` replaces the sample with a page export (`{ page }` JSON as downloaded from the
    editor, or a bare page). A JSON under the ignored `.context/` folder is served at
    `/.context/<file>`, to check a change against real data, e.g.
    `?app=1&tab=schedule&slug=workshops&page_url=/.context/bachata-beyond.json`.
  - `?stats=1` (e.g. `?tab=analytics&stats=1&open=analytics:visitors`) fills Analytics → Visitors
    with made-up visitor statistics for each range.
  - Perf and embed knobs: `?gallery=N` injects a large enhanced-gallery section
    (`&layout=masonry|grid|justified|strip`, `&fit=contain|cover`), `?carousel=N` an Image carousel
    of N mixed-shape posters under the hero (`&movement=steps|continuous`, `&fit=whole|tiles`,
    `&shape=portrait|square|landscape`, `&direction=left|right`, `&interval=<seconds>`,
    `&carousel_layout=full-width|card|card-half`, `&carousel_links=1` for a link on every other
    photo, `&carousel_sizes=0` for photos stored without a pixel size), `?classes=manual|bueno` a Weekly classes section
    (`bueno` answers from a made-up school, never the real service; `&classes_down=1` makes it fail), `?tickettailor=1` a below-the-fold
    TicketTailor section (`&tt_url=<TicketTailor URL>`), `?store=1` a Store section of seven real
    shop products with the Store plugin on and an offline fake of the Store import (picker, Refresh). `?tickets=1` adds a Ticket store
    section (three passes, one sold out) with the Ticket store plugin on and a made-up publishable key
    and Turso database (Admin → Ticket store); the preview never opens a payment.
- `/dev/app` (`DevAppPreview.tsx`) mounts the PUBLISHED app's home (`PublicLanding`, not the editor
  preview, so the Notifications plugin really runs) on the `?app=1` sample (implied). With
  `&notifications=1` it talks to the fake festival backend: the bell with its unread badge, the
  announcements inbox (one announcement of each type) with its push row, and the new-announcement
  banner. `&accounts=1` (with or without `&notifications=1`) turns the Accounts plugin on against the
  same fake backend: the account button on the home and its sheet (any emailed code signs in as one
  stable fake user). `&reminder_in=N` (also on `/dev/editor?app=1&notifications=1`) makes Friday
  today in the browser's time zone with a session starting in N minutes; `/dev/app` bookmarks it, so
  the in-app reminder shows. `&fresh=1` forgets this browser's inbox markers, shown reminders and
  attendee sign-in first. `?survey=live` shows only the demo Survey section, answerable without signing in
  against the fake backend (anonymous session, `survey_status`, `submit_survey`): this harness has no sub-page routes.
  `&survey_state=closed` publishes that survey closed (the app says so before any question) and
  `&survey_state=full` makes the backend report it full (5000 responses, schema 42);
  `&survey_state=stale` keeps it open but refuses every answer as `stale_answers` (the app runs an
  older copy of the survey), so the "This survey has changed" message shows.
- `/dev/manage` (`DevManagePreview.tsx`) mounts the published app's management screen (`ManageApp`)
  against a fake festival project. Any emailed code signs in, and you type the wristband code in the
  "Or type the wristband code" box instead of using a camera. You sign in as an admin by default;
  `?role=door` signs in as door staff (the entrance) and `?role=score` as score (only the points
  scanner, with a schedule of today: two rooms open now, one later). `&dark=1` applies a dark
  festival theme; the sample teams carry house colours.
