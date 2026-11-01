/**
 * @file app-footer-slot.tsx
 * @description An "actions" slot at the start of the compact app footer's row
 * of round social buttons (AppFooter). Plugins portal their own round button into it
 * (the Notifications plugin's bell), so the footer never needs to know who.
 *
 * - `AppFooterSlotProvider` (PageChrome) says whether this screen shows the
 *   compact footer at all (`available`: app home with the compact footer, whether
 *   PageChrome or the overlay home renders it), so a filler knows on its FIRST
 *   render — and in the prerendered HTML — not to draw a floating fallback.
 * - `AppFooterSlotTarget` (AppFooter) is the empty container (display: contents,
 *   so portalled buttons join the row's flex gap); its element is captured with a
 *   callback ref, so it only exists after mount.
 * - The row is `position: relative`, so a filler's popover can be laid out
 *   against the whole icon row (the bell's outcome bubble opens rightwards
 *   over the socials) — fillers keep their own wrapper unpositioned for that.
 * - `wanted`: a filler registers itself so the footer still renders when it has
 *   neither badge nor socials of its own (`want` / `unwant`).
 * Export-safe: React only.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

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
