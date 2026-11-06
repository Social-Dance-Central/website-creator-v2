/**
 * @file app-footer-slot.tsx
 * @description An "actions" slot at the start of the compact app footer's row
 * of round social buttons (AppFooter). Plugins portal their own round button into it
 * (the Notifications plugin's bell, the Accounts plugin's account button), so the footer never needs to know who.
 *
 * - `AppFooterSlotProvider` (PageChrome) says whether this screen shows the
 *   compact footer at all (`available`: app home with the compact footer, whether
 *   PageChrome or the overlay home renders it), so a filler knows on its FIRST
 *   render — and in the prerendered HTML — not to draw a floating fallback.
 * - `AppFooterSlotTarget` (AppFooter) is the empty container (display: contents,
 *   so portalled buttons join the row's flex gap); its element is captured with a
 *   callback ref, so it only exists after mount.
 * - `wanted`: a filler registers itself so the footer still renders when it has
 *   neither badge nor socials of its own (`want` / `unwant`).
 * Export-safe: React only.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { AppConfig } from "@/lib/public/app-config";

/**
 * The plugins that put a round button in this slot on the app home (AppPluginChrome's
 * mount conditions: the Notifications bell, the Accounts button), as their `resolveAppConfig`
 * flags. AppFooter counts them from the page's settings, before the slot fills, to decide
 * whether the links fold; a new footer plugin is added here (AppPluginChrome.test checks the list
 * against what AppPluginChrome really mounts).
 */
export const FOOTER_SLOT_PLUGINS = ["notifications", "accounts"] as const satisfies readonly (keyof AppConfig)[];

/** How many round buttons plugins add to the footer slot for this config. */
export function footerSlotButtons(app: Pick<AppConfig, (typeof FOOTER_SLOT_PLUGINS)[number]>): number {
  return FOOTER_SLOT_PLUGINS.filter((flag) => app[flag]).length;
}

export interface AppFooterSlot {
  /** This screen renders the compact app footer (known from the first render). */
  available: boolean;
  /** The slot's DOM element; null until the footer has mounted. */
  element: HTMLElement | null;
  /** At least one filler wants the slot. */
  wanted: boolean;
  want: (id: string) => void;
  unwant: (id: string) => void;
}

const AppFooterSlotContext = createContext<AppFooterSlot | null>(null);

const SlotElementSetter = createContext<((el: HTMLElement | null) => void) | null>(null);

export function AppFooterSlotProvider({ available, children }: { available: boolean; children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [fillers, setFillers] = useState<readonly string[]>([]);
  const want = useCallback((id: string) => {
    setFillers((current) => (current.includes(id) ? current : [...current, id]));
  }, []);
  const unwant = useCallback((id: string) => {
    setFillers((current) => (current.includes(id) ? current.filter((f) => f !== id) : current));
  }, []);
  const slot = useMemo<AppFooterSlot>(
    () => ({ available, element: available ? element : null, wanted: available && fillers.length > 0, want, unwant }),
    [available, element, fillers, want, unwant],
  );
  return (
    <AppFooterSlotContext.Provider value={slot}>
      <SlotElementSetter.Provider value={setElement}>{children}</SlotElementSetter.Provider>
    </AppFooterSlotContext.Provider>
  );
}

/** The empty slot container AppFooter renders before the social buttons. */
export function AppFooterSlotTarget() {
  const setElement = useContext(SlotElementSetter);
  return <span ref={setElement} data-app-footer-actions className="contents" />;
}

/** The footer slot, or null when the page has no slot provider (plain tests, exports of other chrome). */
export function useAppFooterSlot(): AppFooterSlot | null {
  return useContext(AppFooterSlotContext);
}
