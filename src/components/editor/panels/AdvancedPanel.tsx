/**
 * @file AdvancedPanel.tsx
 * @description Advanced tab panel (admin-only): full-page v1 import, GitHub,
 * Cookie consent, Media, Export placeholder.
 *
 * Responsibility split: this file only wires hooks (state + handlers) from
 * `./advanced/*` to their matching PanelGroup factories. See:
 * - `./advanced/color-maintenance.ts` — theme-color recolor helpers + hook
 * - `./advanced/use-github-repo-status.ts` — debounced repo-existence check
 * - `./advanced/use-ownership-transfer.ts` — owner lookup + transfer flow
 * - `./advanced/use-full-page-transfer.ts` — full-page JSON export/import
 * - `./advanced/{import,ownership,github,color-maintenance}-group.tsx` — the
 *   PanelGroup factories (kept as plain functions returning `<PanelGroup>`
 *   directly, not wrapper components — see their header comments for why).
 * - `./advanced/ImportConfirmDialog.tsx` — the destructive-import confirmation,
 *   rendered as a PanelList sibling exactly as before.
 */

import { ImageIcon } from "lucide-react";
import { MediaMigrationSection } from "./MediaMigrationSection";
import { buildTrackingSettingsGroups } from "./advanced/tracking-settings-groups";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { useGithubRepoStatus } from "./advanced/use-github-repo-status";
import { useOwnershipTransfer } from "./advanced/use-ownership-transfer";
import { useCollaborators } from "./advanced/use-collaborators";
import { useFullPageTransfer } from "./advanced/use-full-page-transfer";
import { useThemeColorMaintenance } from "./advanced/color-maintenance";
import { buildImportGroup } from "./advanced/import-group";
import { ImportConfirmDialog } from "./advanced/ImportConfirmDialog";
import { buildOwnershipGroup } from "./advanced/ownership-group";
import { buildCollaboratorsGroup } from "./advanced/collaborators-group";
import { buildGithubGroup } from "./advanced/github-group";
import { buildColorMaintenanceGroup } from "./advanced/color-maintenance-group";
import { setPageGithubRepository } from "@/lib/supabase/queries";
import { toast } from "sonner";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  storeApi: EditorStoreApi;
}

export function AdvancedPanel({ page, updatePage, storeApi }: AdvancedPanelProps) {
  const fullPageTransfer = useFullPageTransfer(page, updatePage, storeApi);
  const repoStatus = useGithubRepoStatus(page.github_repo_name ?? "");
  const ownershipTransfer = useOwnershipTransfer(page.id, updatePage);
  const collaborators = useCollaborators(page.id);
  const colorMaintenance = useThemeColorMaintenance(page, storeApi);

  return (
    <>
      <PanelList scope="advanced" toolbar>

        {buildImportGroup(fullPageTransfer)}

        {buildOwnershipGroup(ownershipTransfer)}

        {buildCollaboratorsGroup(collaborators)}

        {buildGithubGroup(page, updatePage, repoStatus, (name) => {
          void setPageGithubRepository(page.id, name).catch((error: unknown) => {
            toast.error("Couldn't save the repository setting", {
              description: error instanceof Error ? error.message : "Please try again.",
            });
          });
        })}

        {buildTrackingSettingsGroups(page, updatePage)}

        {/* Media */}
        <PanelGroup title="Media" summary="Migrate external images" icon={ImageIcon}>
          <MediaMigrationSection page={page} storeApi={storeApi} />
        </PanelGroup>

        {buildColorMaintenanceGroup(colorMaintenance)}

      </PanelList>

      <ImportConfirmDialog
        pending={fullPageTransfer.pending}
        setPending={fullPageTransfer.setPending}
        applyImport={fullPageTransfer.applyImport}
      />
    </>
  );
}
