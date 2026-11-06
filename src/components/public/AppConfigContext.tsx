/**
 * @file AppConfigContext.tsx
 * @description The page's resolved app-mode settings, computed ONCE per page and shared down
 * the render tree (like {@link file://./SiteBaseUrlContext.tsx}). `resolveAppConfig` parses the
 * backend URL, decodes the anon key's JWT and the VAPID key and runs the identity rule, and
 * `enabledPlugins` builds a Set: both used to run again in every `SectionRenderer` render (once per
 * section, on websites too) on top of PageChrome / PublicLanding / SectionPagePreview.
 *
 * - `useBuiltAppConfig(page)` builds the value, memoized on the page object (the root component
 *   of a render tree calls it once);
 * - `AppConfigProvider` shares it; `PageChrome` always provides it, so every section below sees it;
 * - `useAppConfig(page)` reads it. The context is only trusted when it was built for THIS page
 *   object (a section handed a modified copy of the page, or rendered outside a provider in a
 *   test, computes its own), so a stale value can never be returned.
 * Export-safe: no editor imports.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { enabledPlugins, type AppPluginId } from "@shared/app-plugins";
import { resolveAppConfig, type AppConfig } from "@/lib/public/app-config";
import type { Page } from "@/types";

export interface AppConfigValue {
  /** The page object the value was built from. */
  page: Partial<Page>;
  app: AppConfig;
  /** `enabledPlugins(page)`. */
  plugins: ReadonlySet<AppPluginId>;
}

const AppConfigContext = createContext<AppConfigValue | null>(null);

/** Shares an already-built value (see {@link useBuiltAppConfig}) with the tree below. */
export function AppConfigProvider({ value, children }: { value: AppConfigValue | null; children: ReactNode }) {
  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
}

/** Builds the page's app config + enabled plugins, once per page object. */
export function useBuiltAppConfig(page: Partial<Page> | null | undefined): AppConfigValue | null {
  return useMemo(() => (page ? { page, app: resolveAppConfig(page), plugins: enabledPlugins(page) } : null), [page]);
}

/** The shared value when it was built for this very page object; otherwise built (and memoized) here. */
export function useAppConfig(page: Partial<Page>): AppConfigValue {
  const shared = useContext(AppConfigContext);
  const own = useMemo(() => (shared?.page === page ? null : { page, app: resolveAppConfig(page), plugins: enabledPlugins(page) }), [shared, page]);
  return shared?.page === page ? shared : (own as AppConfigValue);
}
