-- Add the `ticket_store` section type (Ticket store plugin, websites and apps: passes sold
-- with Stripe's embedded checkout; orders and tickets in the site's own Turso database).
--
-- save_full_page casts incoming section JSON straight to section_type_v2, so Postgres
-- must know this value before a page holding a ticket store section can be saved (otherwise
-- the save aborts with 22P02 invalid input value for enum). Mirrors the zod enum in
-- src/schemas/section.ts and SECTION_TYPE_VALUES in server/shared/section-enums.ts.
ALTER TYPE section_type_v2 ADD VALUE IF NOT EXISTS 'ticket_store';
