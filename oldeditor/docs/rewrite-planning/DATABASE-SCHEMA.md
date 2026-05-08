# Database Schema Redesign — Normalized Postgres for Website Builder

## Summary

Complete greenfield schema replacing the current single-`pages`-table-with-JSONB design.
The new schema breaks the god-object into **8 core tables** plus 2 operational tables,
while preserving the ability to retrieve ALL page content in a single round-trip via
a Postgres function that returns a composite JSON document.

**Design philosophy**: Normalize where it gives us queryability and integrity
(sections, translations, blog posts, export jobs). Keep JSONB where the data is
truly polymorphic and rarely queried independently (section content, color palette,
CTA configs, footer config).

## Schema Overview

```
themes                  -- predefined + user-created color palettes (standalone reference table)
pages                   -- identity, hero, status, metadata
├── page_settings       -- 1:1 — theme_id FK, color overrides, typography, animations, SEO, CTAs, footer, language config
├── sections            -- 1:N — section metadata as columns, content as JSONB
│   └── section_translations -- per-section, per-locale text overrides
├── page_translations   -- per-page, per-locale text overrides
├── blog_posts          -- 1:N — blog content linked to page
├── page_collaborators  -- N:N — shared access
├── export_jobs         -- async export pipeline tracking
└── user_roles          -- app-wide role assignments
```

## Key Queries

### Full page export (single round-trip)
```typescript
const { data } = await supabase.rpc('get_full_page', { _page_id: pageId });
```

### Full page import (atomic transaction)
```typescript
const { data: newPageId } = await supabase.rpc('import_full_page', {
  _owner_id: userId,
  _data: pageJson
});
```

See the full SQL in the migration file below.

## Themes & Color Resolution

Every page references a theme via `page_settings.theme_id`. The `themes` table holds both system presets and user-created themes. The `page_settings.colors` JSONB stores **sparse overrides** on top of the theme — only keys the user changed.

**Resolution logic:**
```typescript
const effective = { ...theme.colors, ...pageSettings.colors };
```

**Reset to original:** Clear overrides to `{}` — the theme stays, customizations are wiped.

**User theme creation:** Copy a system preset into a new `themes` row with `is_system=false`, `owner_id=user`, `source_theme_id=original`. Reset a user theme by copying `colors` back from `source_theme_id`.

### `themes` table

```sql
CREATE TABLE themes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text UNIQUE NOT NULL,          -- 'midnight-dance', 'warm-studio'
  label           text NOT NULL,                 -- 'Midnight Dance'
  category        text,                          -- 'dark', 'light', 'vibrant'
  colors          jsonb NOT NULL,                -- canonical 14-key palette
  css_variables   jsonb DEFAULT '{}',            -- extra CSS vars: shadows, radii, gaps (future)
  custom_css      text DEFAULT '',               -- full CSS escape hatch (future)
  is_system       boolean DEFAULT true,          -- true = preset, false = user-created
  owner_id        uuid REFERENCES auth.users,    -- null for system themes, set for user themes
  source_theme_id uuid REFERENCES themes(id),    -- what this was copied from (enables reset)
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

-- Indexes
CREATE INDEX idx_themes_owner ON themes(owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX idx_themes_system ON themes(is_system) WHERE is_system = true;
```

### `page_settings.theme_id` (addition)

```sql
theme_id uuid REFERENCES themes(id)  -- FK to active theme
colors   jsonb DEFAULT '{}'           -- sparse overrides on top of theme (not full palette)
```

## Trade-offs

| Decision | Pros | Cons |
|----------|------|------|
| **page_settings as 1 table with JSONB sub-objects** | Single JOIN for full load; logical grouping | JSONB updates require read-modify-write |
| **sections as proper table** | Indexed ordering; type constraints; individual CRUD | Extra JOIN; reordering touches multiple rows |
| **Translations as separate tables** | Per-locale queries; clean CRUD | More tables; aggregation needed for export |
| **section.content as JSONB** | 22 types without schema changes; read as unit | No column-level constraints on content |
| **export_jobs in DB** | Survives restarts; RLS; audit trail | Slightly higher latency than in-memory |
| **get_full_page() as RPC** | Single round-trip; structured JSON | Must update function when schema changes |
| **themes as separate table + sparse overrides** | Preset themes, user copies, reset-to-original, future CSS theming | Extra JOIN to resolve colors; merge logic in app or RPC |

## Full Migration SQL

See: `supabase/migrations/` in the new project (to be created during Phase 0).
The complete SQL is tracked in the plan agent's output and will be committed as the first Supabase migration.
