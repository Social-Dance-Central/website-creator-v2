# Legacy-content fix list — prod

Generated 2026-09-21T22:15:56.916633+00:00 · 2a05:d019:cf3:6a02:ee4c:a808:f7cc:9b26/128/postgres
Source: read-only `scripts/list-legacy-occurrences.mjs` (companion to the count scanner).

## Summary

| Category | Kind | Count |
|---|---|---:|
| gallery images | action | 0 |
| button style “primary” | action | 0 |
| action “scroll” | action | 0 |
| hero focal (desktop) | action | 0 |
| hero focal (mobile) | action | 0 |
| card focal | action | 0 |
| legacy card-grid background | autosave | 0 |
| github_repo in settings jsonb | appendix | 0 |
| testimonial legacy author | appendix | 0 |
| testimonial legacy photo | appendix | 0 |
| **total occurrences** | | **0** |

## How to use

- Work top-down: pages are ordered by how many **manual** fixes they carry.
- Each `- [ ]` item is one editor action. A plain **Save does NOT** re-normalize
  `content`-jsonb values, so you must touch the named control for those.
- **Auto-heals on Save** items just need the page opened and Saved once.
- Re-run this script anytime — the list shrinks as you fix pages (progress tracker).

## Pages needing manual fixes (0)

_None._

## Appendix — informational (no editor action)

### github_repo in settings jsonb (0)
Plumbing only — backfills to the pages_v2 column on the next admin save. No editor action.
- _none_

### testimonial legacy author (0)
Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.
- _none_

### testimonial legacy photo (0)
Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.
- _none_

