/**
 * @file PublicLanguageContext.tsx
 * @description Carries the page's current language code down to section
 * components so UI-chrome strings (e.g. the pricing "Most Popular" badge and
 * period labels) can be rendered in that language. Provided by the three public
 * renderers (PublicLanding / SectionPage / SectionPagePreview); defaults to
 * "en" when no provider is present, so components render fine in isolation
 * (e.g. unit tests). The provider also names the close button of every `ui/dialog`
 * below it (session, share, tutorial, cookie preferences) in that language.
 */

import { createContext, useContext, type ReactNode } from "react";
import { DialogCloseLabelProvider } from "@/components/ui/dialog-close-label";
import { t } from "@/lib/public/ui-strings";

const PublicLanguageContext = createContext<string>("en");

export function PublicLanguageProvider({ value, children }: { value: string; children?: ReactNode }) {
  return (
    <PublicLanguageContext.Provider value={value}>
      <DialogCloseLabelProvider value={t("chromeClose", value)}>{children}</DialogCloseLabelProvider>
    </PublicLanguageContext.Provider>
  );
}

/** Returns the current page language code, or "en" outside a provider. */
export function usePublicLanguageCode(): string {
  return useContext(PublicLanguageContext);
}
