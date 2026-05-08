-- Add color_secondary column for user-configurable secondary button/UI color
ALTER TABLE public.pages ADD COLUMN IF NOT EXISTS color_secondary text;
