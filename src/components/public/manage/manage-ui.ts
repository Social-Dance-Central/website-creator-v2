/**
 * @file manage-ui.ts
 * @description Small shared pieces of the `/manage` screens: the Tailwind class
 * strings every form control and button uses, the translator hook bound to the
 * site language and the attendee search predicate. Export-safe.
 */
import { useCallback } from "react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tm, type ManageStringKey } from "@/lib/public/manage-strings";
import type { Attendee } from "@/lib/public/organizer-api";

export const inputClass =
  "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary";
export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
export const ghostButton = "inline-flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold";

export type ManageText = (key: ManageStringKey, vars?: Record<string, string | number>) => string;

/** `/manage` strings in the site language (English outside a language provider). */
export function useManageText(): ManageText {
  const lang = usePublicLanguageCode();
  return useCallback((key, vars) => tm(key, lang, vars), [lang]);
}

export function matches(attendee: Attendee, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [attendee.name, attendee.ticket_id, attendee.email, attendee.wristband_id].some((v) => v && v.toLowerCase().includes(q));
}
