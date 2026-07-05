/**
 * @file PublicLanguageContext.tsx
 * @description Carries the page's current language code down to section
 * components so UI-chrome strings (e.g. the pricing "Most Popular" badge and
 * period labels) can be rendered in that language. Provided by the three public
 * renderers (PublicLanding / SectionPage / SectionPagePreview); defaults to
 * "en" when no provider is present, so components render fine in isolation
 * (e.g. unit tests).
 */

import { createContext, useContext } from "react";

const PublicLanguageContext = createContext<string>("en");

export const PublicLanguageProvider = PublicLanguageContext.Provider;

/** Returns the current page language code, or "en" outside a provider. */
export function usePublicLanguageCode(): string {
  return useContext(PublicLanguageContext);
}
