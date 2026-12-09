-- Add the 'class_schedule' section type (Weekly classes: a class timetable by weekday,
-- typed by hand or read from the school's Bueno account).
-- save_full_page casts incoming JSON to `section_type_v2`, so without this value a page
-- holding the section fails to save with `22P02 invalid input value for enum`.
--
-- Purely additive: everything lives in the section's `content` JSONB. Idempotent, and safe
-- inside the migration transaction because the new value is not used in it.

ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'class_schedule';
