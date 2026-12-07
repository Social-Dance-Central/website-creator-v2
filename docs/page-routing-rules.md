# Page routing rules

These rules govern how page URLs (slugs), parent-child relationships, and nesting depth are validated in the editor and the database. Both sides enforce them identically, so a page either saves in both or fails in both. The single source of truth lives in `src/lib/slug.ts` and `src/lib/page-nodes.ts`; a parity test (`src/lib/__tests__/page-route-sql-parity.test.ts`) ensures the database trigger `validate_page_navigation` (defined in the newest migration that DEFINES it, not merely references it, e.g. a later `REVOKE`) cannot drift from the code.

## Rule table

| Rule | What it means | Editor enforcement | Database enforcement |
|------|---------------|-------------------|----------------------|
| **Route-owning definition** | A section that owns a page URL: `navigation_mode: "page"` or `navigation_mode: "hidden"` + `hidden_location: "page"` | `sectionRequiresValidSlug()` detects these | `validate_page_navigation()` loop checks only these |
| **Slug is optional** | A route-owning section may have an empty slug; it renders nowhere and is not exported | `PagesPanel` and the section `NavigationAssign` control show a neutral "needs a URL" hint, not an error | Empty slug passes validation; uniqueness check skips empties |
| **Slug format** | When present: `^[a-z0-9]+(-[a-z0-9]+)*$` (lowercase, digits, single hyphens between groups, no leading/trailing hyphens) | `getPageSlugError()` checks format; `normalizePageSlug()` on blur converts input to valid form | Regex check with message naming the page and invalid slug |
| **Reserved slugs** | Never use: `api`, `assets`, `media`, `edit`, `sign-in`, `auth`, `p` (reserved for app/export routes), and `manage` for NEW claims only (a page that already has it keeps saving; `NEW_ONLY_RESERVED_SLUGS`); `blog` is allowed | `getPageSlugError()` rejects against `RESERVED_SLUGS`, and `manage` unless the page already had it | `validate_page_navigation()` rejects against the same list, and a newly claimed `manage` in a row-level check |
| **Uniqueness** | Two route-owning sections on the same page cannot share a non-empty slug; empties never collide | `routeSlugsOf(sections)` collects all non-empty slugs; `getPageSlugError()` rejects duplicates | `NULLIF(trim(page_slug), '')` groups slugs; first duplicate fails with both slug and page name |
| **Parent same-page** | A `parent_section_id` / `hidden_parent_id` must point to another section on this page, never to itself | Parent picker in `PagesPanel` offers only same-page sections | Trigger checks `parent_section_id` and `hidden_parent_id` exist and are not self |
| **No cycles** | Parent chain cannot form a loop | `getDescendantIds()` excludes candidates whose descendants would create a cycle | Walk the parent chain; visit set catches cycles |
| **Depth limit** | Maximum nesting: 5 levels (root = 1, a child = 2, … grandchild of grandchild = 5) | `getParentCandidates()` excludes candidates that would exceed `MAX_PAGE_DEPTH` after the move | Depth walk raises if `depth > MAX_PAGE_DEPTH - 1` |
| **Error names the page** | When validation fails, the message includes the offending page name (label or "Untitled page") | Slug errors come from `getPageSlugError()` in the Pages tab; there is no client-side whole-page validator (the former `validatePageRoutes()` was never wired into Save and was removed) | Trigger `RAISE` message includes the page label |

## Rationale

**D1: Slug is optional.** A page without a path is a legitimate draft state: a page being built, or a published page whose owner hasn't assigned a URL yet. The editor already models this: every new page starts with an empty slug, and renders nowhere until one is set. Rejecting an empty slug at the database would block the save of the entire site for one incomplete page, which is disproportionate. Public consequences are nil: such a page renders nowhere, is absent from the sitemap, and is not exported. The only rough edge is a navigation-visible `page` node with no slug; the nav now skips these nodes (see "What a page with no URL does" below).

**D2: Format is `^[a-z0-9]+(-[a-z0-9]+)*$`.** This format is safe in `<a href>` attributes, filesystem paths (`/<slug>/index.html` at export), and sitemaps. The format prevents case-folding ambiguity (all input is normalized to lowercase). The editor enforces the same rules on blur via `normalizePageSlug()` and refuses to save while any slug is invalid, naming the page. There is no silent normalization of a non-empty legacy slug, because that would change a public URL without the owner's knowledge.

**D3: Reserved list is api, assets, media, edit, sign-in, auth, p (plus `manage` for new claims).** Each is reserved because the app/export routes own it: `api` and `edit`/`sign-in`/`auth` for the editor itself, `assets` for Vite dist, `media` for upload namespace, `p` for the page preview route, `manage` for the wristband scanner screen (react-router ranks it above `/:slug`); it is enforced only when a section newly claims it, because the trigger validates the whole page and rejecting a page that already uses it would block every later save. `blog` is allowed because the blog landing is an editable page and `/blog/:slug` posts coexist by design. Comparison is exact on both sides (the regex already enforces lowercase, so case-folding is redundant).

**D4: Uniqueness ignores empty slugs and spans all route-owning sections.** Not just metadata page nodes: legacy content anchors count too. Two different pages cannot share a non-empty slug, but two empty slugs never collide (each draft page is its own universe). Both slug inputs get the same check, so duplicate-detection works whether the section is new or edited.

**D5: Depth cap is 5 enforced in the editor.** The database caps nesting so navigation menus and the parent-chain walk stay bounded. The editor must not offer a move that the database will reject. `getParentCandidates()` computes the depth after the move (`candidate's ancestors + candidate + section + its subtree`) and excludes candidates that would exceed 5 levels.

**D6: Database errors name the page.** The original trigger message carried no slug or page, so diagnosing the Bachata Sphere failure meant scanning an exported JSON by hand. All validation messages now include the offending page name, so the editor toast and the database error both tell the owner exactly which page is broken.

**D7: One source of truth plus parity test.** `src/lib/slug.ts` exports `PAGE_SLUG_PATTERN`, `RESERVED_SLUGS`, and `MAX_PAGE_DEPTH`, with the same exact values the trigger uses. A unit test greps the newest migration file for these constants and asserts they match verbatim, so the two implementations cannot drift. This doc and the rationale live here, linked from AGENTS.md and GLOSSARY.md.

## What a page with no URL does

A page node (or route-owning section) with an empty `page_slug`:

- Renders nowhere on the published site.
- Is omitted from the sitemap.
- Is not exported (export only emits truthy slugs).
- Is absent from the navigation menu (nav skips nodes without a slug; scroll-to-section links are not created).
- Appears in the Pages tab with a neutral "No URL yet" hint (not an error).
- Saves successfully and can be edited like any other page.

This is the intended state for draft pages or pages the owner is not ready to publish.

## What a hidden page does

Any page node (sub-page, submenu, hidden page or external link) can be hidden from the Pages tab: the row's Hide action, or the "Publish this page" switch in its Page settings. Both write the node's `show`; no column or migration is involved. A hidden page:

- Is left out of the export with the pages nested under it and the sections placed on any of them, including their translations (`withoutHiddenPages` in `server/worker/services/webapp-generator.ts`). No route, no menu link, no sitemap entry, no media download. The GitHub recovery JSON still holds it.
- Takes its nested pages out of the menu too, rather than promoting them to the top level (`publishedSections` is the menu source; `buildNavItems` applies the same rule to unfiltered input), and the hosted `/:slug` route 404s for it and for its nested pages (`findSubPageSection`).
- Still renders in the editor preview, so its owner can keep working on it.
- Shows an OFF badge in the Pages tab, as do the pages nested under it.

Which sections a hidden page takes with it is defined once, in `server/shared/page-visibility.ts`. A legacy content section in submenu mode renders on the home page, so a hidden parent never removes it. A link (CTA or text) to a hidden page is not rewritten and leads to the 404 page on the published site.

## Changing a page's type

A page node's type (sub-page, submenu, external link or hidden page) is derived from its navigation fields, so it can be switched in place: "Page type" in the page's Page settings, in the Pages tab. The node keeps its id, so links to it and to its sections hold, and it keeps its label, its settings (`content`) and the sections placed on it. The hidden page type is a published page that is left out of the menu; it is not the Hide action above.

One function decides what a switch does, `planPageKindChange` in `src/lib/page-nodes.ts`. The store action `changePageNodeKind` applies it as one edit, so one undo step:

- **Sub-page to hidden page, or back,** only changes whether the page is in the menu. The slug stays.
- **A submenu and an external link have no page of their own.** They are listed but cannot be picked while content sections are placed on the page, where the sections would render nowhere. A type change never moves or deletes a section: the owner moves them first.
- **A type without a URL drops the slug,** so a stale slug cannot collide with a page that takes it later (the trigger only checks route-owning sections).
- **A hidden page and an external link hold no nested pages.** The pages nested under the node move up to its own parent, as when a page is deleted, and the editor names them in a toast. A hidden page also leaves its own parent.
- **A legacy anchor** (a content section that renders itself on its own URL) only moves between sub-page and hidden page. A legacy content section in submenu mode keeps its type.

Dragging a row from one of the Pages tab's two lists to the other is the same switch plus a position (`planPageListDrop`, applied by `changePageNodeKind` with a `placement`, still one undo step). Only the moved page gets a new rank in the section order, between its new neighbours; the other sections' ranks are rewritten only when two neighbours leave no room, so a collaborator's reorder made at the same moment is not overwritten. A hidden page dropped on "Pages & submenus" becomes a sub-page beside the row it lands on: the same level, just above or below it. A row dropped on "Hidden pages" becomes a hidden page. Dropped on a list's title, it goes first in that list; that is also how a row reaches a list with no rows. A row that cannot change type (a legacy submenu) stays where it is, and the other list offers it no drop zone.

Three guards keep such a drop from doing something the owner did not aim at:

- **The other list counts only while the pointer is on it:** on one of its rows or its title, or in the gap between two of its rows. "On it" is what the browser has under the pointer (`document.elementsFromPoint`), not the row's rectangle: a row scrolled out of the sidebar keeps its rectangle, over the tabs for instance, but is not a target. A release beside, above or below the other list never changes a type, and when the nearest row is one of the other list's without the pointer being on it, the release does nothing at all: it is not taken for a move inside the row's own list either. Inside its own list a row still goes to the nearest row (`collisionDetection` marks the collision the pointer is on as `aimed`; `handleDragEnd` in `use-page-dnd.ts` acts on it).
- **The row lands where the row it is dropped on is shown,** not where that row is stored. A filtered list, or a row whose parent is a hidden page, shows the row at the top level, so the dropped page is top level too and is never nested under a parent that is not on screen. The insertion line is drawn where the page will be rendered: dropped below a row that has nested rows, it lands beside that row, so the line goes under the last nested row.
- **A row that cannot sit beside the row it is dropped on is not dropped at all.** That is the case when that row is one of its own nested pages (once it is in the menu they are drawn under it, wherever it was dropped), or when its nested pages would pass the depth cap. It never lands somewhere other than where the line shows.

## Changing the rules

Before modifying slug validation, follow this checklist:

1. **Read the rationale above.** Any change has ripple effects: error messages, export paths, sitemap generation, nav rendering, backward compatibility with live sites.
2. **Edit `src/lib/slug.ts`.** Update `PAGE_SLUG_PATTERN`, `RESERVED_SLUGS`, or `MAX_PAGE_DEPTH`, and the functions that use them (`isValidPageSlug()`, `getPageSlugError()`, etc.).
3. **Edit `src/lib/page-nodes.ts`.** Update `sectionRequiresValidSlug()`, `routeSlugsOf()`, or `getParentCandidates()` to mirror the change.
4. **Create a migration.** `supabase/migrations/YYYYMMDDHHMMSS_<desc>.sql`: `CREATE OR REPLACE FUNCTION validate_page_navigation()` to match the new rules exactly. Update the migration index in `supabase/README.md`.
5. **Run tests.** `npm run test:db:security` applies every migration to a test database and verifies the trigger compiles. The parity test (`src/lib/__tests__/page-route-sql-parity.test.ts`) asserts the constants appear verbatim in the newest migration.
6. **Update this doc.** Revise the rule table and rationale sections above.
7. **Stamp affected files.** `npx tsx scripts/graphify.ts --stamp src/lib/slug.ts src/lib/page-nodes.ts src/components/editor/panels/PagesPanel.tsx` (or whichever editors changed).
8. **Commit.** `git add -A`, run the full test suite locally, and open a PR.
