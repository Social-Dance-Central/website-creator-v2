# Database reference

An index of what the migrations under `supabase/migrations/` currently define. Migrations are
applied in filename order (`YYYYMMDDHHMMSS_snake_case_description.sql`), and functions and policies
are freely replaced by later files — so "which migration owns this?" is not answerable by reading
the schema file at the top of the directory.

Everything here is derived from the migration text with the `rg` commands quoted in each section, so
it is regenerable. **It is a map, not the source.** Confirm any behavioral claim against the owning
migration and, for anything security-relevant, against `supabase/tests/`.

Current as of migration `20260917040000_atomic_collab_activation.sql` (37 migrations).

---

## Versioned saves and remediation overrides

The non-collaboration editor calls `save_full_page_v2` with an expected revision and explicit
deletion tombstones. Missing sections/translations are preserved; stale revisions and foreign
section IDs abort the transaction, including concurrent foreign inserts. Once an active
`page_ydoc` exists, that RPC rejects normalized-table writes with SQLSTATE `55000`; the Y.Doc is
then the page's authority until an operator drains projection and calls
`deactivate_page_collaboration`. Settings still replace their complete row. The legacy
`save_full_page` raises a reload-required error; `import_full_page` is removed.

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
| `20260911020001_page_route_rules.sql` | **Owns `validate_page_navigation`.** A route-owning section may have no slug (a draft page that renders nowhere); a slug that is present must match `^[a-z0-9]+(-[a-z0-9]+)*$`, avoid the reserved routes (`api`, `assets`, `media`, `edit`, `sign-in`, `auth`, `p`) and be unique on the page — empty slugs never collide. Messages name the slug and the page. Same-page parents, cycles and the five-level depth limit are unchanged. |
| `20260917010000_page_ydoc.sql` | Adds the service-only durable Y.Doc table; client roles have no table privileges or policies. |
| `20260917020000_save_full_page_service.sql` | Adds the service-role projection RPC used after a Y.Doc binary is durable. |
| `20260917030000_collab_authority_safety.sql` | **Owns `save_full_page_v2`.** Rejects legacy writes for collaboration-authoritative pages, adds an authority epoch and service-only rollback primitive, and adds the authenticated admin-only GitHub repository RPC. |
| `20260917040000_atomic_collab_activation.sql` | **Owns `save_full_page_v2`.** Serializes activation with legacy saves and adds the service-only atomic activation RPC. |

See [Recovery and release operations](../docs/recovery-and-release.md) for migration ordering,
local history reconciliation and compatibility requirements.

---

## Functions

Generated with:

```bash
rg -n --no-heading -o 'CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?([a-z_0-9]+)' \
  -r '$1' supabase/migrations | sort
```

45 `CREATE [OR REPLACE] FUNCTION` statements define 25 distinct functions. The **owning** migration
is the last one in filename order; earlier ones are superseded.

| Function | Owning (latest) migration | Also defined in |
|---|---|---|
| `_build_full_page` | `20260601120000_full_page_service_rpc.sql` | — |
| `activate_page_collaboration` | `20260917040000_atomic_collab_activation.sql` | — |
| `add_collaborator` | `20260911040000_add_collaborator_allow_admin.sql` | `20260530000000` |
| `bump_page_version` | `20260910010000_versioned_page_saves.sql` | — |
| `deactivate_page_collaboration` | `20260917030000_collab_authority_safety.sql` | — |
| `get_full_page` | `20260609000000_admin_full_page_access.sql` | `20260419000000`, `20260601120000` |
| `get_full_page_service` | `20260601120000_full_page_service_rpc.sql` | — |
| `get_page_owner_email` | `20260611000000_transfer_page_ownership.sql` | — |
| `has_role` | `20260602000000_admin_role_layer.sql` | — |
| `import_full_page` | `20260509000000_add_section_columns_and_save_rpc.sql` | `20260419000000` |
| `is_admin` | `20260602000000_admin_role_layer.sql` | — |
| `is_bootstrap_admin` | `20260617000000_fix_admin_insert_auth_users_read.sql` | — |
| `maybe_assign_initial_admin` | `20260602000000_admin_role_layer.sql` | — |
| `protect_advanced_fields` | `20260602000000_admin_role_layer.sql` | — |
| `protect_section_page_identity` | `20260910030000_section_page_identity.sql` | — |
| `reset_nav_validation_marker` | `20260911030000_navigation_trigger_perf.sql` | — |
| `save_full_page` | `20260910000000_scope_section_upserts.sql` | `20260509000000`, `20260530000000`, `20260602000000`, `20260612000001`, `20260731000000` |
| `save_full_page_service` | `20260917020000_save_full_page_service.sql` | — |
| `save_full_page_v2` | `20260917040000_atomic_collab_activation.sql` | `20260910010000`, `20260911050000`, `20260911060000`, `20260911070000`, `20260917030000` |
| `set_page_github_repo_name` | `20260917030000_collab_authority_safety.sql` | — |
| `set_updated_at` | `20260419000000_greenfield_schema.sql` | — |
| `touch_parent_page_revision` | `20260911030000_navigation_trigger_perf.sql` | `20260910010000` |
| `transfer_page_ownership` | `20260611000000_transfer_page_ownership.sql` | — |
| `user_can_access_page` | `20260910000002_tenant_write_permissions.sql` | `20260524000000` |
| `user_can_edit_page` | `20260609000000_admin_full_page_access.sql` | `20260530000000` |
| `validate_page_navigation` | `20260911030000_navigation_trigger_perf.sql` | `20260910020000`, `20260911010000`, `20260911020001` |

Notes:

- `20260731000000_save_full_page_translations.sql` contains the only
  `DROP FUNCTION IF EXISTS save_full_page(uuid, jsonb, jsonb, jsonb)` — the signature changed there,
  so the four-argument form no longer exists.
- Execute grants are narrowed in `20260910000001_restrict_service_page_rpcs.sql`:
  `_build_full_page` and `get_full_page_service` are `REVOKE ALL` from `PUBLIC` and granted to
  `service_role` only.
- `user_can_access_page` is the **read** predicate and `user_can_edit_page` is the **write**
  predicate. They are not interchangeable; the collaborator RLS policies below still use the read
  predicate for writes (tracked as A-19 in `docs/improvement-plan.md`).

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
| Collaborators can view pages | SELECT | `user_can_access_page(id, auth.uid())` | `20260524000000` |
| Admins can view all pages | SELECT | `is_admin()` | `20260602000000` |
| Admins can update all pages | UPDATE | `is_admin()` | `20260602000000` |
| Admins can insert pages | INSERT | `auth.uid() = owner_id AND (is_admin() OR is_bootstrap_admin())` | `20260617000000` |

Retired: "Users can insert own pages" (dropped in `20260610000000_admin_only_page_creation.sql` —
page creation is admin-only).

### `page_settings`, `sections`, `page_translations`, `blog_posts`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can manage page settings | ALL | `user_can_access_page(page_id, auth.uid())` | `20260524000000` |
| Users can manage sections | ALL | `user_can_access_page(page_id, auth.uid())` | `20260524000000` |
| Users can manage page translations | ALL | `user_can_access_page(page_id, auth.uid())` | `20260524000000` |
| Users can manage blog posts | ALL | `user_can_access_page(page_id, auth.uid())` | `20260524000000` |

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
| Users can manage section translations | ALL | `EXISTS (SELECT 1 FROM sections s …)` joined to the page predicate | `20260524000000` |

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

The collaboration service owns this table through the service role. RLS is enabled with no client
policies, and `anon`/`authenticated` have no table privileges. `active` selects the authoritative
writer mode; `authority_epoch` prevents a stale collaboration process from recreating or
overwriting a document after rollback.

### `export_jobs` and `themes`

| Policy | Command | Predicate | Owning migration |
|---|---|---|---|
| Users can manage own export jobs | ALL | `user_id = auth.uid()` | `20260419000000` |
| System themes visible to all | SELECT | `is_system = true OR owner_id = auth.uid()` | `20260419000000` |
| Users can manage own themes | ALL | `owner_id = auth.uid()` | `20260419000000` |

---

## Enums

Generated with:

```bash
rg -n 'CREATE TYPE|ALTER TYPE' supabase/migrations
```

| Enum | Current values | Defined / extended in |
|---|---|---|
| `section_type_v2` | `about`, `highlights`, `info`, `attributes`, `testimonials`, `blog`, `countdown`, `gallery`, `image`, `video`, `downloads`, `links`, `button`, `enhanced_gallery`, `location`, `details`, `pricing`, `form`, `ticket_tailor`, `html_block`, `script`, `shortcode`, `hero`, `metadata`, `empty` | `20260419000000`; `hero` `20260705000000`; `metadata` `20260819000000`; `empty` `20260911000000` |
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
`20260917010000_page_ydoc.sql`.

There is no generated `Database` TypeScript type in the repo — the Supabase clients are untyped.
`npm run db:types` regenerates `src/types/database.generated.ts` from a running local stack; nothing
imports it yet.

---

## Related

- `AGENTS.md` → "Change the database" — the runbook for making a schema change land end to end.
- `docs/improvement-plan.md` → "Production readiness" — open database findings (A-19 collaborator
  write policies, A-21 full-replace guard, A-22 `import_full_page`, A-29/A-30 migration application
  and rollback, A-33 bootstrap admin).
- `supabase/tests/` — the assertions run by `npm run test:db:security`.
