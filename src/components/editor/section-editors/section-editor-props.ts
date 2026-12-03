import type { SECTION_TYPE, SectionTypeValue } from "@/constants/section-types";
import type { SectionContentPatch } from "@/lib/public/section-write";
import type { PublicSchedule } from "@/lib/public/schedule";

type NonEditableSectionType = typeof SECTION_TYPE.EMPTY | typeof SECTION_TYPE.METADATA;
export type EditableSectionType = Exclude<SectionTypeValue, NonEditableSectionType>;

/**
 * Props every section-content editor receives. Generic per section type `T` (Tier 4
 * of the sections type-safety hardening plan) so `onContentChange` is checked against
 * `SectionContentPatch<T>` — the write-side mirror of `SectionContentBag<T>`
 * (`@/lib/public/section-write`, `@/lib/public/section-fields`) — INSTEAD of a loose
 * `Record<string, unknown>`, catching a typo'd/wrong-type key at compile time.
 *
 * Defaults to the full `EditableSectionType` union (unchanged behavior) so the
 * registry — which dispatches across ALL editable types generically and can't know a
 * single literal `T` — keeps working exactly as before. `content` deliberately stays
 * `Record<string, unknown>`: only individual editors that opt in by naming a literal
 * `T` (e.g. `EditorProps<"about">`) get the narrower `onContentChange`; the rest are
 * migrated incrementally (see AboutEditor.tsx / ButtonEditor.tsx).
 *
 * Lives in this leaf module (NOT in SectionEditorRegistry.tsx) so that the editors can
 * import it without importing back from the registry — the registry lazy-imports every
 * editor, so an editor→registry edge would be a cyclic import (the graph `graph:check`
 * ratchet forbids cycles). This module imports only leaf constants/types.
 */
/** The page fields the ticket email uses (branding, dates, place), for the Ticket store's email preview. */
export interface TicketEmailPageFields {
  title?: string;
  color_primary?: string;
  color_background?: string;
  logo?: string;
  seo_image?: string;
  start_date?: string;
  end_date?: string;
  location_text?: string;
  font_heading?: string;
  /** The editor's current language: "Preview email" shows the email a buyer on that language gets. */
  language?: string;
}

export interface EditorProps<T extends EditableSectionType = EditableSectionType> {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: SectionContentPatch<T>) => void;
  pageId?: string;
  /** All sections — `navigation_mode`/`page_slug` let the link picker group pages vs sections. */
  sections?: { id: string; label: string; navigation_mode?: string; page_slug?: string; show?: boolean }[];
  /** The page's festival schedule (first Schedule section), for editors that pick
   *  sessions from it. Only computed for those section types. */
  schedule?: PublicSchedule;
  /** The page's branding for the Ticket store's "Preview email" (only for that section type). */
  emailPage?: TicketEmailPageFields;
  /** Poll and survey editors: the festival-backend ids (`poll_id` / `survey_id`) the OTHER
   *  sections of the same type on the page use, so a new id never repeats one of them. */
  backendIdsInUse?: readonly string[];
}
