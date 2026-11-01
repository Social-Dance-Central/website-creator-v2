/**
 * @file ManageLayout.tsx
 * @description The themed page shell of `/manage`: the festival's colours, a
 * phone-width column and the header with the app name and the sign-out button.
 * Export-safe.
 */
import { useMemo, type ReactNode } from "react";
import { LogOut } from "lucide-react";
import { resolveAppIdentity } from "@shared/app-identity";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { buildThemeVars } from "@/lib/public/theme-vars";
import type { OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";
import { ghostButton, useManageText } from "./manage-ui";

export function ManageLayout({
  page,
  session,
  onSignOut,
  children,
}: {
  page: Partial<Page>;
  /** Present once signed in: shows the sign-out button. */
  session: OrganizerSession | null;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const text = useManageText();
  const colors = useEffectiveColors(page);
  const appName = resolveAppIdentity(page).name;
  const themeStyle = useMemo(
    () => ({ ...buildThemeVars(colors, { borderRadius: "12px", shadow: "none", fontHeading: "inherit" }), minHeight: "100vh" }),
    [colors],
  );

  return (
    <div data-theme-root className="bg-background text-foreground" style={themeStyle}>
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 pb-8 pt-[max(16px,env(safe-area-inset-top))]">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{text("manageEyebrow")}</p>
            <h1 className="truncate text-xl font-bold">{appName}</h1>
          </div>
          {session && (
            <button type="button" onClick={onSignOut} className={ghostButton} aria-label={text("signOutAs", { email: session.email })}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> {text("signOut")}
            </button>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}
