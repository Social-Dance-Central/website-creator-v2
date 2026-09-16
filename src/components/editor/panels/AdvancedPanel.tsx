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

import { useEffect, useState } from "react";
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
import {
  flushPageGithubRepository,
  getPageGithubRepository,
  reloadPageGithubRepository,
  setPageGithubRepository,
  stagePageGithubRepository,
} from "@/lib/supabase/queries";
import { toast } from "sonner";
import { isCollabEditor } from "@/store/editor-store.shared";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  storeApi: EditorStoreApi;
}

export function AdvancedPanel({ page, updatePage, storeApi }: AdvancedPanelProps) {
  const collabMode = isCollabEditor(storeApi);
  const [protectedRepository, setProtectedRepository] = useState("");
  useEffect(() => {
    if (!collabMode) return;
    let active = true;
    setProtectedRepository("");
    void getPageGithubRepository(page.id)
      .then((name) => {
        if (!active) return;
        setProtectedRepository(name);
      })
      .catch((error: unknown) => {
        if (!active) return;
        toast.error("Couldn't load the repository setting", {
          description: error instanceof Error ? error.message : "Please try again.",
        });
      });
    return () => { active = false; };
  }, [collabMode, page.id]);
  const githubPage = collabMode
    ? { ...page, github_repo_name: protectedRepository }
    : page;
  const fullPageTransfer = useFullPageTransfer(page, updatePage, storeApi);
  const repoStatus = useGithubRepoStatus(githubPage.github_repo_name ?? "");
  const ownershipTransfer = useOwnershipTransfer(page.id, updatePage);
  const collaborators = useCollaborators(page.id);
  const colorMaintenance = useThemeColorMaintenance(page, storeApi);

  return (
    <>
      <PanelList scope="advanced" toolbar>

        {buildImportGroup(fullPageTransfer)}

        {buildOwnershipGroup(ownershipTransfer)}

        {buildCollaboratorsGroup(collaborators)}

        {buildGithubGroup(
          githubPage,
          collabMode
            ? (updates) => {
              const name = updates.github_repo_name ?? "";
              setProtectedRepository(name);
              stagePageGithubRepository(page.id, name);
            }
            : updatePage,
          repoStatus,
          (name) => {
            const save = collabMode
              ? flushPageGithubRepository(page.id)
              : setPageGithubRepository(page.id, name);
            void save.catch(async (error: unknown) => {
              toast.error("Couldn't save the repository setting", {
                description: error instanceof Error ? error.message : "Please try again.",
              });
              try {
                const current = await reloadPageGithubRepository(page.id, name);
                setProtectedRepository(current);
              } catch {
                // Keep the draft visible when even the authoritative reload fails.
              }
            });
          },
        )}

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
