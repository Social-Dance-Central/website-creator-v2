# Festival app backend (`supabase-app/`)

Each festival app (a site in **app mode**) can have its own **app backend**: a separate
Supabase project that belongs to that festival. It stores attendee data:

- anonymous attendee identities (Supabase anonymous sign-ins; no account, no email)
- push subscriptions (standard VAPID Web Push)
- synced bookmarks ("my schedule"), and the reminders already sent for them
- announcements (the in-app inbox) and their delivery logs
- live team scores (Teams & scores)
- the list of **organizers**, who can write announcements and scores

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
| `setup.sql` | **Generated.** Every migration concatenated, ending with a first-organizer line. Rebuild it with `node scripts/build-app-setup-sql.mjs`. The vitest drift test fails if it is stale. |
| `tests/` | Real-PostgreSQL authorization tests. `npm run test:db:security` runs them in their own database. |

The editor's **Copy setup SQL** button copies `setup.sql`, with the first-organizer
line filled in with the signed-in admin's email.

## Set up a festival project

1. **Create a project** at [supabase.com/dashboard](https://supabase.com/dashboard). Use one project per festival, in a region close to the attendees.
2. **Enable anonymous sign-ins** under Authentication → Sign In / Providers → *Allow anonymous sign-ins*.
3. **Enable Email sign-in for organizers.** The Email provider is on by default; keep it on.
   - Organizers sign in with a one-time **code**, not a link. Edit Authentication → Emails → *Magic Link* so the template includes the code: `{{ .Token }}`.
   - The code is checked in place (`verifyOtp`), so no redirect URL is involved. You do **not** need to add the editor's origin under Authentication → URL Configuration.
4. **Run the setup SQL.** In the editor, go to Admin → App backend → *Copy setup SQL*. Paste it into the project's SQL Editor and run it. It creates the tables with RLS on, and makes you the first organizer.
   - To add more organizers later: `insert into public.app_organizers (email) values ('someone@example.com');`
5. **Paste the public settings** in Admin → App backend: the *Project URL* (`https://<ref>.supabase.co`) and the *anon / publishable key*. Both are public by design and are built into the published app.
   - The editor refuses a secret key in the public-key field.
6. **Generate push keys** in Admin → App backend. The private key is shown **once**. Copy it, together with the project's service key, into the published app's **Railway variables**:
   - `APP_SUPABASE_SERVICE_KEY`: the project's `service_role` / secret key (Project Settings → API keys). **Secret.**
   - `VAPID_PRIVATE_KEY`: the push private key. **Secret.**
   - `VAPID_SUBJECT` (optional): `mailto:you@example.com`. Not secret.

   Only the push public key is saved on the page.
7. **Publish** the site, then press **Check setup**. The editor calls the published app's `GET /api/v1/app-backend/health` and shows a checklist:
   - backend configured
   - service key valid
   - public key valid
   - anonymous sign-ins on
   - email sign-in on
   - schema version
   - RLS on every app table
   - push key pair matches

   The check never returns secrets.

## Security model

| Who | How they authenticate | Can |
|---|---|---|
| Visitor without a session (`anon`) | public anon key | read published announcements, live scores, schema version |
| Attendee (anonymous user, role `authenticated`) | anonymous sign-in | the above; read, insert and delete **their own** bookmarks and push subscriptions; (re)claim a push endpoint they present (`register_push_subscription`) |
| Organizer | email code; a **confirmed**, **non-anonymous** user whose email is in `app_organizers` (`is_app_organizer()`) | the above; read every announcement, including scheduled ones; insert, update and delete announcements (`title`, `body`, `url`, `publish_at` only); write live scores; read delivery logs |
| App server (`server.js`) | `APP_SUPABASE_SERVICE_KEY` (bypasses RLS) | everything: sending pushes, writing delivery logs and reminder bookkeeping |

- RLS is on for every table. Supabase's default `ALL` grants to `anon` and `authenticated` are revoked and replaced with the minimal grants above.
- `app_organizers`, `reminders_sent` and `app_rls_status()` are service-role only.
- Organizers cannot set `sent_at` or `created_by` (column-level grants).
- Anonymous sign-ins make accounts cheap, so per-attendee rows are capped by triggers: 1000 bookmarks and 10 push subscriptions per attendee.
- `is_app_organizer()` reads `auth.users`, so an unconfirmed sign-up that only claims an organizer's address does not count. The same applies to a forged `is_anonymous` claim.

## Changing the schema

Add `migrations/000N_<name>.sql`. It must be idempotent and must
`insert into public.app_schema_version (version) values (N)`. Then:

1. Bump `EXPECTED_APP_SCHEMA_VERSION` in `server/shared/app-backend.ts`. If you add a table, also add it to `APP_BACKEND_TABLES`.
2. Rebuild `setup.sql` with `node scripts/build-app-setup-sql.mjs`.
3. Extend `tests/rls.sql` and `scripts/__tests__/app-setup-sql.test.ts`.

Published apps report `outdated` until the festival project runs the new setup SQL, and `newer` when the project is ahead of the published app.
