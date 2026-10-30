import { describe, expect, it } from "vitest";
import { FIRST_ORGANIZER_PLACEHOLDER, withFirstOrganizer } from "../app-backend-setup";

const SQL = `create table x;\n${FIRST_ORGANIZER_PLACEHOLDER}\n`;

describe("withFirstOrganizer", () => {
  it("replaces the commented placeholder with a real, lower-cased insert", () => {
    expect(withFirstOrganizer(SQL, " Admin@Fest.ES ")).toBe(
      "create table x;\ninsert into public.app_organizers (email) values ('admin@fest.es') on conflict (email) do nothing;\n",
    );
  });

  it.each([null, undefined, "", "not-an-email", "a'; drop table x; --@x.y", "a b@c.d"])(
    "keeps the commented template for an unusable email (%s)",
    (email) => {
      expect(withFirstOrganizer(SQL, email)).toBe(SQL);
    },
  );
});
