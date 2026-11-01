/**
 * @file use-schedule-header-slot.ts
 * @description The Schedule section's claim on the app header's generic actions
 * slot. With an app header the section claims the slot and the caller portals the
 * eye (my schedule) + bookmark (edit mode) buttons into `headerHost` (post-mount:
 * the slot element only exists once the header has mounted); otherwise — site
 * header, or another schedule section already owns the slot — `inHeader` is false
 * and the section draws the inline "My schedule" pill. Export-safe.
 */
import { useEffect } from "react";
import { useHeaderActionsSlot } from "@/components/public/navigation/header-actions-slot";

export function useScheduleHeaderSlot(sectionId: string, enableBookmarks: boolean): { inHeader: boolean; headerHost: HTMLElement | null } {
  const slot = useHeaderActionsSlot();
  const slotClaim = slot?.claim;
  const slotRelease = slot?.release;
  const slotAvailable = slot?.available === true && enableBookmarks;
  useEffect(() => {
    if (!slotAvailable) return;
    slotClaim?.(sectionId);
    return () => { slotRelease?.(sectionId); };
  }, [slotAvailable, slotClaim, slotRelease, sectionId]);
  // Until the claim resolves (first render, prerender) the slot counts as ours so
  // the inline pill never flashes in on app-header pages.
  const inHeader = slotAvailable && (slot.owner === null || slot.owner === sectionId);
  const headerHost = inHeader && slot.owner === sectionId ? slot.element : null;
  return { inHeader, headerHost };
}
