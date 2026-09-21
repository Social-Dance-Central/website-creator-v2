-- Backfill: side margins default to "small".
--
-- "Side margins" is the per-section `full_width_inset` field ("none"|"small"|"large")
-- stored in sections.design; it only affects full-width sections. The default was
-- flipped from edge-to-edge ("none") to "small" in the app (see
-- src/lib/public/section-spacing.ts::fullWidthInsetClass). This stamps "small" into
-- existing full-width sections that have no explicit inset so their stored data
-- matches the new default.
--
-- Scope: only layout = 'full-width' (card / card-grid sections ignore the field).
-- Only fills sections MISSING the key, so any section explicitly set to "large"
-- keeps its value. Old "None" choices were stored as an absent key (undefined), so
-- they correctly become "small" here — matching the "everything small" intent.

UPDATE public.sections
SET design = jsonb_set(design, '{full_width_inset}', '"small"'::jsonb, true)
WHERE layout = 'full-width'
  AND NOT (design ? 'full_width_inset');
