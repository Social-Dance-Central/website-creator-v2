/**
 * @file DevEditorPreview.tsx
 * @description DEV-ONLY harness to view the editor chrome without Supabase auth
 * or a backend. Mounts EditorLayout with an in-memory sample page so the
 * redesigned toolbar / sidebar / panels / preview / status bar can be inspected
 * locally. The route is gated behind `import.meta.env.DEV` in App.tsx and is
 * never reachable in production. Not part of the product. The fixtures (sample
 * page, `?app=1` / `?pagemenu=` / `?gallery=` / `?carousel=` / `?tickettailor=` / `?store=` / `?tickets=` builders, `?stats=1`
 * visitor numbers) and the
 * fake festival backend live in `src/dev/`; this file only wires the URL params to
 * the editor store. The fake backend patches window.fetch only while this page is
 * mounted (it is restored on unmount).
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { createEditorStore, useAuthStore, useUIStore, useChromeThemeStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import { EditorLayout } from "@/components/editor/EditorLayout";
import type { Page, Section } from "@/types";
import { installFakeFestivalBackend } from "@/dev/fake-festival-backend";
import { SAMPLE_PAGE } from "@/dev/fixtures/sample-page";
import { buildCarouselSection, buildGallerySection, buildTicketTailorSection } from "@/dev/fixtures/perf-sections";
import { buildClassScheduleSection } from "@/dev/fixtures/class-schedule-demo";
import { buildPageMenuDemo } from "@/dev/fixtures/page-menu-demo";
import { applyAppHarness } from "@/dev/fixtures/app-harness";
import { buildStoreSection, installFakeStoreImport, storeDemoEnabled } from "@/dev/fixtures/store-demo";
import { TICKET_STORE_DEMO_PAGE, buildTicketStoreSection, ticketStoreDemoEnabled } from "@/dev/fixtures/ticket-store-demo";
import { seedVisitStatsDemo } from "@/dev/fixtures/visit-stats-demo";
import { writeStorageString } from "@/lib/storage";

export default function DevEditorPreview() {
  const storeApiRef = useRef<EditorStoreApi | null>(null);
  const search = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
  const pageUrl = search?.get("page_url") ?? null;
  // `?app=1&notifications=1` (or `&accounts=1`) points the festival-app plugins at the fake festival
  // backend. Installed in a layout effect so it is in place before any child effect
  // fetches, and restored on unmount so the patch never outlives the preview.
  const fakeBackend = search != null && search.get("app") != null && (search.get("notifications") != null || search.get("accounts") != null);
  useLayoutEffect(() => {
    if (!fakeBackend) return;
    return installFakeFestivalBackend();
  }, [fakeBackend]);
  // `?store=1`: a Store section of real shop data and an offline Store import.
  const storeDemo = storeDemoEnabled();
  useLayoutEffect(() => (storeDemo ? installFakeStoreImport() : undefined), [storeDemo]);
  useEffect(() => {
    if (!pageUrl) return;
    const store = storeApiRef.current;
    let cancelled = false;
    fetch(pageUrl)
      .then((r) => r.json())
      .then((json: unknown) => {
        const data = json as { page?: Page } | Page;
        const loaded = "page" in data && data.page ? data.page : (data as Page);
        if (!cancelled && store) store.getState().setPage(loaded);
      })
      // eslint-disable-next-line no-console -- dev-only harness: surface a bad URL in the console
      .catch((e: unknown) => { console.error("page_url: could not load the page", e); });
    return () => { cancelled = true; };
  }, [pageUrl]);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
    const pageMenuDemo = buildPageMenuDemo();
    const extraSections = [
      buildGallerySection(),
      buildCarouselSection(),
      buildClassScheduleSection(),
      buildTicketTailorSection(),
      buildStoreSection(),
      buildTicketStoreSection(),
      ...(pageMenuDemo?.sections ?? []),
    ].filter((s): s is Section => s !== null);
    // `&app_<field>=<value>` sets any app_* page field (e.g. app_menu_depth=top,
    // app_header_style=app); "true"/"false" become booleans.
    const appFields = Object.fromEntries(
      [...new URLSearchParams(window.location.search)]
        .filter(([key]) => key.startsWith("app_"))
        .map(([key, value]) => [key, value === "true" ? true : value === "false" ? false : value]),
    );
    const page = extraSections.length || Object.keys(appFields).length
      ? ({
          ...SAMPLE_PAGE,
          ...(pageMenuDemo?.app ? { app_mode: true } : {}),
          ...(storeDemo ? { app_store: true } : {}),
          ...(ticketStoreDemoEnabled() ? TICKET_STORE_DEMO_PAGE : {}),
          ...appFields,
          sections: [...(SAMPLE_PAGE.sections ?? []), ...extraSections],
        } as unknown as Page)
      : SAMPLE_PAGE;
    storeApiRef.current.getState().setPage(applyAppHarness(page));
    // `?stats=1`: made-up numbers for Analytics → Visitors.
    seedVisitStatsDemo(page.id);
    // Dev harness has no auth; flag admin so admin-only chrome (e.g. the
    // Advanced tab) is visible for local inspection.
    useAuthStore.getState().setAdmin(true);
    // Optional `?tab=` deep-link so each sidebar tab can be opened directly
    // (used by the visual-review screenshot pass). Any sidebar tab key. Every harness URL
    // parameter is listed in docs/dev-harness.md.
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (tab) useUIStore.getState().setActiveTab(tab);
    const slug = params.get("slug");
    if (slug) useUIStore.getState().setPreviewSlug(slug);
    // Optional `?chrome-theme=dark|light` to preview the chrome dark toggle.
    const chromeTheme = params.get("chrome-theme");
    if (chromeTheme === "dark" || chromeTheme === "light") {
      useChromeThemeStore.getState().setChromeTheme(chromeTheme);
    }
    // Optional `?open=<scope>:<groupId>` pre-opens a PanelList group (for the
    // visual-review screenshot pass), e.g. ?open=personalise:main-hero-section.
    const open = params.get("open");
    if (open) {
      const idx = open.indexOf(":");
      if (idx > 0) {
        writeStorageString(`editor:panel:${open.slice(0, idx)}:open`, open.slice(idx + 1));
      }
    }
  }
  return (
    <EditorLayout
      storeApi={storeApiRef.current}
      pages={[]}
      onSelectPage={() => undefined}
      onCreatePage={() => undefined}
    />
  );
}
