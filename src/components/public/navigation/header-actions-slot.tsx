/**
 * @file header-actions-slot.tsx
 * @description A generic, content-agnostic "actions" slot on the right of the
 * app-mode header (AppHeader). The page chrome only provides the empty slot; any
 * section or plugin can fill it by portalling its own controls into the slot
 * element (see `useHeaderActionsSlot`), so the chrome never needs to know who.
 *
 * - `HeaderActionsSlotProvider` (PageChrome) says whether this page renders an app
 *   header at all (`available`), so a section knows on its FIRST render — and in
 *   the prerendered HTML — whether to draw inline controls instead.
 * - `HeaderActionsSlotTarget` (AppHeader) is the empty container; its element is
 *   captured with a callback ref, so it only exists after mount and lives in the
 *   same document as the header (the editor preview's iframe included).
 * - Claiming: several fillers may ask; the first mounted owns the slot and the
 *   next one inherits it when the owner unmounts (`claim` / `release`).
 * Export-safe: React only.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface HeaderActionsSlot {
  /** The page renders an app header with a slot (known from the first render). */
  available: boolean;
  /** The slot's DOM element; null until the header has mounted. */
  element: HTMLElement | null;
  /** Id of the filler that currently owns the slot, or null. */
  owner: string | null;
  claim: (id: string) => void;
  release: (id: string) => void;
}

const HeaderActionsSlotContext = createContext<HeaderActionsSlot | null>(null);

const SlotElementSetter = createContext<((el: HTMLElement | null) => void) | null>(null);

export function HeaderActionsSlotProvider({ available, children }: { available: boolean; children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [claimants, setClaimants] = useState<readonly string[]>([]);
  const claim = useCallback((id: string) => {
    setClaimants((current) => (current.includes(id) ? current : [...current, id]));
  }, []);
  const release = useCallback((id: string) => {
    setClaimants((current) => (current.includes(id) ? current.filter((c) => c !== id) : current));
  }, []);
  const slot = useMemo<HeaderActionsSlot>(
    () => ({ available, element: available ? element : null, owner: claimants[0] ?? null, claim, release }),
    [available, element, claimants, claim, release],
  );
  return (
    <HeaderActionsSlotContext.Provider value={slot}>
      <SlotElementSetter.Provider value={setElement}>{children}</SlotElementSetter.Provider>
    </HeaderActionsSlotContext.Provider>
  );
}

/** The empty slot container AppHeader renders on the right (same 40px-per-button geometry as the back button). */
export function HeaderActionsSlotTarget() {
  const setElement = useContext(SlotElementSetter);
  return <div ref={setElement} data-header-actions className="absolute right-3 flex items-center gap-1" />;
}

/** The header slot, or null when the page has no slot provider (plain tests, exports of other chrome). */
export function useHeaderActionsSlot(): HeaderActionsSlot | null {
  return useContext(HeaderActionsSlotContext);
}
