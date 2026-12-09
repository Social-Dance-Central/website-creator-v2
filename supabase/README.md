# Database reference

An index of what the migrations under `supabase/migrations/` currently define. Migrations are
applied in filename order (`YYYYMMDDHHMMSS_snake_case_description.sql`), and functions and policies
are freely replaced by later files — so "which migration owns this?" is not answerable by reading
the schema file at the top of the directory.

Everything here is derived from the migration text with the `rg` commands quoted in each section, so
it is regenerable. **It is a map, not the source.** Confirm any behavioral claim against the owning
migration and, for anything security-relevant, against `supabase/tests/`.

**Migrations auto-apply on deploy** via the Supabase GitHub integration (watches
`supabase/migrations/`) — there is no manual `supabase db push` step in the pipeline, and a merged
migration runs against the environment automatically. A handful of older migration file headers say
"APPLY MANUALLY"; that wording is stale — ignore it. See [`AGENTS.md`](../AGENTS.md#change-the-database)
for the full mechanics, including the silent-skip hazard on duplicate version prefixes.

Current as of migration `20261209150000_add_class_schedule_section_type.sql` (81 migrations).
`scripts/__tests__/supabase-readme-current.test.ts` fails when this line does not name the newest file in
`supabase/migrations/`, so extend this index in the same PR that adds a migration.

---

## Versioned saves and remediation overrides

Collaboration (Y.docs) is the sole write path. The server-side collab projection writes the
normalized rows through the service-role `save_full_page_service` (no expected revision —
last-projection-wins) with explicit deletion tombstones; missing sections/translations are
preserved and foreign section IDs abort the transaction (SQLSTATE `42501`). Orphan section
translations (whose section is no longer live) are skipped rather than aborting the save. The
legacy authenticated writer `save_full_page_v2` (and its `save_full_page_v2_legacy_writer`
implementation) have been removed — the editor client no longer writes directly, and edit
authorization now lives at the collab connection boundary (`onAuthenticate` →
`user_can_edit_page`); see `supabase/tests/security.sql` and `supabase/tests/collab-authority.sql`. Settings still
replace their complete row. The legacy `save_full_page` raises a reload-required error;
`import_full_page` is removed.

The generated inventory below predates the remediation migrations; these later definitions take
precedence over its function and RLS rows:

| Migration | Current changes |
| --- | --- |
| `20260910000002_tenant_write_permissions.sql` | Removes import and email-bootstrap functions; splits viewer read/write policies, adds consistent admin policies and foreign-key indexes; updates page-access authorization. |
| `20260910010000_versioned_page_saves.sql` | Defines versioned saves and revision triggers; retires the unsafe legacy save entrypoint. |
| `20260910020000_page_navigation_constraints.sql` | Enforces page status and navigation-tree validity. |
| `20260910030000_section_page_identity.sql` | Rejects moving existing section IDs between pages. |
| `20260910040000_navigation_modes.sql` | Constrains optional navigation and hidden-location values. |
| `20260911010000_allow_blog_landing_page.sql` | Replaces `validate_page_navigation`: allows the editable `/blog` landing alongside `/blog/:slug` articles, preserving all other route/tree constraints and existing content. |
| `20260911020001_page_route_rules.sql` | A route-owning section may have no slug (a draft page that renders nowhere); a slug that is present must match `^[a-z0-9]+(-[a-z0-9]+)*$`, avoid the reserved routes (`api`, `assets`, `media`, `edit`, `sign-in`, `auth`, `p`) and be unique on the page — empty slugs never collide. Messages name the slug and the page. Same-page parents, cycles and the five-level depth limit are unchanged. |
| `20260911030000_navigation_trigger_perf.sql` | Re-declares `validate_page_navigation` (performance-motivated trigger changes) while preserving the route-rule behavior above. Superseded at head by `20261102174200`. |
| `20260915130000_authz_definer_execute_hardening.sql` | Closes the SECURITY DEFINER "boolean oracle": revokes the arbitrary-uid predicates (`has_role`, `user_can_access_page`, `user_can_edit_page`) from `PUBLIC, anon, authenticated`; adds self-scoped `current_user_can_access_page(uuid)` / `current_user_can_edit_page(uuid)` wrappers (bound to `auth.uid()`) and repoints every RLS policy at them; grants the write predicate to `service_role` (worker) and re-grants each remaining definer RPC to only the role that calls it (`authenticated` for the editor RPCs, `service_role` for the export path). |
| `20260916000000_security_hardening_followup.sql` | Pins `search_path = public, pg_temp` on `has_role`/`is_admin` (logic unchanged) and drops the deprecated, unused `page_settings.password_hash` column. Re-declares `has_role`/`is_admin` via `CREATE OR REPLACE`, which preserves the EXECUTE grants set by `20260915130000`. |
| `20260917000000_pin_search_path_authz_predicates.sql` | Completes the `search_path = public, pg_temp` sweep: re-declares `user_can_edit_page`, `add_collaborator`, `transfer_page_ownership`, `get_page_owner_email` (bodies unchanged) so the write-authz predicate and its siblings match the `has_role`/`is_admin` hardening. `CREATE OR REPLACE` preserves the grants set by `20260915130000`. |
| `20260917010000_page_ydoc.sql` | Adds the service-only durable Y.Doc table; client roles have no table privileges or policies. |
| `20260917020000_save_full_page_service.sql` | Adds the service-role projection RPC used after a Y.Doc binary is durable. |
| `20260917030000_collab_authority_safety.sql` | Rejects legacy writes for collaboration-authoritative pages, adds an authority epoch and service-only rollback primitive, and adds the authenticated admin-only GitHub repository RPC. |
| `20260917040000_atomic_collab_activation.sql` | Serialized activation with the (now-removed) legacy saves and adds the service-only atomic activation RPC. It last owned `save_full_page_v2` before `20260921000000` dropped it. |
| `20260917050000_collab_schema_write_fence.sql` | **Owns collaboration Y.Doc writes.** Records the opaque document schema, moves activation/persist/migration behind service-only RPCs, compares exact source bytes during migration, and revokes direct service-role writes so older binaries fail closed. |
| `20260921010000_skip_orphan_section_translations.sql` | **Removes the legacy authenticated writer.** Drops `save_full_page_v2` and `save_full_page_v2_legacy_writer` (collab/Y.docs is now the sole write path), and re-declares the surviving service-role `save_full_page_service` to SKIP orphan section translations instead of raising `22023` and rolling back the whole save. |
| `20260921020000_clone_page_drop_password_hash.sql` | **Fixes admin "Clone this page" (42703 in prod).** Re-declares the `clone_page` definer RPC to stop copying `page_settings.password_hash` — that deprecated column was dropped by `20260916000000`, so cloning it referenced a nonexistent column and aborted the clone. `CREATE OR REPLACE` preserves the `authenticated` EXECUTE grant. |
| `20260922000000_clone_page_copy_translation_labels.sql` | Owns `clone_page` until `20260923000000`; copies section-translation label/description columns. |
| `20260923000000_clone_page_harden.sql` | **Redefines `clone_page` and `clone_page_remap_ids`.** Pins `search_path = public, pg_temp`; a clone is always born `draft`. |
| `20260924000000_reassert_external_nav_constraint.sql` | Re-asserts `sections_navigation_mode_check` with `external` (the original DDL never took effect in prod). |
| `20260929000000_full_page_service_skip_blog.sql` | Adds `_build_full_page_no_blog`; `get_full_page_service` delegates to it and carries `statement_timeout = '85s'`. |
| `20261012000000_add_schedule_section_type.sql` | Adds `schedule` to `section_type_v2`. |
| `20261013000000_add_teams_session_list_section_types.sql` | Adds `teams` and `session_list` to `section_type_v2`. |
| `20261013100000_blog_post_cta.sql` | Adds `blog_posts.cta_enabled/cta_text/cta_url`; **redefines `clone_page`** to copy them. |
| `20261028000000_add_page_menu_section_type.sql` | Adds `page_menu` to `section_type_v2`. |
| `20261031100000_page_settings_admin_only_fields.sql` | **Adds `protect_page_settings_admin_fields()`** and its BEFORE INSERT OR UPDATE trigger on `page_settings`: a signed-in non-admin cannot change the admin-only `settings` keys (app mode, plugin switches, app backend public settings); service role (`auth.uid() IS NULL`) and admins pass. |
| `20261031110000_clone_page_strip_app_backend.sql` | **Redefines `clone_page`**: a clone starts without `app_backend_url`, `app_backend_anon_key` and `app_push_public_key`. |
| `20261101130000_app_published_url_admin_only.sql` | Owns `clone_page` until `20261108090000` (and `protect_page_settings_admin_fields` until `20261105120000`). Adds `app_published_url` to the admin-only keys and to the keys `clone_page` strips. The collab guard (`server/collab/admin-only-fields.ts`) must list the same keys (`admin-only-fields-sql-parity.test.ts`). |
| `20261101150500_page_settings_revoke_client_delete.sql` | `REVOKE DELETE, TRUNCATE ON page_settings FROM anon, authenticated`: the trigger above does not fire on DELETE, so DELETE-then-INSERT could wipe the admin-only keys. `service_role` keeps DELETE; deleting a page still cascades through the `pages_v2` FK. |
| `20261102174200_reserve_manage_slug.sql` | **Owns `validate_page_navigation` at head.** Reserves `manage` (the wristband scanner route) for NEW claims only: a row-level check at the top of the function rejects a section that newly claims `/manage` (INSERT, or UPDATE where the old row did not already own that route). The whole-page loop and its reserved list are `20260911030000` unchanged, so a page that already uses `/manage` keeps saving. |
| `20261105120000_app_accounts_admin_only.sql` | Owns `protect_page_settings_admin_fields` until `20261108090000`. It gains `app_accounts` (the Accounts plugin switch: optional attendee sign-in in the festival app), so only an SDC admin can switch it, like every app plugin. |
| `20261108090000_app_manage_url_admin_only.sql` | Owned `clone_page` until `20261202120000` (and `protect_page_settings_admin_fields` until `20261108120500`). Adds `app_manage_url` (the staff app's own address: the exported server.js sends `/manage` there) to the admin-only keys and to the keys `clone_page` strips. |
| `20261108120000_add_store_section_type.sql` | Adds `store` to `section_type_v2` (the Store section: products imported from The Role Rotation Store, a basket and one checkout link). |
| `20261108120500_app_store_admin_only.sql` | Owned `protect_page_settings_admin_fields` until `20261202120000`. Adds `app_store` (the Store plugin switch, which works on websites and apps) to the admin-only keys. `clone_page` is unchanged: a clone keeps its plugin switches. |
| `20261109120000_add_app_highlight_section_type.sql` | Adds `app_highlight` to `section_type_v2` (the Highlight section: the festival app's spot under the points, a logo or one switched-on button with its own HTML and CSS). |
| `20261118120000_page_visit_stats.sql` | Creates `page_visit_stats` (daily visitor counters per page, dimension and value from the published sites' cookieless beacon), `record_page_visit_stats` (service role only: adds one flush of counters, dropping rows for pages that do not exist) and `get_page_visit_stats` (SECURITY INVOKER: the editor's Visitors panel totals and top values, under RLS). |
| `20261119120000_add_spotify_section_type.sql` | Adds `spotify` to `section_type_v2` (the Spotify section: Spotify's prehosted embed player for a pasted playlist/album/track/artist/show/episode link). |
| `20261127120000_add_poll_section_type.sql` | Adds `poll` to `section_type_v2` (the app-only Poll section: a question with named options a signed-in attendee votes on; votes live in the festival backend's `poll_votes`, see `supabase-app/`). |
| `20261128180000_page_visit_stats_link_clicks.sql` | Adds `click` to `page_visit_stats.dimension` (`page_visit_stats_dimension_check`): taps on links that leave a published site (value = destination host + path, views = taps, visitors = distinct people). `get_page_visit_stats` already returns every non-total dimension, so the Visitors panel lists them as "Link clicks". |
| `20261201120000_add_survey_section_type.sql` | Adds `survey` to `section_type_v2` (the app-only Survey section: a step-by-step questionnaire whose submissions earn the attendee's team points; answers live anonymously in the festival backend's `survey_responses`, see `supabase-app/`). |
| `20261202120000_app_tickets_admin_only.sql` | Owned `protect_page_settings_admin_fields` and `clone_page` until `20261202130000`. Adds `app_tickets` (the Ticket store plugin switch, websites and apps) and `ticket_db_url` (the site's own Turso database, created by the editor through Turso's Platform API) to the admin-only keys; `clone_page` also strips `ticket_db_url` (a clone never shares the source's orders and tickets) and keeps the plugin switch. |
| `20261202130000_ticket_payments_admin_only.sql` | **Owns `protect_page_settings_admin_fields` and `clone_page` at head.** Adds the Ticket store payment settings (`ticket_stripe_mode`, `ticket_stripe_publishable_key`, `ticket_stripe_account`, `ticket_fee_percent`, `ticket_fee_fixed`: who takes the ticket money) to the admin-only keys and to the keys `clone_page` strips. |
| `20261202140000_add_ticket_store_section_type.sql` | Adds `ticket_store` to `section_type_v2` (the Ticket store section: passes sold with Stripe's embedded checkout; orders and tickets in the site's own Turso database). |
| `20261207120000_add_image_carousel_section_type.sql` | Adds `image_carousel` to `section_type_v2` (the Image carousel section: a strip of photos or posters that moves sideways, one photo at a time or as a constant glide, with an optional link per photo). |
| `20261207150000_page_visibility_checks.sql` | Creates `page_visibility_checks` (one row per page: the Search & AI visibility check the editor asked for, and the last answer the Claude connector stored), row-level security for page editors with every written row owned by its writer (`requested_by = auth.uid()`), and `request_page_visibility_check` / `answer_page_visibility_check` (SECURITY INVOKER; they stamp both clocks from the database, and only the person who asked can answer). |
| `20261208120000_page_visibility_check_pickup.sql` | Adds `page_visibility_checks.picked_up_at` (when the Claude connector handed the check's instructions to the asker's Claude, so the editor can tell "nobody has asked Claude yet" from "Claude is running it"), `pick_up_page_visibility_check` (SECURITY INVOKER; stamps only the caller's current request) and redefines `request_page_visibility_check` to clear it on every new request. |
| `20261209100000_page_search_setup_proposals.sql` | Creates `page_search_setup_proposals` (one row per page: the site name, focus keyword and other search phrases Claude proposed through the connector's free search setup review), row-level security for page editors with every written row owned by its writer (`proposed_by = auth.uid()`), and `propose_page_search_setup` (SECURITY INVOKER; stamps `proposed_at` from the database clock). |
| `20261209120000_page_draft_edits.sql` | Creates `page_draft_edits` (the log of edits Claude wrote into a page's live draft through the connector's `edit_draft`, each with its old value so the editor can undo it), row-level security for page editors (every logged row names its writer, `edited_by = auth.uid()`; afterwards only `undone_at`/`undone_by` may change, by column grant), and `log_page_draft_edits` (SECURITY INVOKER; at most 40 edits per call; trims the page's log to 30 days and 200 rows). |
| `20261209150000_add_class_schedule_section_type.sql` | Adds `class_schedule` to `section_type_v2` (the Weekly classes section: a class timetable by weekday, typed by hand or read from the school's Bueno account). |

See [Recovery and release operations](../docs/recovery-and-release.md) for migration ordering,
local history reconciliation and compatibility requirements.

---

## Functions

Generated with:

```bash
rg -n --no-heading -o 'CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?([a-z_0-9]+)' \
  -r '$1' supabase/migrations | sort
```

78 `CREATE [OR REPLACE] FUNCTION` statements define 38 distinct functions. The **owning** migration
is the last one in filename order; earlier ones are superseded. `save_full_page_v2` (and its
`save_full_page_v2_legacy_writer` implementation) were subsequently DROPPED by
`20260921010000_skip_orphan_section_translations.sql` and are no longer live.

| Function | Owning (latest) migration | Also defined in |
|---|---|---|
| `_build_full_page` | `20260601120000_full_page_service_rpc.sql` | — |
| `_build_full_page_no_blog` | `20260929000000_full_page_service_skip_blog.sql` | — |
| `activate_page_collaboration` | `20260917050000_collab_schema_write_fence.sql` | `20260917040000` |
| `add_collaborator` | `20260917000000_pin_search_path_authz_predicates.sql` | `20260530000000`, `20260911040000` |
| `answer_page_visibility_check` | `20261207150000_page_visibility_checks.sql` | — |
| `bump_page_version` | `20260910010000_versioned_page_saves.sql` | — |
| `clone_page` | `20261202130000_ticket_payments_admin_only.sql` | `20260918000000`, `20260921020000`, `20260922000000`, `20260923000000`, `20261013100000`, `20261031110000`, `20261101130000`, `20261108090000`, `20261202120000` |
| `clone_page_remap_ids` | `20260923000000_clone_page_harden.sql` | `20260918000000` |
| `current_user_can_access_page` | `20260915130000_authz_definer_execute_hardening.sql` | — |
| `current_user_can_edit_page` | `20260915130000_authz_definer_execute_hardening.sql` | — |
| `deactivate_page_collaboration` | `20260917070000_deactivate_collab_require_match.sql` | — |
| `get_full_page` | `20260609000000_admin_full_page_access.sql` | `20260419000000`, `20260601120000` |
| `get_full_page_service` | `20260929000000_full_page_service_skip_blog.sql` | `20260601120000` |
| `get_page_visit_stats` | `20261118120000_page_visit_stats.sql` | — |
| `get_page_owner_email` | `20260917000000_pin_search_path_authz_predicates.sql` | `20260611000000` |
| `has_role` | `20260916000000_security_hardening_followup.sql` | `20260602000000` |
| `import_full_page` | `20260509000000_add_section_columns_and_save_rpc.sql` | `20260419000000` |
| `is_admin` | `20260916000000_security_hardening_followup.sql` | `20260602000000` |
| `is_bootstrap_admin` | `20260617000000_fix_admin_insert_auth_users_read.sql` | — |
| `log_page_draft_edits` | `20261209120000_page_draft_edits.sql` | — |
| `maybe_assign_initial_admin` | `20260602000000_admin_role_layer.sql` | — |
| `migrate_page_ydoc_schema` | `20260917050000_collab_schema_write_fence.sql` | — |
| `propose_page_search_setup` | `20261209100000_page_search_setup_proposals.sql` | — |
| `protect_advanced_fields` | `20260602000000_admin_role_layer.sql` | — |
| `protect_page_settings_admin_fields` | `20261202130000_ticket_payments_admin_only.sql` | `20261031100000`, `20261101130000`, `20261105120000`, `20261108090000`, `20261108120500`, `20261202120000` |
| `protect_section_page_identity` | `20260910030000_section_page_identity.sql` | — |
| `persist_page_ydoc` | `20260917050000_collab_schema_write_fence.sql` | — |
| `pick_up_page_visibility_check` | `20261208120000_page_visibility_check_pickup.sql` | — |
| `record_page_visit_stats` | `20261118120000_page_visit_stats.sql` | — |
| `request_page_visibility_check` | `20261208120000_page_visibility_check_pickup.sql` | `20261207150000` |
| `reset_nav_validation_marker` | `20260911030000_navigation_trigger_perf.sql` | — |
| `save_full_page` | **DROPPED by `20260921030000_drop_dead_save_full_page.sql`** (it had been a reload-required tombstone since `20260910010000`; `save_full_page_service` is the only writer) | last defined `20260910010000`; earlier `20260910000000`, `20260509000000`, `20260530000000`, `20260602000000`, `20260612000001`, `20260731000000` |
| `save_full_page_service` | `20260921010000_skip_orphan_section_translations.sql` | `20260917020000` |
| `save_full_page_v2` | **DROPPED by `20260921010000_skip_orphan_section_translations.sql`** (legacy authenticated writer removed; collab/Y.docs is the sole write path) | last defined `20260917040000`; earlier `20260910010000`, `20260911050000`, `20260911060000`, `20260911070000`, `20260917030000` |
| `set_page_github_repo_name` | `20260917060000_github_repository_compare_and_swap.sql` | `20260917030000` |
| `set_updated_at` | `20260419000000_greenfield_schema.sql` | — |
| `touch_parent_page_revision` | `20260911030000_navigation_trigger_perf.sql` | `20260910010000` |
| `transfer_page_ownership` | `20260917000000_pin_search_path_authz_predicates.sql` | `20260611000000` |
| `user_can_access_page` | `20260910000002_tenant_write_permissions.sql` | `20260524000000` |
| `user_can_edit_page` | `20260917000000_pin_search_path_authz_predicates.sql` | `20260530000000`, `20260609000000` |
| `validate_page_navigation` | `20261102174200_reserve_manage_slug.sql` | `20260910020000`, `20260911010000`, `20260911020001`, `20260911030000` |

Notes:

- `20260731000000_save_full_page_translations.sql` contains the only
  `DROP FUNCTION IF EXISTS save_full_page(uuid, jsonb, jsonb, jsonb)` — the signature changed there,
  so the four-argument form no longer exists.
- Execute grants are narrowed in `20260910000001_restrict_service_page_rpcs.sql`:
  `_build_full_page` and `get_full_page_service` are `REVOKE ALL` from `PUBLIC` and granted to
  `service_role` only. `_build_full_page_no_blog` (`20260929000000`) is locked down the same way.
- `20260929000000_full_page_service_skip_blog.sql`: `get_full_page_service` now delegates to
  `_build_full_page_no_blog` (blog-free assembly) and carries `SET statement_timeout = '85s'`.
  Every service caller (export worker, collab projection/document-persistence) discards
  `blog_posts`, so the service wrapper returns it as a constant `[]`; the editor RPC
  `get_full_page` keeps the full `_build_full_page` assembly, including `blog_posts`, unchanged.
- `20260915130000_authz_definer_execute_hardening.sql` audits every remaining definer grant. Because
  Supabase grants `EXECUTE` on public functions **directly** to `anon`/`authenticated`/`service_role`
  (via `ALTER DEFAULT PRIVILEGES`), `REVOKE ... FROM PUBLIC` alone is a no-op — revokes name the
  client roles explicitly. Summary at head:
  - `has_role`, `user_can_access_page(uuid,uuid)` — `REVOKE ... FROM PUBLIC, anon, authenticated`, no
    grant (internal SECURITY DEFINER callers reach them as the owner).
  - `user_can_edit_page(uuid,uuid)` — `REVOKE ... FROM PUBLIC, anon, authenticated` + `GRANT ... TO
    service_role` (the export worker calls it with an arbitrary uid).
  - `current_user_can_access_page(uuid)`, `current_user_can_edit_page(uuid)` — `GRANT ... TO
    authenticated, anon` (self-scoped; safe to expose).
  - `is_admin()` — kept callable by `authenticated, anon` (the no-`TO` admin policies evaluate it for
    anon; returns false for anon).
  - `get_full_page`, `add_collaborator`, `get_page_owner_email`, `transfer_page_ownership` —
    `REVOKE ... FROM PUBLIC, anon` + `GRANT ... TO authenticated`.
  - trigger functions (`protect_advanced_fields`, `touch_parent_page_revision`,
    `validate_page_navigation`) — `REVOKE ... FROM PUBLIC, anon, authenticated` (hygiene; not directly
    callable — triggers run as the owner).
- `user_can_access_page` is the **read** predicate and `user_can_edit_page` is the **write**
  predicate. They are not interchangeable. RLS policies now call the self-scoped
  `current_user_can_*_page(page_id)` wrappers (bound to `auth.uid()`), which delegate to these
  two-arg forms. Reads use the access wrapper; writes are additionally gated by RESTRICTIVE editor
  policies using the edit wrapper (`20260910000002`), so the read predicate no longer governs writes
  on its own (was A-19 in `docs/improvement-plan.md`).
- `20260916000000_security_hardening_followup.sql` re-declares `has_role`/`is_admin` to add
  `pg_temp` to their `search_path` (defensive hardening; logic unchanged from `20260602000000`) and
  drops `page_settings.password_hash` (deprecated, unused, previously readable by a viewer
  collaborator via direct PostgREST). Its `CREATE OR REPLACE` preserves the EXECUTE grants that
  `20260915130000` set, so the oracle narrowing done there stays in force (that migration's comment
  predates the split and describes the pre-split state).

---

## Row-level security — current policy per table

Generated by pairing:

```bash
rg -n --no-heading -o 'CREATE POLICY "([^"]+)"\s+ON\s+(?:public\.)?([a-z_0-9]+)' \
  -r '$2 | $1' supabase/migrations | sort
rg -n --no-heading -o 'DROP POLICY (?:IF EXISTS )?"([^"]+)"\s+ON\s+(?:public\.)?([a-z_0-9]+)' \
  -r '$2 | $1' supabase/migrations | sort
```

A policy is current when its latest `CREATE POLICY` is not followed by a `DROP POLICY` in a later
migration. RLS is enabled on all eleven tables.

### `pages_v2`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can view own pages | SELECT | `auth.uid() = owner_id` | `20260419000000` |
| Users can update own pages | UPDATE | `auth.uid() = owner_id` | `20260419000000` |
| Users can delete own pages | DELETE | `auth.uid() = owner_id` | `20260419000000` |
| Collaborators can view pages | SELECT | `current_user_can_access_page(id)` (expr swapped in `20260915130000`) | `20260524000000` |
| Admins can view all pages | SELECT | `is_admin()` | `20260602000000` |
| Admins can update all pages | UPDATE | `is_admin()` | `20260602000000` |
| Admins can insert pages | INSERT | `auth.uid() = owner_id AND (is_admin() OR is_bootstrap_admin())` | `20260617000000` |

Retired: "Users can insert own pages" (dropped in `20260610000000_admin_only_page_creation.sql` —
page creation is admin-only).

### `page_settings`, `sections`, `page_translations`, `blog_posts`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can manage page settings | ALL | `current_user_can_access_page(page_id)` (expr swapped in `20260915130000`) | `20260524000000` |
| Users can manage sections | ALL | `current_user_can_access_page(page_id)` (expr swapped in `20260915130000`) | `20260524000000` |
| Users can manage page translations | ALL | `current_user_can_access_page(page_id)` (expr swapped in `20260915130000`) | `20260524000000` |
| Users can manage blog posts | ALL | `current_user_can_access_page(page_id)` (expr swapped in `20260915130000`) | `20260524000000` |

`page_settings` also has the BEFORE INSERT OR UPDATE trigger `protect_page_settings_admin_fields`
(`20261031100000`, latest `20261108120500`) and, since `20261101150500`, client roles have no `DELETE` or
`TRUNCATE` privilege on it (the `ALL` policy above can no longer delete a row).

The RESTRICTIVE "Editors insert/update/delete" write policies on these four tables (plus
`section_translations`) from `20260910000002` now gate on `current_user_can_edit_page(page_id)` (expr
swapped in `20260915130000`).

`blog_posts` additionally has:

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Admins can view all blog posts | SELECT | `is_admin()` | `20260602000000` |
| Admins can update all blog posts | UPDATE | `is_admin()` | `20260602000000` |
| Admins can insert blog posts | INSERT | `is_admin()` | `20260909000000` |
| Admins can delete blog posts | DELETE | `is_admin()` | `20260909000000` |

Each of these four tables went through two retired generations: the inline-`EXISTS` "Owners and
collaborators can manage …" policies from `20260419000000` (dropped in `20260523000000`, which fixed
an RLS recursion) and the owner-only "Owners can manage …" policies from `20260523000000` (dropped
in `20260524000000`, which routed collaborator access through the SECURITY DEFINER predicate).

### `section_translations`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can manage section translations | ALL | `EXISTS (SELECT 1 FROM sections s …)` joined to `current_user_can_access_page(s.page_id)` (expr swapped in `20260915130000`) | `20260524000000` |

### `page_collaborators`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Owners can manage collaborators | ALL | `EXISTS (SELECT 1 FROM pages_v2 p …)` owner check | `20260523000000` |
| Collaborators can view own membership | SELECT | `user_id = auth.uid()` | `20260523000000` |

Retired (all dropped in `20260523000000`): "Users can view own collaborators", "Only page owners can
add collaborators", "Only page owners can update collaborators", "Page owners or self can remove
collaborators".

### `user_roles`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can view own role | SELECT | `user_id = auth.uid()` | `20260419000000` |
| Admins can view all roles | SELECT | `is_admin()` | `20260602000000` |
| Admins can insert roles | INSERT | `is_admin()` | `20260602000000` |
| Admins can update roles | UPDATE | `is_admin()` | `20260602000000` |
| Admins can delete roles | DELETE | `is_admin()` | `20260602000000` |

### `page_ydoc`

The collaboration service reads this table through the service role, but all writes use narrowly
granted SECURITY DEFINER RPCs. RLS is enabled with no client policies, and
`anon`/`authenticated` have no table privileges. `active` selects the authoritative writer mode;
`authority_epoch` fences rollback generations; `schema_version` and the RPC-only write boundary
prevent an older service binary from downgrading a newer document.

### `page_visit_stats`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Page viewers can read visit stats | SELECT (authenticated) | `current_user_can_access_page(page_id)` | `20261118120000` |

`authenticated` has SELECT only; writes go through `record_page_visit_stats`, executable by
`service_role` alone (the stats service, `server/stats`).

### `page_visibility_checks`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Page editors read visibility checks | SELECT (authenticated) | `current_user_can_edit_page(page_id)` | `20261207150000` |
| Page editors request visibility checks | INSERT (authenticated) | `requested_by = auth.uid() AND current_user_can_edit_page(page_id)` | `20261207150000` |
| Page editors update visibility checks | UPDATE (authenticated) | USING `current_user_can_edit_page(page_id)`; WITH CHECK `requested_by = auth.uid() AND current_user_can_edit_page(page_id)` | `20261207150000` |
| Page editors delete visibility checks | DELETE (authenticated) | `current_user_can_edit_page(page_id)` | `20261207150000` |

The editor and the Claude connector (`server/web/mcp`) both act with the user's own token, so
these policies are the whole authorization. `request_page_visibility_check` and
`answer_page_visibility_check` are SECURITY INVOKER wrappers that set `requested_at` /
`answered_at` from the database clock; a check is waiting while `answered_at` is null or older
than `requested_at`. Every request carries a `request_id` chosen by the editor and written into the
prompt; `answer_page_visibility_check(p_page_id, p_request_id, p_report)` stores an answer only
when it names the current request, so a late answer to an earlier request never completes a newer
one.

A check belongs to the person who asked for it. Its `prompt` is instructions for an assistant,
so the connector hands it only to that person and `answer_page_visibility_check` stores an
answer only for them (`requested_by = auth.uid()`); the WITH CHECK predicates stop a co-editor
from writing or changing a prompt under another person's name by any path. Asking again makes
the check the new asker's. The stored answer is data that every editor of the page may read.

### `page_search_setup_proposals`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Page editors read search setup proposals | SELECT (authenticated) | `current_user_can_edit_page(page_id)` | `20261209100000` |
| Page editors store search setup proposals | INSERT (authenticated) | `proposed_by = auth.uid() AND current_user_can_edit_page(page_id)` | `20261209100000` |
| Page editors replace search setup proposals | UPDATE (authenticated) | USING `current_user_can_edit_page(page_id)`; WITH CHECK `proposed_by = auth.uid() AND current_user_can_edit_page(page_id)` | `20261209100000` |
| Page editors remove search setup proposals | DELETE (authenticated) | `current_user_can_edit_page(page_id)` | `20261209100000` |

The Claude connector stores a proposal with the user's own token through
`propose_page_search_setup` (SECURITY INVOKER, `proposed_at` from the database clock); the editor
reads and removes it. A proposal is data, never instructions: the editor shows each field with an
Apply button and nothing changes on the page until a person applies it.

### `page_draft_edits`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Page editors read draft edits | SELECT (authenticated) | `current_user_can_edit_page(page_id)` | `20261209120000` |
| Page editors log their own draft edits | INSERT (authenticated) | `edited_by = auth.uid() AND undone_at IS NULL AND current_user_can_edit_page(page_id)` | `20261209120000` |
| Page editors mark draft edits undone | UPDATE (authenticated; columns `undone_at`, `undone_by` only) | USING `current_user_can_edit_page(page_id)`; WITH CHECK `current_user_can_edit_page(page_id) AND (undone_by IS NULL OR undone_by = auth.uid())` | `20261209120000` |
| Page editors clear draft edits | DELETE (authenticated) | `current_user_can_edit_page(page_id)` | `20261209120000` |

The edits themselves are written into the page's live collaboration document by the collab
server (`POST /api/draft-edits`, `server/collab/draft-edits.ts`) under the caller's own token; this
table only logs them. The connector logs a call with the user's own token through
`log_page_draft_edits`; the editor lists the log and marks an edit undone after writing its old
value back. Logged values are data, never instructions.

### `export_jobs` and `themes`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can manage own export jobs | ALL | `USING user_id = auth.uid()`; `WITH CHECK user_id = auth.uid() AND user_can_edit_page(page_id, auth.uid())` | `20260915000000` |
| System themes visible to all | SELECT | `is_system = true OR owner_id = auth.uid()` | `20260419000000` |
| Users manage own non-system themes | ALL | `USING owner_id = auth.uid()`; `WITH CHECK owner_id = auth.uid() AND is_system = false` | `20260915000000` |
| Admins manage system themes | ALL | `is_admin()` | `20260915000000` |

Retired (both dropped and replaced in `20260915000000_tenant_policy_hardening.sql`, defense-in-depth
so a bypass at the route layer doesn't inherit a wider grant than the app ever exercises): the
original "Users can manage own export jobs" (no page-edit check in its `WITH CHECK`) and "Users can
manage own themes" (no `is_system` check, so an owner-matched system theme could theoretically be
written) policies from `20260419000000`.

---

## Enums

Generated with:

```bash
rg -n 'CREATE TYPE|ALTER TYPE' supabase/migrations
```

| Enum | Current values | Defined / extended in |
|---|---|---|
| `section_type_v2` | `about`, `highlights`, `info`, `attributes`, `testimonials`, `blog`, `countdown`, `gallery`, `image`, `video`, `downloads`, `links`, `button`, `enhanced_gallery`, `location`, `details`, `pricing`, `form`, `ticket_tailor`, `html_block`, `script`, `shortcode`, `hero`, `metadata`, `empty`, `schedule`, `teams`, `session_list`, `page_menu`, `store`, `app_highlight`, `spotify`, `poll`, `survey`, `ticket_store` | `20260419000000`; `hero` `20260705000000`; `metadata` `20260819000000`; `empty` `20260911000000`; `schedule` `20261012000000`; `teams`/`session_list` `20261013000000`; `page_menu` `20261028000000`; `store` `20261108120000`; `app_highlight` `20261109120000`; `spotify` `20261119120000`; `poll` `20261127120000`; `survey` `20261201120000`; `ticket_store` `20261202140000` |
| `section_layout_v2` | `card`, `card-half`, `full-width`, `card-third`, `card-quarter` | `20260419000000`; `card-third`/`card-quarter` `20260612000000` |
| `section_bg_type_v2` | `default`, `solid`, `gradient`, `image`, `video` | `20260419000000` |
| `nav_mode` | `menu`, `submenu`, `page`, `hidden` | `20260419000000` |
| `hero_layout_type` | `centered`, `split`, `left`, `right`, `stacked`, `minimal` | `20260419000000` |
| `export_status` | `queued`, `generating`, `generated`, `pushing`, `done`, `failed` | `20260419000000` |
| `app_role` | `admin`, `user` | `20260602000000` |

Enum values are only ever added with `ALTER TYPE … ADD VALUE IF NOT EXISTS`; nothing is ever removed
(`gallery` is retired in the editor but stays in the enum because rows still reference it).

**Adding a value requires two edits** — the zod enum in `src/schemas/` *and* an `ALTER TYPE`
migration. `save_full_page` casts incoming JSON straight to the SQL enum, so a value the editor can
emit but Postgres does not know aborts the whole save with `22P02`.
`src/schemas/__tests__/section-type-sql-parity.test.ts` enforces zod ⊆ SQL by replaying this DDL as
text, with no database required.

---

## Tables

The first ten are created in `20260419000000_greenfield_schema.sql`: `themes`, `pages_v2`,
`page_settings`, `sections`, `section_translations`, `page_translations`, `blog_posts`,
`page_collaborators`, `user_roles`, `export_jobs`. `page_ydoc` is created in
`20260917010000_page_ydoc.sql`, `page_visit_stats` in `20261118120000_page_visit_stats.sql`,
`page_visibility_checks` in `20261207150000_page_visibility_checks.sql`, `page_search_setup_proposals` in
`20261209100000_page_search_setup_proposals.sql`, `page_draft_edits` in `20261209120000_page_draft_edits.sql`.

There is no generated `Database` TypeScript type in the repo — the Supabase clients are untyped.
`npm run db:types` regenerates `src/types/database.generated.ts` from a running local stack; nothing
imports it yet.

---

## Related

- `AGENTS.md` → "Change the database" — the runbook for making a schema change land end to end.
- `docs/improvement-plan.md` → "Deployment checks requiring operator evidence" — open database
  findings still needing hosted-environment confirmation (A-29/A-30 migration application and
  rollback, A-33 bootstrap-admin removal rollout).
- `supabase/tests/` — the assertions run by `npm run test:db:security`.
