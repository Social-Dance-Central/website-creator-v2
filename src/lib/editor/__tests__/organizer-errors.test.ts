/**
 * organizerErrorMessage (ARCH-SCHED-6): festival-project errors are shown in the editor's
 * language, by `reason` first and then by `kind`, never as the English message the
 * organizer API raised; Publish scores and the Notifications panel share it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { activateEditorLocale } from "@/i18n/i18n";
import { OrganizerApiError } from "@/lib/public/organizer-api";
import { organizerErrorMessage } from "../organizer-errors";
import { describeError } from "@/components/editor/panels/notifications/Announcements";

afterEach(async () => {
  await activateEditorLocale("en");
});

const err = (...args: ConstructorParameters<typeof OrganizerApiError>) => new OrganizerApiError(...args);

describe("organizerErrorMessage", () => {
  it("translates by reason, then by kind", async () => {
    await activateEditorLocale("es");
    expect(organizerErrorMessage(err("forbidden", 403, "This email is not an organizer of this app.", "42501")))
      .toBe("Este correo no es organizador de esta app.");
    expect(organizerErrorMessage(err("network", 0, "No connection. Check the wifi or mobile data and try again.")))
      .not.toMatch(/No connection/);
    expect(organizerErrorMessage(err("auth", 401, "Your session has ended. Sign in again."))).not.toMatch(/session has ended/);
    expect(organizerErrorMessage(err("server", 429, "Too many attempts. Wait a moment and try again."))).not.toMatch(/Too many/);
    expect(organizerErrorMessage(err("server", 200, "The festival project did not confirm the scores."))).not.toMatch(/did not confirm/);
    expect(organizerErrorMessage(err("invalid", 400, "Too many teams", "", "too_many_teams", { max: "200" })))
      .toBe("Demasiados equipos: se pueden publicar como máximo 200.");
    expect(organizerErrorMessage(err("invalid", 400, "This festival backend is out of date…", "PGRST204", "kind_unsupported")))
      .toMatch(/^El backend de este festival/);
  });

  it("keeps a client-side input check's own message, and refuses a backend 'invalid' generically", () => {
    expect(organizerErrorMessage(err("invalid", 400, "Enter a title."))).toBe("Enter a title.");
    expect(organizerErrorMessage(err("invalid", 400, "new row violates check constraint \"x\"", "23514")))
      .toBe("The festival project refused this value.");
  });

  it("passes other errors through and falls back for anything without a message", () => {
    expect(organizerErrorMessage(new Error("HTTP 502"))).toBe("HTTP 502");
    expect(organizerErrorMessage("boom", "Couldn't load.")).toBe("Couldn't load.");
    expect(organizerErrorMessage(new Error(""), "Couldn't load.")).toBe("Couldn't load.");
  });

  it("is the Notifications panel's describer too", async () => {
    await activateEditorLocale("es");
    const forbidden = err("forbidden", 403, "This email is not an organizer of this app.", "42501");
    expect(describeError(forbidden)).toBe(organizerErrorMessage(forbidden));
    expect(describeError(forbidden)).toBe("Este correo no es organizador de esta app.");
  });
});
