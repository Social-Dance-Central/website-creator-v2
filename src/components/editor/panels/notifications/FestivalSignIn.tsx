/**
 * @file FestivalSignIn.tsx
 * @description Email → code sign-in to a page's festival project (organizers listed
 * in app_organizers), shared by the Notifications tab (code lists, announcements) and
 * the Schedule tab's Teams group ("Publish scores" with an app backend). The client is
 * the editor's one organizer client for that backend (use-festival-organizer.ts), so
 * signing in once serves both tabs. Signed in, it shows the address and Sign out.
 * Editor-only.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { useAuthStore } from "@/store/auth-store";
import { useOrganizerSessionOf } from "@/hooks/editor/use-festival-organizer";
import { organizerErrorMessage } from "@/lib/editor/organizer-errors";
import type { OrganizerApi } from "@/lib/public/organizer-api";

export function FestivalSignIn({ api, intro }: { api: OrganizerApi; intro?: string }) {
  const { t } = useTranslation("editor");
  const editorEmail = useAuthStore((state) => state.user?.email ?? "");
  const session = useOrganizerSessionOf(api);
  const [email, setEmail] = useState(editorEmail);
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (session) {
    return (
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-chrome-ink-2">{t("Signed in as {{email}}", { email: session.email })}</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => { void api.signOut(); }}>
          <LogOut className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {t("Sign out")}
        </Button>
      </div>
    );
  }

  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      after?.();
    } catch (err) {
      // In the editor's language (bad email, wrong code, not an organizer, offline…), never the API's English.
      setError(organizerErrorMessage(err, t("Something went wrong.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <PanelNote>
        {intro ?? t("Code lists and announcements live in the festival's own project. Sign in with an organizer email: we email you a one-time code.")}
      </PanelNote>
      {step === "email" ? (
        <FieldRow label={t("Organizer email")} error={error}>
          <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); }} autoComplete="email" />
        </FieldRow>
      ) : (
        <FieldRow
          label={t("Code from the email")}
          help={t("Sent to {{email}}. Got a link instead of a code? Update Supabase's Magic Link and Confirm signup templates (Admin → App backend → Organizer sign-in emails).", { email: email.trim().toLowerCase() })}
          error={error}
        >
          <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => { setCode(e.target.value); }} />
        </FieldRow>
      )}
      <div className="flex gap-2">
        {step === "email" ? (
          <Button type="button" size="sm" disabled={busy || !email.trim()} onClick={() => { void run(() => api.requestCode(email), () => { setStep("code"); }); }}>
            {t("Send code")}
          </Button>
        ) : (
          <>
            <Button type="button" size="sm" disabled={busy || !code.trim()} onClick={() => { void run(() => api.verifyCode(email, code)); }}>
              {t("Sign in")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("email"); setCode(""); setError(undefined); }}>
              {t("Change email")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
