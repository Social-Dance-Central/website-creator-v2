/**
 * @file reviews-group.tsx
 * @description Builds AdvancedPanel's "Google reviews" PanelGroup (admin-only): the per-
 * site Google Cloud API key the export worker uses to fetch that site's Google reviews at
 * publish. Admin-only on purpose — it is a billable third-party credential, so it is
 * decided/entered per client by SDC, not by the site owner, and is enforced admin-only by
 * the collab guard (ADMIN_ONLY_PAGE_FIELDS) + the page_settings trigger. The key is stored
 * privately (NON_PUBLIC_PAGE_FIELDS) and NEVER baked into the published site; only the
 * fetched review text/rating/count is. Each testimonials section's Place ID is entered in
 * that section's own editor. Returned as a plain `<PanelGroup>` element like the sibling
 * admin groups.
 */
import { Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { i18nextEditor } from "@/i18n/i18n";
import type { Page } from "@/types";

export function buildReviewsGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const key = page.google_places_api_key ?? "";
  return (
    <PanelGroup
      id="google-reviews"
      key="google-reviews"
      title={i18nextEditor.t("Google reviews")}
      summary={key ? i18nextEditor.t("Key set") : i18nextEditor.t("No key")}
      icon={Star}
    >
      <FieldRow
        label={i18nextEditor.t("Google Places API key")}
        help={i18nextEditor.t(
          "This site's own Google Cloud API key with the Places API enabled. Used only to fetch this site's reviews when you Publish; it is stored privately and is never added to the published site.",
        )}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          placeholder="AIza…"
          onChange={(e) => { updatePage({ google_places_api_key: e.target.value }); }}
        />
      </FieldRow>
      <PanelNote>
        {i18nextEditor.t(
          "Restrict the key in Google Cloud (Places API only, with a usage quota) as a safeguard, since it is billable. Enter each testimonials section's Place ID in that section. Google returns at most 5 reviews per place.",
        )}
      </PanelNote>
    </PanelGroup>
  );
}
