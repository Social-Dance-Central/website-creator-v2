# Festival app backend (`supabase-app/`)

Each festival app (a site in **app mode**) can have its own **app backend**: a separate
Supabase project that belongs to that festival. It stores attendee data:

- anonymous attendee identities (Supabase anonymous sign-ins; an attendee needs no account and gives no email)
- optional **attendee accounts** (Accounts plugin, schemas 11–12): an attendee signs in with their email (a code or a link) so their notifications and bookmarks follow them to every device
- push subscriptions (standard VAPID Web Push)
- synced bookmarks ("my schedule"), and the reminders already sent for them
- announcements (the in-app inbox) and their delivery logs
- live team scores (Teams & scores)
- **attendees** (schema 2): the people behind tickets and wristbands — name, the id printed in
  the QR code on their wristband, and an optional public profile. Since schema 14 each person
  is THE identity: an internal id (and a short `ref` for the desk) that points and features
  key on, 0..n **tickets** imported from the ticketing platforms, at most one account and one
  wristband at a time, with the wristband history kept
- the list of **organizers**, who can write announcements and scores, and manage attendees

> **This is not the editor's database.** Files under `supabase/migrations/` apply
> automatically to the editor's own Supabase on every deploy. The files in this
> folder never run there. An SDC admin runs them by hand in each festival's project.

The published app never calls the editor. Attendees' phones talk to the festival
project with its public key, and the app's own server (`server.js`) talks to it with
the service key. The editor stores only the public half of the connection on the
page: the project URL, the anon key and the push public key. It never stores a secret.

## Contents

| Path | What |
|---|---|
| `migrations/0001_init.sql` | Schema version 1: every table, row-level security (RLS) policy, grant and helper function. Safe to run again. |
| `migrations/0002_attendees.sql` | Schema version 2: `attendees` (tickets, wristbands, public profile fields) and `public_profile()`. |
| `migrations/0003_service_role_grants.sql` | Schema version 3: explicit table privileges for `service_role` (the app server). Needed since Supabase stopped granting new public tables to the API roles automatically (enforced on all projects from 2026-10-30). |
| `migrations/0004_wristband_codes.sql` | Schema version 4: `wristband_codes`, the registry of generated wristband codes (unique across batches; organizers only). |
| `migrations/0005_push_stats.sql` | Schema version 5: `organizer_push_stats()` — subscriber / stale-subscription counts for the editor's Notifications tab (organizers only). |
| `migrations/0006_push_hardening.sql` | Schema version 6: push endpoints limited to the browsers' push services; announcement links that leave the app (`//…`, `/\…`, control characters) rejected; wristband profiles **private by default**, organizers can no longer make them public, and a **one-time** backfill makes existing profiles private when upgrading from schema 5 or earlier. |
| `migrations/0007_session_reminders.sql` | Schema version 7: **bookmark reminders**. Bookmarks are keyed `<schedule section id>/<session id>` (check added NOT VALID), indexed by session, and `claim_session_reminders()` (app server only) records each (attendee, session) reminder once in `reminders_sent` and returns only the new rows, so a reminder is never sent twice. Grants re-stated for every role. |
| `migrations/0008_organizer_code_sign_in.sql` | Schema version 8: **organizers must sign in with an emailed code.** `is_app_organizer()` also requires the current session's `amr` claim to contain `otp`, so a password sign-in for an organizer's address (pre-registered by someone else, or signed up while *Confirm email* was off) is never an organizer. |
| `migrations/0009_push_delivery.sql` | Schema version 9: **push delivery correctness.** Each push subscription records the push key it was made with (`push_public_key`; existing rows: unknown until the app reopens), so after *Regenerate push keys* the app server deletes the old-key subscriptions instead of stopping every pass. `claim_session_reminders()` claims at most `p_limit` rows per call (default 500, at most 1000, PostgREST's response cap), and `release_session_reminders()` gives back reminders that reached no one. Both service role only. |
| `migrations/0010_announcement_kinds.sql` | Schema version 10: **announcement types** for the in-app inbox. `announcements.kind` is `info` (default; every existing row), `schedule` or `urgent`; organizers write it (column grants re-stated), everyone reads published announcements as before. Apps published before schema 10 keep reading their old columns; newer apps fall back to them on a schema-9 project. |
| `migrations/0011_attendee_accounts.sql` | Schema version 11: **attendee accounts** (Accounts plugin). Nothing new is stored per account (push subscriptions and bookmarks are already keyed by user). `register_push_subscription()` never refuses a new device: at the 10-device cap it drops the user's least recently seen subscriptions first. |
| `migrations/0012_attendee_code_sessions.sql` | Schema version 12: **attendee rows refuse password sessions.** `is_trusted_attendee_session()` accepts an anonymous session or one started with an emailed code or link (`amr` contains `otp`), and every bookmarks / push-subscription policy and `register_push_subscription()` require it, so a password pre-registration of an attendee's address never reaches their account. Push keys are bounded (`p256dh` ≤ 100, `auth` ≤ 32 characters; check added NOT VALID, existing rows untouched). Grants re-stated for every role. |
| `migrations/0013_publish_live_scores.sql` | Schema version 13: **one-transaction score publish.** `publish_live_scores(points jsonb)` (organizers only; SECURITY INVOKER, so the existing organizer policies authorize every write) checks the shape and the bounds (team id 1–80 characters, points within ±1e9, at most 200 teams), then upserts the points, deletes the teams that left and stamps `live_scores_meta` with the project's clock, all or nothing. Before it, *Publish scores* was four separate requests: a failure in between left the scoreboard without a publish time. Editors from before schema 13 keep the old requests; an editor from schema 13 on falls back to them on an older project. |
| `migrations/0014_attendee_identity.sql` | Schema version 14: **one identity per person.** `attendees` gets `ref` (7 characters, for the desk), `kind` (ticket / guest / door / manual), the account link (`user_id`, unique, with how and when it was made) and `checked_in_at` (the first wristband). New `tickets` (unique per source and ticket id, any id format; `valid`/`void`, `missing_since` when a complete list no longer has it) and `ticket_imports`, filled by `import_tickets()` (organizers; a re-import updates in place, a dry run changes nothing; same email and name = one person). An account is linked to the single unlinked person matching an email it proved (`my_festival_pass()`, else `choose_my_ticket()` among the matches; `unlink_my_pass()` = "Not me"); without a match: a code to the ticket's email (`request_email_claim()` / `verify_email_claim()`, mailed by the app server through `take_email_claim()`), an organizer's invite (`create_attendee_invite()` / `redeem_attendee_invite()`), a 10-minute pass QR scanned at the entrance (`create_pairing_token()` / `resolve_pairing_token()`) or `organizer_link_account()`. Wristbands: `assign_wristband()` replaces a band with a reason, lost or damaged bands are blocked (`wristband_blocks`, `report_wristband()`, `unblock_wristband()`), and every change, including direct writes from apps published before schema 14, is kept in `wristband_events`. `merge_attendees()`, `split_ticket()`, `organizer_accounts()` for the desk. One-time while upgrading from a schema before 14: each legacy `ticket_id` becomes a `manual` ticket and wearing a band counts as checked in. |
| `migrations/0015_pass_kinds_and_door_list.sql` | Schema version 15: **pass kinds and the door list's details.** `tickets.pass_kind` and `wristband_codes.pass_kind` (free labels such as Full pass / Battle pass: same in the app, a different wristband at the door), `tickets.buyer_name` and `tickets.holder_alias` (a door list carries the buyer's name on every ticket of an order and the attendee's own answer apart), `attendees.team` and `attendees.dance_role` (organizers may set them; the import fills them, and Instagram, only where the person has none yet). `import_tickets(…, p_group)`: grouping "same email and same name = one person" can be turned off; the five-argument function is replaced. The attendee's pass also returns each ticket's pass kind and the person's team. |
| `migrations/0016_profiles_points_staff.sql` | Schema version 16: **attendees run their own public profile, personal points, admins and staff.** `app_organizers.role` = `admin` (everything; every existing organizer) or `staff` (the entrance: scan, read people, tickets, codes, blocks and band history, attach or replace wristbands; nothing else). `is_app_organizer()` now means an admin, `is_app_staff()` admin or staff; admins manage the team with `organizer_team()`, `set_organizer()` and `remove_organizer()` (never the last admin); `my_organizer_role()` tells the app which screens to show. `points_awards` (±1–1000 points per award, optional reason; organizers award with `award_points()`, read and delete awards to undo; the person's total reaches only their own pass, never the public profile). `attendees.public_name` (1–60 characters; unset = the ticket name, which the desk keeps); `update_my_profile(p_public, p_name, p_instagram)` for the signed-in account's own person (switch the profile on or off, public name, Instagram handle or link; `no_pass` without a linked person; organizers still cannot publish anyone); the pass returns the profile settings; `public_profile()` shows the public name with its schema-2 columns, and `public_profile_card(id)` returns everything the branded page shows, the team included. |
| `migrations/0017_admin_only_unlink.sql` | Schema version 17: **only an admin unlinks an app account from a person.** `unlink_my_pass()` (the app's "Not me") is dropped; `organizer_unlink_account()` (admins, /manage) records the refusal it used to record, so the account's email never links that person again by itself (`organizer_link_account()` still links them by hand). |
| `migrations/0018_friend_ticket_emails.sql` | Schema version 18: **a buyer gives their friends' tickets to the friends' emails.** `attendees.assigned_email` (with `assigned_by` / `assigned_at`): when set it replaces the ticket emails for matching, so the friend signing in with it finds the ticket and the buyer's email no longer matches it; a re-import never touches it. `my_friend_tickets()` lists, for an account linked to its own person, the other people bought with its proven emails (name, ticket types, given email, in the app or not); `set_friend_ticket_email(p_attendee_id, p_email)` gives one (empty clears it), only while that person has no account (`already_linked`) and never to one of the account's own emails (`own_email`). `request_email_claim()` follows the given email too. |
| `migrations/0019_admin_friend_email.sql` | Schema version 19: **admins handle the email a ticket was given to.** `organizer_set_assigned_email(p_attendee_id, p_email)` (admins only; staff get `organizers only`) sets, changes or clears (empty) `assigned_email` from /manage; it never links or unlinks anyone, and no email is sent. |
| `migrations/0020_points_award_client_ref.sql` | Schema version 20: **a points award sent twice counts once.** `points_awards.client_ref` (unique) is the id /manage gives each award it queues on the phone; `award_points(p_attendee_id, p_points, p_reason, p_client_ref)` does not add an award whose id is already saved, so a retry after a lost answer is safe. Without the id (apps published before schema 20) every call adds, as before. |
| `migrations/0021_door_and_score_roles.sql` | Schema version 21: **door and score team members, and points scored by scanning.** `app_organizers.role` = `admin`, `door` (schema 16's `staff`, renamed; every staff row becomes door) or `score` (only the points scanner: no list, no entrance). `is_app_staff()` = admin or door, `is_app_scorer()` = admin or score; `set_organizer()` takes the three roles (`staff` still means door). `points_settings.class_points` (one row, default 10; admins set it with `set_class_points()`). `score_class(p_code, p_session_ref, p_room, p_title, p_start, p_end, p_client_ref)` (admin or score): a wristband or desk code scanned in a class of the published schedule gives the class points once per person and class, and never in two rooms at overlapping times. `points_events` (name, points; admins manage them with `save_points_event()` / `remove_points_event()`, which keeps an event that gave points) and `score_event(p_code, p_event_id, p_client_ref)` (admins only): an event's points once per person. Scored awards are `points_awards` rows (`kind` = `class` or `event`, next to `manual`), so undoing one (deleting it) lets the person score again. The answer is a status (`scored`, `already`, `busy` with the room, `unknown`, `blocked`), never an error. `score_setup()` returns the class points and, to admins, the events. |
| `migrations/0022_score_class_window.sql` | Schema version 22: **a class gives points only around its start.** The points scanner takes the room's class whose start is within 20 minutes of now (no class picker); `score_class()` gains `p_scanned_at` (when the phone scanned, so a queued scan counts at that time; a time ahead of the project's clock reads as now; omitted = now) and answers `closed` (with the person) earlier than 20 minutes before the class starts or later than 20 minutes after. The 7-argument version is dropped. |
| `migrations/0023_door_gives_shared_ticket.sql` | Schema version 23: **the door gives a friend's ticket to the friend.** `organizer_set_assigned_email()` now also lets door staff set, change or clear the email a ticket was given to, but only for a person with no app account (`already_linked`) who holds a valid ticket whose email is on another valid ticket too (`ticket_not_shared`): one buyer, several passes. Admins keep schema 19's rights; score staff still cannot. |
| `migrations/0024_team_groups.sql` | Schema version 24: **each team's private WhatsApp group.** `team_groups` (one row per team of the published schedule: its id, its lower-cased id, name and full name, and the invite link; RLS on, no grant to the API roles). `set_team_group(p_team_id, p_names, p_url)` (admins) saves, changes or clears (empty) a team's link: only a WhatsApp group invite (`https://chat.whatsapp.com/<code>`, saved without its query string; `bad_group_link` otherwise). `team_groups()` (admins) lists them. The attendee's pass returns `team_group_url`: the group of the person's OWN team (matched on `attendees.team`), else null. **Unused since the app reads each team's WhatsApp group from the page (Schedule → Teams):** the table stays so later schema versions build on 24; nothing writes or reads it. |
| `migrations/0025_house_announcements.sql` | Schema version 25: **house announcements** (Teams & scores). `announcements.kind` gains `team`: the house's name (`team`, the push title prefix) and colour (`team_color`) stand in for the type. `team_only` sends it to that house's members only: an account linked to a person whose `team` matches one of `team_keys` (`app_in_team()` in the read policy; `team_push_subscriptions()` for the app server, service role only). Republish the app after running it: an app published before schema 25 sends a team-only announcement to every phone. |
| `migrations/0026_artist_links.sql` | Schema version 26: **an artist's link image on the public profile.** `attendees.link_image_url` (an https URL, organizer-set like `photo_url`; the attendee never sets it) is the image of a tappable box that opens the artist's `website`. `public_profile_card()` returns `link_image` next to `website`; the branded page (and the in-app card) show the box only when both are set. `/manage` offers the Website and Link image fields only for an Artist ticket, so only artists get one. Republish the app for the box to reach phones. |
| `migrations/0027_team_points.sql` | Schema version 27: **admins add points to a team's scoreboard from the app.** `adjust_team_score()` (organizers only) adds (or subtracts) points to a team's `live_scores` total, creating the row at 0 first, stamps `live_scores_meta` so open apps pick it up, and is idempotent on a `client_ref` (ledger `team_points_awards`). `team_points_presets` holds the named quick-button amounts (`save_team_preset()` / `remove_team_preset()`); `team_points_setup()` returns the presets and every team's current total. The editor no longer publishes team scores — the app owns them (`/manage` → Points → Team points). Run it, then manage scores in the app. |
| `migrations/0028_repeatable_events.sql` | Schema version 28: **a special event can be repeatable.** `points_events.repeatable` lets `score_event()` give the points on EVERY scan (a battle: Dancing in a Battle, Winning a Battle), still idempotent on `client_ref`; a once-only event (Join a Crew, party moments) keeps giving them a person once. The once-per-person unique index now skips awards carrying `points_awards.event_repeatable` (copied from the event when scored). `save_points_event()` gains a `p_repeatable` argument; `score_setup()` returns each event's flag. Run it, then mark battles repeatable in /manage → Points. |
| `migrations/0029_door_score_role.sql` | Schema version 29: **a Door + Score team role.** `app_organizers.role` gains `door_score`: the entrance (`is_app_staff()`) AND the points scanner (`is_app_scorer()`), never an admin (`is_app_organizer()` stays admin-only: no edits, deletes, imports, announcements, special events or team). `set_organizer()` takes it. Run it, then pick "Door + Score" for a volunteer in /manage → Team. |
| `migrations/0030_class_points_override.sql` | Schema version 30: **a class can give its own point amount.** `score_class()` gains `p_points` (1..1000): the scanner passes a session's own points (the published schedule's per-session `points`) so a Chore Challenge scores as a workshop worth 4, a party arrival or close worth 1; `null` keeps the global `points_settings.class_points` (a normal workshop). A `0`-point session never reaches here — the scanner drops it from the room. The 8-argument version is replaced. Run it, then set a session's points in the editor → Schedule and republish. |
| `migrations/0031_class_scan_window.sql` | Schema version 31: **a class's scan window is configurable.** `score_class` gains `p_before`/`p_after` (minutes, 0..1440, default 20) setting how long before/after `p_start` the window is open — so a **party** scores twice: an arrival scan (start → +30 min) and a closing scan (scheduled end → +2 h), each a distinct session_ref (closing ends `:close`) so the same person scores both. Default 20/20 keeps a normal class and older callers unchanged. The 9-argument version is replaced. Run it, then toggle "Party" on a session in the editor → Schedule and republish. |
| `migrations/0032_poll_votes.sql` | Schema version 32: **attendee poll votes ("Name the mascot").** A `poll` section asks a question with named options; a signed-in attendee ACCOUNT (new `is_app_account()` helper: non-anonymous, emailed-code session) casts one vote per poll, changeable later. `poll_votes` is keyed `(user_id, poll_id)` with `option_id` a stable slug; `cast_poll_vote(poll_id, option_id)` upserts (re-voting overwrites and refreshes `updated_at`), capped at 200 polls per attendee via `app_enforce_row_caps()`. Results are admin-only: attendees read only their own row, organizers read per-option tallies through `poll_vote_counts()`. |
| `migrations/0033_event_scorers.sql` | Schema version 33: **a special event can let the score team give its points.** `points_events.score_allowed` lets any points-scanner member (`is_app_scorer()`: admin, score or door + score) give that event's points through `score_event()`, not admins alone; an event without the flag stays admin-only. `score_setup()` now returns every event to an admin and only the score-allowed ones to a scorer, each with its `score_allowed` flag; `save_points_event()` gains a `p_score_allowed` argument (the schema-28 4-argument version is dropped). Existing events keep the admin-only behaviour (the flag defaults false). Run it, then mark an event "Score team can give these" in /manage → Points. |
| `migrations/0034_team_member_points.sql` | Schema version 34: **a team's score includes its members' points.** A team now scores its scoreboard total (the editor baseline plus admin adds, schema 27) PLUS the personal points of everyone on it (wristband class scans, special events, manual awards). The sum is computed when read, never stored, so points scanned before the upgrade count too. `team_member_points()` (anyone, like the scoreboard) returns the sums per lower-cased team name, and the app matches each name to its schedule team (id, name or full name); `team_points_setup()` also returns them as `members`. Every change to `points_awards` or to a person's team stamps `live_scores_meta`, so open apps refresh within a poll. Run it, then republish the app (its server.js reads the sums). |
| `migrations/0035_points_pool.sql` | Schema version 35: **the poll became a points-pool quiz.** Each option of a `poll` section carries the POINTS a correct answer earns (0 = a wrong option), plus optional per-team bonuses (`team_points`, e.g. Eledancers earn 2). A signed-in attendee ACCOUNT that has LINKED A PASS answers: a CORRECT answer adds its team-weighted points to their profile — the same `points_awards` ledger a workshop scan writes to (so they flow into the pass total and the team scoreboard) — and LOCKS; a WRONG answer earns nothing and does NOT lock, so they can try again. The weights are TRUSTED and SECRET: the editor publishes them to `pool_options` through the organizer-only `save_poll_options(poll_id, options)`, and `answer_poll(poll_id, option_id)` reads them there — the client neither sends its own points nor is told which option is correct. An award is an ordinary award tagged with `poll_ref` (a `(attendee_id, poll_ref)` unique index makes it award-once); `cast_poll_vote` is retired and `poll_votes` is written only by `answer_poll`, on a correct answer (attendees keep own-row SELECT to read their locked choice). Run it, then republish; sign in to the festival under Notifications so Publish can push the weights. |
| `migrations/0036_pool_answer_locks.sql` | Schema version 36: **a quiz answer is final.** The FIRST answer to a points-pool question locks it, right or wrong (schema 35 let a wrong answer retry). `poll_votes.correct` records whether the locked answer earned points (schema-35 rows that hold their poll's award are backfilled as correct), so the app can show the attendee's own result — wrong in red — without ever learning which option is right. `answer_poll` now returns `{status: correct|wrong|already, option_id, correct, points, total}` and stores wrong answers too (no award). Run it, then republish. |
| `migrations/0037_pool_explanations_and_text_answers.sql` | Schema version 37: **quiz explanations and free-text questions.** `pool_questions` (per poll: `kind` choice|text, the free-text `points` (default 1) and an optional `explanation`) is published by the editor through the organizer-only `save_poll_question`. `answer_poll` now returns the question's `explanation` on every status (and refuses a text question); `answer_poll_text(poll_id, answer)` stores a free-text answer ANONYMOUSLY in `pool_text_answers` (no author column), locks the question (poll_votes option `text`) and awards its points once. `my_pool_answers()` gives an attendee their own answers with explanations; the organizer-only `pool_text_answer_list()` returns `[{poll_id, answers}]` newest first for the admin app. Run it, then republish. |
| `migrations/0038_pool_votes_not_own_team.sql` | Schema version 38: **vote questions, never for your own team.** `pool_questions.kind` gains `vote`: every option is a valid pick and organizers read the per-option tallies (`poll_vote_counts`). `pool_options.team` (lower-cased, set by `save_poll_options`) names the team whose members may NOT pick that option; `answer_poll` refuses such a pick with `own_team` and stores nothing. Unlike a quiz answer a vote can be CHANGED (the single `poll_votes` row moves); the first vote earns `pool_questions.points` once (0 = none). `save_poll_question` accepts `vote`. Run it, then republish. |
| `migrations/0039_surveys.sql` | Schema version 39: **anonymous surveys that earn team points.** A `survey` section is a step-by-step questionnaire. A signed-in attendee ACCOUNT that has LINKED A PASS submits it ONCE (`submit_survey(survey_id, answers)`); the submission earns the attendee's TEAM the survey's points (default 1) on the survey's own tally — not `points_awards`, so pass totals and the live scoreboard never change. Who submitted (`survey_submissions`: account, team, points, a date only) is kept apart from the answers (`survey_responses`: a random id, the survey and the answers — no user, team or time), so the admin report can't pair them. `survey_status(survey_id)` tells the app up front whether the attendee may answer (`open` / `submitted` / `closed` / `no_pass`). The editor publishes each survey (title, points, open, definition) through the organizer-only `save_survey`; the organizer-only `survey_report()` returns every survey with its per-team tally and the answers in random order for /manage → Stats. Run it, then republish. |
| `migrations/0040_surveys_without_sign_in.sql` | Schema version 40: **surveys need no sign-in.** Any attendee session — the anonymous one the app gives every phone, or a signed-in account — submits a survey once (`submit_survey` now checks `is_trusted_attendee_session`); the answers are stored without an author as before. Only a signed-in ACCOUNT with a LINKED PASS earns its team the survey's points, the first time; other submissions are kept with 0 points and no team (`counted` in the reply says which). `survey_status` answers any session (no more `no_pass`); `survey_report` tallies team points from the counted submissions only and adds `counted`. Run it; no republish needed. |
| `migrations/0041_parallel_answers_and_class_scan_bounds.sql` | Schema version 41: **no double answers, bounded class scans.** A quiz or text answer sent twice at once (two taps) is stored once: the losing request returns `already` with the stored answer, earns nothing and never reveals whether its own option was right; a parallel first vote moves the vote. `score_class` caps a session's own amount at `points_settings.class_points_max` (default 50; raise it with `update public.points_settings set class_points_max = <n>;`), allows a window of at most 180 minutes either side, a slot of at least 5 minutes, and treats a scan dated more than 12 hours back as 12 hours ago. Function signatures unchanged; no republish needed. |
| `migrations/0042_quiz_base_points_and_survey_limits.sql` | Schema version 42: **quiz correctness from the option's own points, survey limits.** `answer_poll`: an option is correct when its own `points` are above 0; a team's positive value only replaces the amount for that team (0 or no value = the normal points), so a team row left at 0 no longer turns a right answer wrong and a team value on a wrong option no longer makes it right. `submit_survey` keeps only answers that match the published definition (unknown keys and invalid values are dropped; an empty payload = `bad_answers`, a non-empty one with no matching answer = `stale_answers`), stops at 5000 responses per survey (`survey_full`; `survey_status` reports `full`) and counts under a row lock on the survey. `survey_report` returns per survey `responses_total`, the team tallies and only the latest 1000 responses (`truncated` when there are more), ordered by the new `survey_responses.seq` (rows stored before the upgrade are numbered in storage order, so among them "latest" is approximate). Function signatures unchanged. Run it, then **republish** (the app's survey shows a closed or full survey before the first question). |
| `setup.sql` | **Generated.** Every migration concatenated into **one transaction** (each file's own `begin;`/`commit;` is stripped and the bundle is wrapped once, so a run that fails partway changes nothing), ending with a first-organizer line. Rebuild it with `node scripts/build-app-setup-sql.mjs`. CI runs the script with `--check` and the vitest drift test fails if it is stale. |
| `tests/` | Real-PostgreSQL authorization tests. `npm run test:db:security` runs them in their own database: `rls.sql` after a fresh setup (applied twice), `rerun.sql` after a third run on real data, `identity.sql`, `door-list.sql`, `profile.sql`, `points-pool.sql`, `surveys.sql`, `friends.sql` and `scoring.sql` after it (ticket imports, account links, wristbands, the points pool and the door list's details, case by case), `partial-rerun.sql` after a run that fails partway (it must change nothing), `upgrade-from-5*.sql` … `upgrade-from-39*.sql` for a project at that schema, each upgraded to the current setup. |

The editor's **Copy setup SQL** button copies `setup.sql`, with the first-organizer
line filled in with the signed-in admin's email.

## Set up a festival project

1. **Create a project** at [supabase.com/dashboard](https://supabase.com/dashboard). Use one project per festival, in a region close to the attendees.
2. **Enable anonymous sign-ins** under Authentication → Sign In / Providers → *Allow anonymous sign-ins*.
3. **Enable Email sign-in for organizers.** The Email provider is on by default; keep it on.
   - Keep **Confirm email** on (Authentication → Sign In / Providers → Email). With it off, anyone can sign up an organizer's address with a password, or an attendee can put it on their account, without access to the mailbox. *Check setup* fails while it is off.
   - Keep **Secure email change** on (same page). A password session for an address (someone signed it up with a password before its owner) cannot read or write any app row, but it can still use Supabase's own `/auth/v1/user`: read the email and display name, rename the display name, and start an email change. With *Secure email change* off only the **new** address confirms that change, so that person could move the user to an address they control and then sign in with a code: with the Accounts plugin, that is the attendee's account, with its bookmarks and devices. With it on, the current address must confirm too. `/auth/v1/settings` does not expose it, so *Check setup* can only remind you.
   - The code is checked in place (`verifyOtp`), so no redirect URL is involved. You do **not** need to add the editor's origin under Authentication → URL Configuration.
4. **Send organizer emails from Social Dance Central.** Supabase's built-in email only reaches members of your Supabase organization and sends 2 emails per hour, so other organizers would never get their code. Admin → App backend → *Organizer sign-in emails* has copy buttons for every value.
   - In [Resend → API keys](https://resend.com/api-keys), create a key named after the festival with *Sending access* for `socialdancecentral.com`.
   - In Supabase, Authentication → Emails → **SMTP Settings** → *Enable custom SMTP*:

     | Field | Value |
     |---|---|
     | Sender email | `noreply@socialdancecentral.com` |
     | Sender name | `<App name> · Social Dance Central` |
     | Host | `smtp.resend.com` |
     | Port | `465` |
     | Username | `resend` |
     | Password | the Resend API key (enter it in Supabase only) |

   - Supabase then allows 30 emails per hour. Raise it under Authentication → Rate Limits if many organizers sign in at once.
5. **Send a code, not a link: update TWO templates.** Supabase uses a different email template the first time an email signs in and every time after that, and both defaults contain only a link. In Authentication → Emails → **Templates**, paste the subject and body from *Copy subject* / *Copy email body* (the body contains `{{ .Token }}`) into **both**:
   - **Confirm signup**: the first sign-in of each organizer email creates the user and uses this template.
   - **Magic Link**: every later sign-in uses this one. Forget it and organizers get a code once, then only links.

   Got a link instead of a code? The email's title tells you which template is still the default:

   | Email says | Template to fix |
   |---|---|
   | "Confirm your email address" | Confirm signup |
   | "Your sign-in link" / "Magic Link" | Magic Link |

   Paste the body into that template, save, wait a minute (Supabase blocks repeat requests for the same email) and request a new code.
6. **Run the setup SQL.** In the editor, go to Admin → App backend → *Copy setup SQL*. Paste it into the project's SQL Editor and run it. It creates the tables with RLS on, and makes you the first organizer.
   - To add more organizers later: `insert into public.app_organizers (email) values ('someone@example.com');`
     If that address already signed in to the app as an attendee (Accounts plugin), the app signs it out the next time it opens or renews its sign-in, and says why. Organizers use another address for their own attendee account.
7. **Paste the public settings** in Admin → App backend: the *Project URL* (`https://<ref>.supabase.co`) and the *anon / publishable key*. Both are public by design and are built into the published app.
   - The editor refuses a secret key in the public-key field.
8. **Generate push keys** in Admin → App backend. The private key is shown **once**. Copy it, together with the project's service key, into the published app's **Railway variables**:
   - `APP_SUPABASE_SERVICE_KEY`: the project's secret key. In Supabase: Project Settings → API Keys → **Secret keys**, copy the default key (`sb_secret_…`) or create one; projects without that tab use Legacy API keys → `service_role`. In Railway: the app's service → Variables → New Variable, paste without quotes; Railway redeploys. **Secret.**
   - `VAPID_PRIVATE_KEY`: the push private key. **Secret.**
   - `VAPID_SUBJECT` (optional): `mailto:you@example.com`. Not secret.

   Only the push public key is saved on the page.
9. **Publish** the site, enter its address in Admin → App backend → **Published app address** (the Railway address or the app's own domain, `https://` origin only; *Use the site address* fills it from the canonical URL), then press **Check setup**. Only an SDC admin can set this address. It is also the **only** place the Notifications tab sends the organizer's sign-in for *Send now* and *Clean stale subscriptions*; until it is set, announcements are still saved and the app's minute timer sends them. The editor calls the published app's `GET /api/v1/app-backend/health` and shows a checklist:
   - backend configured
   - service key valid
   - public key valid
   - anonymous sign-ins on
   - email sign-in on
   - Confirm email on
   - schema version
   - RLS on every app table
   - push key pair matches

   The check never returns secrets. Below the checklist it also lists **advice** read from the project's public auth settings (`GET /auth/v1/settings`): the reminders in *Before the festival* below and *Secure email change* (step 3), and a warning if *Allow new users to sign up* is off. Advice never fails the check.

## Attendee accounts (Accounts plugin)

With the **Accounts** plugin on (Admin → App mode → Plugins), attendees may sign in from the account button on the app home. Signing in is optional: without it an attendee stays an anonymous identity, as before.

- **Signing up is signing in.** The attendee enters their email; the project emails a code and a link (the first email of a new address creates the account, using the *Confirm signup* template). A new account is then asked for a display name (stored in the user's metadata).
- **Code and link.** On an iPhone the app on the home screen keeps its own storage, separate from Safari, so a link opened from Mail signs Safari in, not the installed app; the code works everywhere. The link is `{{ .SiteURL }}#sdc-login={{ .TokenHash }}`: it always opens the project's **Site URL** (set by the admin to the published app, step 2 below), never the address the requester asked for (`{{ .RedirectTo }}`, which anyone requesting a code picks within the Redirect URL allow-list, so one extra allow-list entry someone else controls would hand them a victim's link). Opening it **never signs in by itself**: the app asks first ("Sign in to this app as …?") and uses the link only on that tap, so a mail scanner that runs the page does not use it up, and a link someone else sends cannot sign a phone into their account. When the code was not requested from this app on this phone (another phone, an organizer screen, someone else's link) the app says so before the tap; a link that signs in another address than the one requested here is refused. A phone already signed in to an account is never switched silently: it asks first, checks the link, and only a link that signs in is followed by the sign-out of the current account (its saved schedule is removed). An expired, refused or unchecked link leaves the phone signed in, with its schedule.
- **Every device of an account gets everything.** A device that signs in registers its push subscription again under the account (the endpoint moves from the device's anonymous identity) and merges its bookmarks into the account's. Announcements and bookmark reminders then reach every device of the account. A new device is never refused: past 10 devices, the least recently seen ones are dropped. Tabs of the app on one phone (and the installed app beside a browser tab) share one sign-in.
- **Sign-out** affects this device only (`scope=local`): its saved schedule and the reminders it already showed are removed (shared phones), its push subscription leaves the account at once (registered to a new anonymous attendee, or deleted when no anonymous sign-in is possible), and it keeps receiving announcements.
- **Code sign-ins only** (schema 12): bookmarks and devices of an account are only readable and writable from a session started with an emailed code or link, or by an anonymous attendee. Someone who pre-registered an attendee's address with a password gets none of these rows, even after the attendee signed in with a code (keep *Secure email change* on, step 3 above, so they cannot move the account to their own address either).
- **Not with an organizer's address.** An organizer's code session is a full organizer session, and the app keeps an attendee's sign-in in the page's storage, where any Script or Shortcode block on the site could read it (`/manage` keeps organizer sign-ins in memory for that reason). So after every code or link the app asks the project `is_app_organizer()` with the new session; for an organizer's address it ends that session at once (logout, this session only) and says "This address is an organizer address: use another email for the app". The phone stays the anonymous attendee it was. If the check cannot be made (no connection), the sign-in is refused the same way, and as the code or link is used up by then, the app asks for a new code. An address can also be added to `app_organizers` after it signed in here, so the app asks `is_app_organizer()` again for a signed-in account every time the app opens and every time it renews the sign-in: an organizer's address is then signed out like a sign-out (logout, this session only) and the app says why. When that check cannot be made, the phone stays signed in and the app asks again later. Organizers use another address for their own attendee account.

Setup (Admin → App backend → *Organizer sign-in emails*, step 3, has copy buttons):

1. **Templates:** copy the email body again after switching Accounts on. Paste it into **both** *Confirm signup* and *Magic Link*: it adds the sign-in link next to the code. Organizers keep using the code.
2. **Authentication → URL Configuration:** set **Site URL** to the published app's address (the sign-in link is built from it), and add `<that address>/**` under **Redirect URLs**. Add no other Redirect URL. A body copied before November 2026 (its link starts with `{{ .RedirectTo }}`) still works; copy the body again and paste it into both templates to switch it to the Site URL.
3. **Code length and expiry:** see *Sign-in codes: length and expiry* below (8 digits, 10–15 minutes).
4. **Rate limits:** every attendee who signs in gets one email. Raise *Rate limit for sending emails* before the festival; once the hourly limit is reached, nobody gets a code until the hour is over.
5. Do **not** enable the *Before User Created* hook below: it refuses every address that is not an organizer, so attendees could not create accounts.

## Before the festival: Supabase limits and email abuse

These settings live in Supabase's dashboard, not in the schema. None can be set from `setup.sql` and none is exposed by `/auth/v1/settings`, so *Check setup* can only remind you.

### Sign-in codes: length and expiry

By default Supabase emails a **6-digit** code that stays valid for **an hour**, and it has no per-address lockout: only the per-IP limit on verify attempts slows down someone guessing a code. The Accounts plugin multiplies the number of codes in flight. Before the festival, in Authentication → Sign In / Providers → **Email**:

- set **Email OTP Length** to **8**;
- set **Email OTP Expiration** to **600–900** seconds (10–15 minutes).

The app, `/manage` and the editor accept codes of 6 to 10 digits, and the email template shows whatever `{{ .Token }}` holds, so nothing else changes. Codes already sent keep their old length until they expire.

### Many attendees on one wifi (anonymous sign-ins per IP)

Supabase limits **anonymous sign-ins per IP address**, 30 per hour by default (Authentication → Rate Limits → *Rate limit for anonymous users*). Every attendee gets an anonymous account the first time they turn notifications on, so at a venue where hundreds of phones share one wifi (one public IP) the 31st person in the hour gets "Anonymous sign-in is not available" and notifications silently do not turn on.

- **Raise it before the festival** to a number above the expected attendees per hour at the busiest moment (for example 500 to 1000). Then ask someone on the venue wifi to turn notifications on.
- Attendees on mobile data have their own IPs and are unaffected. Retrying later also works: the limit is hourly.

### Anyone can ask the project to send an email (OTP / sign-up abuse)

The organizer sign-in asks for a code with the project's public key, and `/auth/v1/otp` creates the user if the address is new. Anyone who has the (public) key can therefore request a code for **any** address: it uses up the project's email quota (30 per hour on the custom SMTP above) so real organizers cannot get their code, and it sends mail from the festival's sender name to people who never asked.

Mitigations, strongest first:

1. **Rate limits.** Authentication → Rate Limits: lower *Rate limit for sending emails* and *Rate limit for sign-ups and sign-ins* to what you need, so abuse can use the quota only briefly. Supabase also allows one OTP per address every 60 seconds.
2. **Optional: refuse sign-ups for addresses that are not organizers** with a *Before User Created* hook. **Not with the Accounts plugin**, which needs attendees to sign up with their own email. This is deliberately **not** part of `setup.sql`: a hook is switched on in the dashboard, so it cannot be applied by the SQL alone, and it changes how organizers are added (an organizer's address must be in `app_organizers` **before** their first sign-in, which is already the rule above). Run this once in the SQL editor, then enable it under Authentication → Hooks → *Before User Created* → *Postgres function* → `public.hook_before_user_created`:

   ```sql
   create or replace function public.hook_before_user_created(event jsonb)
   returns jsonb
   language plpgsql
   stable
   security definer
   set search_path = public, pg_temp
   as $$
   begin
     -- Anonymous attendees have no email: always allowed.
     if coalesce(event -> 'user' ->> 'email', '') = '' then
       return '{}'::jsonb;
     end if;
     if exists (select 1 from public.app_organizers where email = lower(event -> 'user' ->> 'email')) then
       return '{}'::jsonb;
     end if;
     return jsonb_build_object('error', jsonb_build_object(
       'message', 'This address is not an organizer of this app.', 'http_code', 403));
   end;
   $$;
   revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
   grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
   ```

   With the hook on, a code request for an unlisted address creates no user and sends no email. Try it on a scratch project first, and check that an organizer and an anonymous attendee can still sign in.
3. **Do not** switch off *Allow new users to sign up* as a shortcut: it also refuses anonymous sign-ins, so no attendee could turn notifications on. *Check setup* warns when it is off.

## Generating wristband codes for the printer (schema 4)

In the editor, open the app's **Notifications** tab (next to Schedule), switch on **QR code wristbands** (admins), then:

1. **Festival sign-in**: sign in with an organizer email (the code arrives by email, see steps 4–5 above).
2. **Wristband address**: the https address printed in every QR code, e.g. `https://social.yourfestival.com`. Use the app's final domain: printed codes can't change. A hosting address such as `*.up.railway.app` is flagged.
3. **Code lists**: name a batch, choose how many codes (up to 5,000) and press **Generate codes**. Every code is stored in `wristband_codes` first, so no code is ever issued twice. For each batch:
   - **CSV** (`code,qr_text,batch`) for printers that create the QR codes: print `qr_text` as the QR code and `code` under it.
   - **Print sheet**: an A4 grid of ready-made QR codes (error correction level Q, quiet zone included) with the code under each. Print it or *Save as PDF* for printers that want artwork.
   - **Delete** removes a batch that was never printed (disabled once any of its wristbands is attached).

The `/manage` scanner then warns when a valid-looking code isn't from any generated batch.

## Wristbands and the management screen (schema 2)

Switched on per app by an SDC admin: Admin → App mode → Plugins → **QR code wristbands**. The
switch stays locked until the App backend group below holds a valid project URL and anon key,
and the export only ships the screen and the profile page when both the plugin and the backend
are set.

Each wristband carries a QR code whose text is a link to the published app:
`HTTPS://<app host>/<wristband id>` (uppercase so the QR stays in its compact alphanumeric
mode; the id rules live in `src/lib/public/wristband-id.ts`: 8 Crockford base32 characters,
the last one a check character). The same text serves two readers:

- **A phone camera** opens the link. The published app's `server.js` answers `GET /<wristband id>`
  with a small server-rendered **public profile page** (name, photo, bio, Instagram, website) from
  `public_profile()` below — nothing else, and nothing for a private or unknown id (404). Profiles are **private by default** (schema 6); only the attendee will be able to make theirs public, once attendees can sign in.
- **The management screen** at `/manage` in the published app (organizers only). An organizer
  signs in with an emailed code, loads the attendee list once, and scans wristbands with the
  phone camera (native `BarcodeDetector`, jsQR fallback): a known wristband shows who wears it,
  a new one asks which attendee (or a new one) to attach it to. The scanner only extracts the id
  from the link. Attendees can also be added, searched and edited there. To install it on an
  Android phone next to the attendee app, give it its own address (Admin → App backend → Staff
  app address); `/manage` then opens there.

Attendee writes go straight from the organizer's phone to the project with the organizer's own
JWT, so the `attendees` RLS policies (`is_app_organizer()`) are the whole authorization.

## Session reminders (schema 7)

With the **Notifications** and **My schedule** plugins on and a festival **Time zone** set
(Settings → Time zone, `app_timezone`), an attendee who turned notifications on gets a push
10 minutes before every session they bookmarked.

- **Bookmarks stay on the phone.** While the attendee's push subscription is registered, the app
  mirrors them into `bookmarks` (`<schedule section id>/<session id>`): a full sync on app start
  and on enabling, then after each change. Turning notifications off deletes the copy.
- **The export bakes the reminder plan** into `server.js`: every session with a start time on a day
  with a date, as an instant in the festival time zone. Times before 06:00 belong to the previous
  festival night. A time that does not exist on the spring-forward night moves forward (02:30 →
  03:30). A time that happens twice on the fall-back night takes the first one.
- **`server.js` reminds on its minute timer**, in the same pass as announcements. It picks the
  sessions starting within 10 minutes and not started yet, so a missed minute or a restart still
  reminds before the start, never after. It claims them with `claim_session_reminders()` before
  sending, so nothing is sent twice. The push expires when the session starts.
- Without a time zone, reminders are off and the editor says so.
- **Claimed in chunks** (schema 9): `claim_session_reminders()` returns at most 500 rows per call, and
  the server sends each chunk before it claims the next, until a chunk comes back short. A chunk that
  reached no one (the push services refused our credentials, or the subscriptions could not be loaded)
  is given back with `release_session_reminders()`, so the next pass retries it before the start.

## Push keys and refused sends (schema 9)

A push subscription only works with the push key pair (VAPID) it was made with. The app registers the
push public key with each subscription. When a push service refuses a send (HTTP 401/403), `server.js`:

- **deletes** the subscription if it was made with another key (left behind by *Regenerate push keys*);
- deletes a subscription of **unknown** key (registered before schema 9) if the same push service
  accepted another send in the same pass;
- treats refusals of subscriptions made with the **current** key as its own configuration error
  (`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, clock): after five of them with nothing delivered, or when all
  of them are refused, the pass stops, logs one error, and gives the announcement (or reminder chunk)
  back, so it goes out once the configuration is fixed.

An announcement is claimed only after the subscriptions loaded, so a failed load never loses it.
Attendees' apps record their key automatically the next time they open.

**Live scores (Teams & scores).** With a valid app backend, the editor's *Publish scores* calls `publish_live_scores()` (schema 13) with the ORGANIZER's session: in one transaction it writes `live_scores` (team points) and stamps the single `live_scores_meta` row with the project's clock. On a project still at schema 12 the editor falls back to separate requests (upsert, delete the teams that left, re-insert the meta row). More than 200 teams, or a team outside the bounds (points beyond ±1e9, an id over 80 characters), are refused before anything is written, as on the media-CDN path (never left out: that would delete the team from the scoreboard). The published app's `GET /api/live-scores` reads both tables with the public anon key (no Railway secret needed): the publish time, the points, then the time again, and it serves them only when both times match (otherwise it keeps its last copy until the next refresh), so a publish that lands mid-read never pairs a new time with the previous points. The editor's server is not involved. Sites without a valid backend keep the media-CDN path. Teams & scores does not need the Notifications plugin, only the backend. Where a published app reads its scores is fixed by its build: an app published before the backend was connected (or before #663) keeps reading the media CDN until it is republished, so with a valid backend *Publish scores* also writes the CDN copy (when the editor has media storage), only after the festival project accepted the points (a refused publish reaches no app), and its message says where the points went. Republish to switch such an app to the festival project. The reverse (an app published with a backend that was removed later) needs a republish too.

## Security model

| Who | How they authenticate | Can |
|---|---|---|
| Visitor without a session (`anon`) | public anon key | read published announcements, live scores, schema version; look up one **public profile** by exact wristband id (`public_profile()`) |
| Attendee (anonymous user, role `authenticated`) | anonymous sign-in | the above; read, insert and delete **their own** bookmarks and push subscriptions; (re)claim a push endpoint they present, with the push key it was made with (`register_push_subscription`) |
| Attendee account (Accounts plugin, role `authenticated`) | email code or link only: a session whose `amr` contains `otp` (`is_trusted_attendee_session()`, schema 12) | the same as an anonymous attendee, for the account's own rows from every device; past 10 devices the least recently seen are dropped. A password session for the same user reads and changes none of these rows, but still reaches GoTrue's `/auth/v1/user` (email, display name, an email change: keep *Secure email change* on). An organizer's address is refused at sign-in and its session ended (the app checks `is_app_organizer()` first). An address made an organizer later is signed out the next time the app opens or renews the sign-in, so an organizer token stays in the app's storage at most until then |
| Organizer | email code only: a **confirmed**, **non-anonymous** user whose email is in `app_organizers`, in a session started with an emailed code (`is_app_organizer()`, schema 8) | the above; read every announcement, including scheduled ones; insert, update and delete announcements (`title`, `body`, `url`, `publish_at` and, from schema 10, `kind` only); write live scores (from schema 13 in one transaction, `publish_live_scores()`); read delivery logs; read, insert, update and delete **attendees** (not their bookkeeping columns, and never `profile_public`) |
| App server (`server.js`) | `APP_SUPABASE_SERVICE_KEY` (bypasses RLS) | everything: sending pushes, writing delivery logs and reminder bookkeeping (`claim_session_reminders()` / `release_session_reminders()`, service role only) |

- RLS is on for every table. Supabase's default `ALL` grants to `anon` and `authenticated` are revoked and replaced with the minimal grants above.
- `app_organizers`, `reminders_sent`, `app_rls_status()`, `claim_session_reminders()` and `release_session_reminders()` are service-role only.
- Organizers cannot set `sent_at` or `created_by` on announcements, nor `profile_public` on attendees (column-level grants).
- Push subscriptions only accept endpoints of the browsers' push services (FCM, Mozilla, Apple, Windows), and the app server never sends anywhere else.
- Anonymous sign-ins make accounts cheap, so per-attendee rows are capped by triggers: 1000 bookmarks and 10 push subscriptions per attendee.
- `is_app_organizer()` reads `auth.users`, so an unconfirmed sign-up that only claims an organizer's address does not count. The same applies to a forged `is_anonymous` claim.
- **Organizers must sign in with a code** (schema 8). A confirmed email does not prove that the person signing in controls the mailbox: if someone signs up an organizer's address with a password before the organizer's first sign-in, Supabase confirms the address when the organizer later signs in with a code and keeps that password. So `is_app_organizer()` also requires the current session to have been started with an emailed code: the access token's `amr` claim contains `{"method": "otp"}` (it survives token refreshes). A password sign-in (`"password"`) or an anonymous attendee who later added an email (`"anonymous"`) is never an organizer, even for a listed address. A user who has a password is not refused as such, so nobody can lock an organizer out by pre-registering their address.
- **Add organizers, then have them sign in once, right away.** An address listed in `app_organizers` whose owner has never signed in has no auth user yet. Any signed-in user may ask Supabase to change their own email; if someone changes theirs to that organizer address and the organizer then clicks the unsolicited "Confirm email change" link Supabase sends, that user becomes a confirmed holder of the address and, with a code session, passes `is_app_organizer()`. Once the organizer's own user exists, the address can no longer be taken. So add an organizer only when they are ready to sign in, tell them never to confirm an email change they did not ask for, and remove addresses that will not be used. (This is not enforced in the schema: hosted Supabase does not let `setup.sql` put triggers on the `auth` schema.)
- **Attendee rows need the same kind of session** (schema 12). The pre-registration works on any attendee address too, so every bookmarks and push-subscription policy, and `register_push_subscription()`, require `is_trusted_attendee_session()`: an anonymous session, or one started with an emailed code or link (`amr` contains `otp`; the published app's `/auth/v1/verify` issues it for both). The account itself stays usable from every code sign-in.

## Changing the schema

Add `migrations/000N_<name>.sql`. It must be idempotent and must
`insert into public.app_schema_version (version) values (N)`. It must have exactly one top-level
`begin;` and one `commit;` line, and nothing PostgreSQL refuses inside a transaction (`create index
concurrently`, `vacuum`, `alter type … add value`): `setup.sql` runs every migration in one transaction,
and the builder refuses such a file. To replace a function with a different signature, drop the old one
in the new migration (as schema 9 does): an earlier migration re-creates it on every run.
Grant every new table explicitly to each role that needs it, **including `service_role`**: Supabase no longer grants new public tables automatically, and the test database (`tests/bootstrap.sql`) behaves the same way. Then:

1. Bump `EXPECTED_APP_SCHEMA_VERSION` in `server/shared/app-backend.ts`. If you add a table, also add it to `APP_BACKEND_TABLES`.
2. Rebuild `setup.sql` with `node scripts/build-app-setup-sql.mjs`.
3. Extend `tests/rls.sql` for the new rights and `scripts/__tests__/app-setup-sql.test.ts`. If the migration changes existing rows or behaviour, add an `upgrade-from-<N-1>-fixture.sql` / `upgrade-from-<N-1>.sql` pair (see the schema 5 and 6 ones) and wire it into `scripts/test-db-security.sh`. Run `npm run test:db:security`.
4. Add the migration to the Contents table above.

Published apps report `outdated` until the festival project runs the new setup SQL, and `newer` when the project is ahead of the published app.
