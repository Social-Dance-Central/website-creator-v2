/**
 * @file search-setup.ts
 * @description The editor's side of the search setup review (Analytics → Search & AI visibility →
 * Search setup). The site name, focus keyword and other search phrases decide which searches the
 * paid visibility check runs, so the owner asks their Claude to review them first, for free,
 * through the editor's connector (`get_search_setup` / `submit_search_setup`, server/web/mcp).
 * Claude stores a proposal in `page_search_setup_proposals`; this module reads it back, turns each
 * proposed field into a change the visibility panel already knows how to show and apply
 * (`page.<field>` targets, `visibility-apply.ts`), and removes it. `findingsOf` names what is
 * wrong with the current setup, with the same rules the connector hands Claude
 * (`setupFindings`, server/shared/search-setup.ts). Row-level security limits all of it to people
 * who can edit the page.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  SEARCH_SETUP_FIELDS,
  searchSetupProposalSchema,
  setupFindings,
  type SearchSetupProposal,
  type SetupFinding,
} from "@shared/search-setup";
import type { Page } from "@/types";
import type { ReportChange } from "./visibility-report";
import type { SiteFacts } from "./site-facts";

export interface StoredProposal {
  proposal: SearchSetupProposal;
  /** When Claude stored it (ISO time, database clock). */
  proposedAt: string;
}

/** A `page_search_setup_proposals` row as the panel uses it; null for anything that is not one. */
export function shapeStoredProposal(row: unknown): StoredProposal | null {
  if (typeof row !== "object" || row === null) return null;
  const { proposal, proposed_at: proposedAt } = row as Record<string, unknown>;
  if (typeof proposedAt !== "string" || Number.isNaN(Date.parse(proposedAt))) return null;
  const parsed = searchSetupProposalSchema.safeParse(proposal);
  return parsed.success ? { proposal: parsed.data, proposedAt } : null;
}

/** The page's stored proposal, or null when Claude has not stored one. */
export async function fetchSearchSetupProposal(pageId: string): Promise<StoredProposal | null> {
  const response = await getSupabaseClient()
    .from("page_search_setup_proposals")
    .select("proposal, proposed_at")
    .eq("page_id", pageId)
    .maybeSingle();
  if (response.error) throw new Error(response.error.message);
  return shapeStoredProposal(response.data as unknown);
}

/**
 * Remove the proposal stored at `proposedAt` (the one the panel shows). A newer proposal that
 * replaced it meanwhile is left alone: returns false, and the panel reads it instead.
 */
export async function removeSearchSetupProposal(pageId: string, proposedAt: string): Promise<boolean> {
  const response = await getSupabaseClient()
    .from("page_search_setup_proposals")
    .delete()
    .eq("page_id", pageId)
    .eq("proposed_at", proposedAt)
    .select("page_id");
  if (response.error) throw new Error(response.error.message);
  return Array.isArray(response.data) && response.data.length > 0;
}

/** Each proposed field as a change for the visibility panel's Apply rows, in a fixed order. */
export function proposalChanges(proposal: SearchSetupProposal): ReportChange[] {
  return SEARCH_SETUP_FIELDS.flatMap((field) => {
    const proposed = proposal[field];
    return proposed ? [{ target: `page.${field}`, value: proposed.value, reason: proposed.reason }] : [];
  });
}

/** What keeps the page's current setup from measuring how new customers find the site. */
export function findingsOf(page: Page, facts: SiteFacts): SetupFinding[] {
  return setupFindings({
    name: facts.name,
    locality: facts.locality,
    focusKeyword: facts.focusKeyword,
    keywords: facts.keywords,
    siteName: (page.seo_title ?? "").trim(),
    businessName: (page.business_name ?? "").trim(),
  });
}
