# Codebase Concerns

**Analysis Date:** 2026-02-25

## Security Considerations

**Unsanitized HTML in multiple section types:**
- Risk: XSS injection via user-supplied rich text content stored in the database
- Files:
  - `src/components/public/sections/AboutSection.tsx` (line 12) — renders `displayContent` directly via `dangerouslySetInnerHTML` with no sanitization
  - `src/components/public/sections/InfoSection.tsx` (line 32) — renders `item.content` directly via `dangerouslySetInnerHTML`
  - `src/components/public/sections/HighlightsSection.tsx` (lines 62, 104) — renders `highlight.text` directly
  - `src/components/public/sections/TestimonialsSection.tsx` (line 110) — renders `testimonial.quote` directly
  - `src/components/public/sections/PricingSection.tsx` (line 91) — renders pricing `feature` strings directly
  - `src/components/public/landing/useSectionRendering.tsx` (line 166) — renders section description via `parseSimpleMarkdown` with no output sanitization
- Contrast: `HtmlBlockSection.tsx` correctly uses DOMPurify — other section types bypass this
- Current mitigation: Only the HTML Block section type uses DOMPurify; TipTap editor constrains input in the editor UI, but database content can be manually edited or injected
- Recommendations: Apply DOMPurify to all `dangerouslySetInnerHTML` render sites, or create a shared `SafeHtml` component wrapper

**Hardcoded Supabase credentials in source code:**
- Risk: Credentials committed to git are permanently exposed in repository history
- Files:
  - `src/lib/supabase/externalClient.ts` (lines 11-12) — hardcoded fallback URL and anon key
  - `server/config/env.ts` (lines 8-9) — same credentials duplicated on server side
- Current mitigation: These are "publishable" anon keys intended to be public; the pattern is acknowledged with warnings; RLS policies are the actual security layer
- Recommendations: Document the intentionality explicitly; ensure RLS policies are validated; consider whether this pattern should be replaced with a required env var that fails loudly in production

**Form submissions have no server-side rate limiting:**
- Risk: The `/api/submit-form` endpoint is public (no auth) and has no rate limiting — enabling email spam via the Resend API
- Files: `server/index.ts` (line 314) — no rate limiting middleware on `POST /api/submit-form`
- Current mitigation: Client-side rate limiting in `src/hooks/public/useFormSubmitCore.ts` using localStorage (trivially bypassed by any API client)
- Recommendations: Add express-rate-limit middleware to `/api/submit-form`; consider per-notification-email limits

**GitHub repos created as public by default:**
- Risk: Any page published via GitHub gets a public repository — potentially exposing private landing page content
- Files: `server/lib/github-push.ts` (line 85) — `private: false` hardcoded
- Current mitigation: None
- Recommendations: Make the `private` flag configurable per export; default to `true` or document the behavior clearly to users

**Blog post content rendered without sanitization:**
- Risk: Blog post `content` field is rendered via `parseMarkdown` then injected via `dangerouslySetInnerHTML` in `BlogPostContent`
- Files: `src/components/public/blog/BlogPostContent.tsx` (line 87); `src/lib/public/markdownParser.ts`
- The `parseMarkdown` function does escape `&`, `<`, `>` for non-HTML content, but if content passes the HTML detection check it is rendered raw without sanitization
- Recommendations: Sanitize all HTML paths through DOMPurify before rendering

---

## Tech Debt

**Duplicate `SectionContent` type is a god object:**
- Issue: `src/types/page.ts` `SectionContent` interface is a 245-line union of all optional fields for 20+ section types. Every section type shares one flat interface.
- Files: `src/types/page.ts` (lines 68-245)
- Impact: TypeScript provides no compile-time safety about which fields belong to which section type; any section renderer has to use `section: any` or cast unsafely; new section types grow this file linearly
- Fix approach: Discriminated union types per section type (e.g., `AboutSectionContent | GalleryContent | ...`), or a generic `content: Record<string, unknown>` with per-component validation

**`sectionRenderer.tsx` and `SectionPagePreview.tsx` use `section: any`:**
- Issue: Both files explicitly annotate section props as `any` with JSDoc acknowledgment that it cannot strictly match TypeScript interfaces
- Files: `src/lib/public/sectionRenderer.tsx` (line 49), `src/components/public/SectionPagePreview.tsx` (lines 72, 89, 94, 98, 100, 112)
- Impact: No type errors are raised for incorrect section content shapes, making refactors dangerous
- Fix approach: Directly tied to the `SectionContent` god object issue above; resolving that would enable proper typing here

**Legacy card effect fields maintained in parallel:**
- Issue: Two parallel systems exist for card effects: deprecated `glowEnabled: boolean` + `card_shadow_intensity: string` fields AND the new unified `card_effect_style: string` field; both must be supported indefinitely for backward compatibility
- Files: `src/types/page.ts` (lines 447-452), `src/components/public/sections/SectionWrapper.tsx` (lines 29-79), `src/components/editor/panels/EffectsEditor.tsx` (line 32)
- Impact: Any code touching card effects must understand both systems; the old fields are marked `@deprecated` but cannot be removed without a migration
- Fix approach: Write a data migration script to convert legacy fields to `card_effect_style`, then remove the deprecated props

**Gallery `images` field accepts two incompatible formats:**
- Issue: `SectionContent.images` is typed as `string[] | GalleryImage[]`; renderers must branch on both formats
- Files: `src/types/page.ts` (line 108), `src/lib/__tests__/csvSectionExporter.test.ts` (line 82)
- Impact: Every gallery consumer needs dual-format handling; adding new fields to images (like accessibility) is impossible for the string format
- Fix approach: Migrate all string[] gallery data to `GalleryImage[]` format via a one-time Supabase migration

**Testimonials have two authorName fields:**
- Issue: `SectionContent.testimonials[]` has both `author` and `authorName` fields (also `photo` and `authorImage`), suggesting unfinished field renaming
- Files: `src/types/page.ts` (line 154)
- Impact: Renderers must check both fields; old data may use either format
- Fix approach: Normalize to single canonical field names with a migration, then remove legacy aliases

**Duplicated route handler code between `server/index.ts` and `server/lib/route-handlers.ts`:**
- Issue: Route handlers are defined in both files. `server/index.ts` contains full inline implementations; `server/lib/route-handlers.ts` contains extracted versions for testing; `server/lib/__tests__/_file-dumps/` contains snapshot copies of both files
- Files: `server/index.ts` (455 lines), `server/lib/route-handlers.ts`, `server/lib/__tests__/_file-dumps/server__index.ts`, `server/lib/__tests__/_file-dumps/server__lib__route-handlers.ts`
- Impact: Changes to route logic must be manually kept in sync; the `_file-dumps/` snapshot approach is fragile and will drift from the real files
- Fix approach: `server/index.ts` should import from `route-handlers.ts`; eliminate `_file-dumps/` snapshots in favor of testing the live files

**`loadPage()` not stabilized in `useEffect` dependency array:**
- Issue: `usePageCRUD.ts` calls `loadPage()` inside `useEffect(() => { loadPage(); }, [userId])` but `loadPage` is declared as a non-memoized async function inside the hook body — this is fine at runtime (no infinite loop) but bypasses React's exhaustive-deps rule
- Files: `src/hooks/editor/usePageCRUD.ts` (lines 30-33)
- Impact: Linting warnings suppressed; pattern is inconsistent with the `useCallback` pattern used for `loadPageById`

---

## Performance Bottlenecks

**`PagePreview` fetches ALL pages to find one by slug:**
- Problem: `PagePreview.tsx` executes `.select("*")` with no filter, fetches the entire `pages` table, then does client-side slug matching
- Files: `src/pages/PagePreview.tsx` (lines 31-43)
- Cause: Pages are identified by generated slugs derived from their title, not stored as a slug column in the database
- Improvement path: Add a `slug` column to the `pages` table with a unique index; query by slug directly. Until then, at minimum add pagination or a row limit.

**`SectionPage` fetches page with `.limit(1).single()` — no slug filtering:**
- Problem: The public section page (`/s/:slug`) fetches only the first page from the database regardless of slug, then filters sections by slug client-side
- Files: `src/pages/SectionPage.tsx` (lines 47-51)
- Cause: Same missing slug column issue as `PagePreview`
- Improvement path: Same as above — add a slug column or at minimum validate this returns the correct page

**`select("*")` used in 15+ query sites:**
- Problem: Multiple queries fetch entire page rows including the large `sections` JSONB column when only a subset of fields is needed
- Files: `src/pages/Blog.tsx`, `src/pages/BlogPost.tsx`, `src/lib/githubExporter.ts`, `src/pages/PagePreview.tsx`, `src/components/public/sections/BlogSection.tsx`, `src/hooks/editor/usePageCRUD.ts`
- Cause: Convenience; no performance pressure yet
- Improvement path: Use explicit field selection for non-editor queries (e.g., blog posts list doesn't need the full page `sections` array)

**Media download is unbounded during export:**
- Problem: Export downloads all external images concurrently in batches of 5, with no total timeout. A page with many large images (up to 10MB each) could block the export process for minutes
- Files: `server/lib/media-embedder.ts` (lines 319-379)
- Cause: No overall export timeout; only per-file size check
- Improvement path: Add a total media download timeout; consider making media embedding optional with a UI toggle

**Export cache is unbounded in size:**
- Problem: Each export can contain many megabytes of base64-encoded image data in the in-memory `Map`; multiple concurrent exports could exhaust server memory
- Files: `server/lib/export-cache.ts`
- Cause: TTL cleanup only runs on `storeExport` calls (not on a timer); if no new exports are triggered, old large entries persist until the 15-minute window naturally expires
- Improvement path: Add a `setInterval` cleanup timer; set a maximum cache size limit; consider writing temp files to disk for large exports

---

## Fragile Areas

**`getInstallationOwner` relies on at least one repository existing:**
- Files: `server/lib/github-auth.ts` (lines 217-239)
- Why fragile: `getInstallationOwner` fetches `installation/repositories?per_page=1` and reads `repositories[0].owner.login`. If the GitHub App installation has zero repositories, this throws `"No repositories found for this installation"`. Any check-repo or push call fails until a repo exists.
- Safe modification: The owner could be read directly from the installation metadata (`/app/installations/:id`) which doesn't depend on repository count
- Test coverage: Test exists but only covers happy path and empty array case

**2-second hard-coded sleep after GitHub repo creation:**
- Files: `server/lib/github-push.ts` (line 97)
- Why fragile: `await new Promise((resolve) => setTimeout(resolve, 2000))` blocks for 2 seconds waiting for GitHub to initialize an auto-initialized repo. This is not guaranteed to be sufficient and adds fixed latency to every first-time publish
- Safe modification: Poll for branch existence with retries and exponential backoff instead of sleeping

**`autoBackupStorage` silently swallows localStorage quota errors:**
- Files: `src/lib/autoBackupStorage.ts` (lines 65-68)
- Why fragile: `saveBackup` catches errors and returns `null` silently. If `localStorage` is full (e.g., large page with many sections), backups silently stop being saved. The user sees no warning until they try to recover and find nothing.
- Test coverage: No test for quota exceeded scenario
- Safe modification: Check `getBackupStorageUsage()` before saving; warn user proactively when approaching 4MB limit

**`usePageCRUD.loadPage` silently selects last-updated owned page:**
- Files: `src/hooks/editor/usePageCRUD.ts` (lines 93-96)
- Why fragile: When a user has multiple pages, the editor always opens the most-recently-updated owned page. If a user navigates away and returns, they may open a different page than expected. There is no persistent "last edited page" preference.
- Safe modification: Persist the last-opened page ID in `localStorage` and restore it on next load

**`parseMarkdown` has a fragile HTML detection heuristic:**
- Files: `src/lib/public/markdownParser.ts` (lines 8-11)
- Why fragile: If blog content contains any `<p>`, `<div>`, `<h1-6>`, `<ul>`, `<ol>`, `<li>`, `<strong>`, `<em>`, `<a>`, `<br>`, or `<span>` tag, the entire content is passed through as-is without escaping or sanitization. This means any partially-HTML blog content is rendered raw.
- Test coverage: Likely untested for the mixed HTML+markdown edge case
- Safe modification: Always sanitize via DOMPurify before rendering; eliminate the HTML detection branch

**File-type validation in upload components uses MIME type only:**
- Files: `src/components/editor/ImageUpload.tsx` (lines 41-44), `src/components/editor/MultiImageUpload.tsx` (lines 28-31)
- Why fragile: MIME type validation is client-side only and can be spoofed. Files with `.jpg` extension but arbitrary content can be uploaded if the browser reports the right MIME type.
- Current mitigation: Supabase Storage has its own validation, but this is not documented or relied upon explicitly
- Safe modification: Add server-side MIME validation or rely on Supabase Storage's content-type checking

---

## Test Coverage Gaps

**`markdownParser.ts` mixed HTML+markdown edge case:**
- What's not tested: The code path where content contains HTML tags and is returned unsanitized
- Files: `src/lib/public/markdownParser.ts` (lines 8-11), `src/lib/public/__tests__/markdownParser.test.ts`
- Risk: XSS via partially-HTML blog content silently bypasses all escaping
- Priority: High

**`autoBackupStorage` localStorage quota exceeded:**
- What's not tested: Behavior when `localStorage.setItem` throws a quota error
- Files: `src/lib/autoBackupStorage.ts` (line 62), `src/lib/__tests__/autoBackupStorage.test.ts`
- Risk: Users silently lose backup protection without knowing
- Priority: Medium

**`PagePreview` full-table scan behavior:**
- What's not tested: Performance-related behavior when many pages exist; what happens if RLS is misconfigured and the query returns no results
- Files: `src/pages/PagePreview.tsx`, `src/pages/__tests__/` (no test file found for PagePreview)
- Risk: Users hit 404 unexpectedly if RLS denies access to their own page row
- Priority: Medium

**`server/index.ts` route handlers are not directly tested:**
- What's not tested: The inline route implementations in `server/index.ts` — tests only cover `server/lib/route-handlers.ts`
- Files: `server/index.ts`
- Risk: `server/index.ts` routes could diverge from the tested `route-handlers.ts` versions without being caught
- Priority: Medium

**`SectionPage` incorrect page selection:**
- What's not tested: Behavior when the database contains multiple pages (`.limit(1)` selects the wrong page based on database ordering)
- Files: `src/pages/SectionPage.tsx` (lines 47-51)
- Risk: Section pages may render content from the wrong page silently
- Priority: High

---

## Scaling Limits

**Single GitHub App installation ID:**
- Current capacity: All users share one GitHub App installation (`GITHUB_APP_INSTALLATION_ID`)
- Limit: All published sites are pushed to repositories under the same GitHub account/org
- Scaling path: Multi-tenant GitHub App support would require per-user installation IDs; currently not architected for this

**In-memory export cache:**
- Current capacity: Bounded only by server RAM; no persistence across restarts
- Limit: Server restart between generate and push (or export-files fetch) causes `"Export not found or expired"` with no retry path
- Scaling path: Replace with Redis or temporary file storage; currently by-design for simplicity

**Form submissions depend on single Resend API key:**
- Current capacity: Resend free tier limits apply to all form submissions across all exported sites
- Limit: Rate limits on the Resend API are shared across all users' form sections
- Scaling path: Per-page Resend API key configuration or a dedicated email sending queue

---

## Dependencies at Risk

**`lovable-tagger` dev dependency:**
- Risk: This is a Lovable platform-specific package injected at dev time only; it has no public documentation and its behavior is opaque
- Files: `vite.config.ts` — conditional import only in dev mode
- Impact: Low — disabled in production; but introduces an undocumented external dependency
- Migration plan: Remove if no longer using the Lovable platform

**Custom `FontSize` TipTap extension uses type casting:**
- Risk: `RichTextEditor.tsx` (lines 599, 606) casts `editor.chain().focus()` as `any` to call `setFontSize` because the custom extension's TypeScript declarations are not properly registered with TipTap's type system
- Files: `src/components/editor/RichTextEditor.tsx`
- Impact: TypeScript provides no autocomplete or safety for font size commands; a TipTap version bump could silently break the extension
- Migration plan: Extend TipTap's `Commands` interface via module augmentation to properly type the custom extension

---

## Missing Critical Features

**No slug column in the `pages` database table:**
- Problem: Pages are identified by generated slugs derived from the title at query time; there is no stored, indexed slug column
- Blocks: Efficient URL-based page routing; the current approach requires fetching all pages to find one by slug
- Files: `src/pages/PagePreview.tsx` (lines 31-43), `src/pages/SectionPage.tsx`

**No CORS configuration on Express server:**
- Problem: The server has no explicit CORS middleware; all cross-origin requests depend on browser same-origin behavior
- Files: `server/index.ts` — no `cors` middleware present
- Blocks: Any scenario where the API is called from a different origin (e.g., exported static sites calling back to the server's `/api/submit-form`)
- Note: The exported static sites generate their own `useFormSubmitStatic.ts` that posts to `/api/submit-form` — if the exported site is hosted at a different domain, these form submissions will fail with CORS errors unless the server is configured to allow the origin

---

*Concerns audit: 2026-02-25*
