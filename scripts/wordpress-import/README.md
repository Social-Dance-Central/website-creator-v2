# WordPress → editor importer (Terra Livre Resort)

A reusable WXR (WordPress eXtended RSS) → editor-page converter, built for the
`terralivreresort.com` migration. Turns a WordPress export into a single editor
`pages_v2` site (flat `sections[]` with `metadata` nav nodes for sub-pages) plus
`blog_posts`, and (optionally) migrates media into R2.

Source export: `.context/attachments/wx8eFD/terralivreresort.WordPress.2026-09-22.xml`
All intermediate artifacts land in `.context/terralivre/` (gitignored).

## Pipeline

| Step | Script | Runtime | Output |
|---|---|---|---|
| 1. Parse WXR | `parse-wxr.mjs` | node | `.context/terralivre/model.json` |
| 2. Assemble site | `build-site.mjs` | node | `.context/terralivre/site.page.json` |
| 3+4. Seed DB (migrates media → R2 inline when `R2_*` is set) | `seed.ts` | tsx + service-role (+ R2 env) | pages_v2 + sections + blog_posts, with CDN URLs |

`seed.ts` migrates media to R2 **before** writing the page when `R2_*` env is present, so
the seeded page is correct on FIRST open — title, branding, and CDN images all in place.
That's why no collab-doc reset is needed for a freshly-seeded page (see below).

`blocks-to-sections.mjs` (the Gutenberg-block → section mapper) and
`blog-posts.mjs` are libraries used by steps 2 and 4.

The one-off recovery scripts written while seeding Terra Livre (`diagnose-save.ts`,
`apply-page-json.ts`, `improve-prod.ts`) live in
`scripts/archive/2026-09-wordpress-import-recovery/` (see `scripts/archive/README.md`).

## Run it (local stack)

```bash
# Prereqs: Docker running + `supabase start` (see docs/LOCAL_DEVELOPMENT.md)

# 1 + 2 — offline, no stack needed:
node scripts/wordpress-import/parse-wxr.mjs
node scripts/wordpress-import/build-site.mjs

# 4 — seed the local stack (original WP media URLs work for review):
eval "$(supabase status -o env | sed 's/^/export /')" \
  && tsx scripts/wordpress-import/seed.ts rodrigo@rodrigomompo.com

# Then open the editor for the printed page id and review every page in the Pages tab.
```

## Fix an already-seeded page IN PLACE (keeps the pageId)

`improve-prod.ts` fixes a page that's already seeded (e.g. in prod) without a re-seed:
sets the Terra Livre branding (logo / favicon / hero banner, drops the "Powered by
Social Dance Central" footer badge) AND migrates every external `terralivreresort.com`
image/PDF into R2 (server-side download → CDN, so it works even where the WP host is
blocked, e.g. the Spain Cloudflare block) and rewrites all references. Idempotent;
dry-run by default.

```bash
set -a && . ./.env.prod && set +a   # PROD SUPABASE URL + service-role key (+ R2_* for media)
tsx scripts/archive/2026-09-wordpress-import-recovery/improve-prod.ts <pageId>           # dry-run
tsx scripts/archive/2026-09-wordpress-import-recovery/improve-prod.ts <pageId> --apply   # write
```

If `R2_*` isn't in the env it does **branding only** — then migrate images via the
editor's **Advanced → Media Migration** panel (it also picks up the new branding URLs).

**Why it also resets the Y.Doc:** once a page has been opened in the collab editor a
`page_ydoc` row becomes authoritative — `loadOrHydrateYDoc` returns it verbatim with no
re-hydrate, so normalized-table writes (title, branding, media) never surface (that's the
"still says Untitled" symptom). The script calls `deactivate_page_collaboration(pageId)`
after saving so the next open re-hydrates from the corrected tables. **Close the editor
tab before running**, then reopen it after.

## Promote to prod (later, separate)

```bash
# 3 — migrate media into R2 first (needs R2_* env), then re-seed against prod:
set -a && . ./.env && set +a
tsx scripts/wordpress-import/migrate-media.ts <pageId>
# point env at prod service-role + prod URL, then:
tsx scripts/wordpress-import/seed.ts <owner-email>
```

## Tests

```bash
npx vitest run scripts/wordpress-import/
```

- `blocks-to-sections.test.mjs` — block→section mapping per type.
- `site-schema.test.mjs` — the assembled page passes the REAL `pageSchema` /
  `sectionSchema` strictly (nothing would be quarantined at editor load).

## Block → section mapping (fidelity notes)

- paragraph / heading / list → coalesced into `about` (rich HTML).
- image → `image`; tiled-gallery → `enhanced_gallery`; YouTube/Vimeo → `html_block`
  iframe; buttons + WhatsApp → `button`; Jetpack contact-form → `form`; PDF `file`
  → `downloads`; table/html → `html_block`.
- **Lossy (flagged as warnings by build-site):** multi-column/grouped layouts are
  flattened to a vertical stack; `[trustindex]` Google-reviews + Ninja-Table
  shortcodes are dropped (rebuild natively). Dated copy ("2024", "Verano 2023")
  and empty forms (no notification email) need manual follow-up.
- Skipped pages: `Inicio` (query-only), the draft "Servicios", the private
  "RESERVAS TRANSFER", and the cookie-policy stub (native cookie consent covers it).

## What the assembler produces

- Home = WP page 72 → Main-page content.
- WP menu tree → nested `metadata` page nodes (exact hierarchy, incl. dropdowns);
  duplicate menu links to an already-placed page → internal link nodes; Instagram /
  Google Maps → external nodes; blog page → a native `blog` section.
- Pages absent from the menu → hidden pages (own URL, not in nav) so no content is lost.
- Internal `https://terralivreresort.com/<slug>/` links → editor-relative `/<slug>`.
