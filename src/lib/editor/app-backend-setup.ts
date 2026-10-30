/**
 * @file app-backend-setup.ts
 * @description Editor-only helpers for Admin → App backend's "Copy setup SQL":
 * fills the generated supabase-app/setup.sql's trailing first-organizer line with
 * the signed-in admin's email so the festival project starts with one organizer.
 * Pure (no DOM, no imports) — also imported by the setup.sql drift test.
 */

/** The last line of supabase-app/setup.sql (scripts/build-app-setup-sql.mjs writes the same text). */
export const FIRST_ORGANIZER_PLACEHOLDER =
  "-- insert into public.app_organizers (email) values ('organizer@example.com') on conflict (email) do nothing;";

/** Conservative address shape: no whitespace or quotes, one "@", a dot in the domain. */
const EMAIL = /^[^\s'"\\@]+@[^\s'"\\@]+\.[^\s'"\\@]+$/;

/**
 * Replace the commented placeholder with a real insert for `email` (lower-cased,
 * the table's canonical form). Without a usable email the commented template is
 * left for the admin to edit by hand — never an insert of a placeholder address.
 */
export function withFirstOrganizer(setupSql: string, email: string | null | undefined): string {
  const address = (email ?? "").trim().toLowerCase();
  if (!EMAIL.test(address) || address.length > 320) return setupSql;
  // The shape check already excludes quotes; doubling them is belt and braces.
  const literal = address.replace(/'/g, "''");
  return setupSql.replace(
    FIRST_ORGANIZER_PLACEHOLDER,
    `insert into public.app_organizers (email) values ('${literal}') on conflict (email) do nothing;`,
  );
}
