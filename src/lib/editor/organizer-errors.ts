/**
 * @file organizer-errors.ts
 * @description A festival-project (organizer API) error as one sentence in the EDITOR's
 * language. `OrganizerApiError` messages are English (they are written for the exported
 * `/manage` screens, which translate by `reason`/`kind` themselves), so putting
 * `error.message` inside a translated toast gave Spanish editors mixed-language text.
 * This picks an editor string from, in order: the client's stable
 * `reason`, then the error `kind` (network, sign-in, not an organizer, conflict, busy,
 * server). Every client-side input check in organizer-api.ts carries a reason (pinned by
 * organizer-errors.test.ts); an "invalid" error with neither a reason nor a backend code
 * keeps its own message. Used by "Publish scores" (`use-publish-scores.ts`), the
 * Notifications panel (`Announcements.tsx` `describeError`) and the organizer sign-in
 * (`FestivalSignIn.tsx`). Editor-only.
 */
import { i18nextEditor } from "@/i18n/i18n";
import { LIVE_SCORE_POINTS_MAX, LIVE_SCORE_TEAMS_MAX, MAX_CODES_PER_BATCH, OrganizerApiError } from "@/lib/public/organizer-api";

/** The editor-language text of a client-raised `reason`, or undefined for one the editor has no text for. */
function byReason(error: OrganizerApiError): string | undefined {
  switch (error.reason) {
    case "kind_unsupported":
      return i18nextEditor.t("This festival backend is out of date: run the latest setup SQL (Admin → App backend) to send typed announcements.");
    case "too_many_teams":
      return i18nextEditor.t("Too many teams: at most {{max}} can be published.", { max: error.params.max ?? String(LIVE_SCORE_TEAMS_MAX) });
    case "score_out_of_bounds":
      return i18nextEditor.t("A team id is too long, or its points are not between -{{max}} and {{max}}.", {
        max: Number(error.params.max ?? LIVE_SCORE_POINTS_MAX).toLocaleString(i18nextEditor.language),
      });
    case "bad_email":
      return i18nextEditor.t("Enter a valid email address.");
    case "code_required":
      return i18nextEditor.t("Enter the code from the email.");
    case "code_wrong":
      return i18nextEditor.t("That code is wrong or has expired. Request a new one.");
    case "title_required":
      return i18nextEditor.t("Enter a title.");
    case "batch_name":
      return i18nextEditor.t("Give the batch a name (up to 80 characters).");
    case "code_count":
      return i18nextEditor.t("Choose between 1 and {{max}} codes.", { max: error.params.max ?? String(MAX_CODES_PER_BATCH) });
    case "bad_group_link":
      return i18nextEditor.t("That isn't a WhatsApp group invite (https://chat.whatsapp.com/…).");
    case "needs_setup":
      return i18nextEditor.t("This festival backend is out of date: run the latest setup SQL (Admin → App backend).");
    case "base_url":
      return i18nextEditor.t("Use only the address, without a path: https://app.festival.com");
    default:
      return undefined;
  }
}

/**
 * The message to show for a failed organizer / festival-project call, in the editor's
 * language (see the file header). `fallback` (translated by the caller) is used for
 * anything that is not an error with a message.
 */
export function organizerErrorMessage(error: unknown, fallback: string = i18nextEditor.t("Something went wrong.")): string {
  if (!(error instanceof OrganizerApiError)) return error instanceof Error ? error.message || fallback : fallback;
  const reasonText = byReason(error);
  if (reasonText) return reasonText;
  switch (error.kind) {
    case "network":
      return i18nextEditor.t("No connection to the festival project. Check your internet connection and try again.");
    case "auth":
      return i18nextEditor.t("Your festival project sign-in has ended. Sign in again.");
    case "forbidden":
      return i18nextEditor.t("This email is not an organizer of this app.");
    case "conflict":
      return i18nextEditor.t("The festival project already has this value.");
    case "invalid":
      // A client-side input check (no backend code) already names the field to fix.
      return error.code === "" && error.message
        ? error.message
        : i18nextEditor.t("The festival project refused this value.");
    case "server":
      return error.status === 429
        ? i18nextEditor.t("Too many attempts. Wait a moment and try again.")
        : i18nextEditor.t("The festival project is not answering right now. Try again in a moment.");
  }
}
