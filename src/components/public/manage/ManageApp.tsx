/**
 * @file ManageApp.tsx
 * @description The published app's management screen (`/manage`), for the
 * festival's organizers: sign in with an emailed code, then scan wristbands at
 * the entrance and keep the attendee list — the people behind tickets and
 * wristbands (supabase-app schema 2). Built for the door: the attendee list is
 * loaded once and searched on the phone, a scan resolves locally in an instant,
 * and only an attach/add is a network write. A scanned wristband that is already
 * attached shows who wears it; a new one asks which attendee (by name, ticket or
 * email, or a new one) to attach it to. Talks only to the festival's own
 * project through `createOrganizerApi`; nothing here reaches the editor.
 * Renders a neutral shell until mounted so the prerendered HTML hydrates cleanly.
 *
 * This file only composes the screens, one per file next to it: ManageLayout
 * (shell), SignIn, Workspace (tabs + attendee list) with ScanPanel / ScanResult /
 * ScanAttach and AttendeesPanel / AttendeeForm. The session lives in
 * `useOrganizerSession`. Every string is in the site language
 * (lib/public/manage-strings.ts) and failures are shown as short friendly
 * messages (ErrorNotice). Export-safe.
 */
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { useOrganizerSession } from "@/hooks/public/use-organizer-session";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import type { OrganizerApi } from "@/lib/public/organizer-api";
import type { Page } from "@/types";
import { ManageLayout } from "./ManageLayout";
import { NoBackend } from "./NoBackend";
import { SignIn } from "./SignIn";
import { Workspace } from "./Workspace";
import { useManageText } from "./manage-ui";

export interface ManageAppProps {
  /** The published page (a partial one in the dev harness). */
  page: Partial<Page>;
  /** Test seam: a client built for this page is the default. */
  api?: OrganizerApi;
}

function ManageScreen({ page, api: apiProp }: ManageAppProps) {
  const text = useManageText();
  const { mounted, api, session, staysSignedIn, signOut } = useOrganizerSession(page, apiProp);

  return (
    <ManageLayout page={page} session={api ? session : null} onSignOut={signOut}>
      {!mounted ? (
        <p className="text-sm text-muted-foreground">{text("loading")}</p>
      ) : !api ? (
        <NoBackend />
      ) : !session ? (
        <SignIn api={api} staysSignedIn={staysSignedIn} />
      ) : (
        <Workspace api={api} session={session} />
      )}
    </ManageLayout>
  );
}

export function ManageApp({ page, api }: ManageAppProps) {
  // Same rules as every public page: the site's default language first (so the
  // prerendered HTML hydrates), then ?lang, the stored choice or the browser's.
  const { currentLanguage } = usePublicLanguage({ page });
  return (
    <PublicLanguageProvider value={currentLanguage}>
      <ManageScreen page={page} api={api} />
    </PublicLanguageProvider>
  );
}
