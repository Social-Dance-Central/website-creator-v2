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
  revertPageGithubRepository,
  stagePageGithubRepository,
} from "@/lib/supabase/queries";
import { toast } from "sonner";
import { isCollabEditor } from "@/store/editor-store.shared";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  storeApi: EditorStoreApi;
}

export function AdvancedPanel({ page, updatePage, storeApi }: AdvancedPanelProps) {
  const collabMode = isCollabEditor(storeApi);
  const userId = useAuthStore((state) => state.user?.id ?? "");
  const [protectedRepository, setProtectedRepository] = useState("");
  const [repositoryError, setRepositoryError] = useState<string | null>(null);
  useEffect(() => {
    if (!collabMode || !userId) return;
    let active = true;
    setProtectedRepository("");
    setRepositoryError(null);
    void getPageGithubRepository(userId, page.id)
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
  }, [collabMode, page.id, userId]);
  const githubPage = collabMode
    ? { ...page, github_repo_name: protectedRepository }
    : page;
  const fullPageTransfer = useFullPageTransfer(page, updatePage, storeApi);
  const repoStatus = useGithubRepoStatus(githubPage.github_repo_name ?? "", page.id);
  const ownershipTransfer = useOwnershipTransfer(page.id, updatePage);
  const collaborators = useCollaborators(page.id);
  const colorMaintenance = useThemeColorMaintenance(page, storeApi);
  const persistProtectedRepository = (name: string): void => {
    const save = userId
      ? flushPageGithubRepository(userId, page.id)
      : Promise.reject(new Error("Not authenticated"));
    void save.then(() => {
      setRepositoryError(null);
    }).catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : "Please try again.";
      setRepositoryError(message);
      toast.error("Couldn't save the repository setting", { description: message });
      try {
        if (!userId) return;
        const current = await reloadPageGithubRepository(userId, page.id, name);
        setProtectedRepository(current);
      } catch {
        // Keep the durable draft visible when the baseline refresh also fails.
      }
    });
  };
  const revertProtectedRepository = (): void => {
    if (!userId) return;
    void revertPageGithubRepository(userId, page.id).then((persisted) => {
      setProtectedRepository(persisted);
      setRepositoryError(null);
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Please try again.";
      setRepositoryError(message);
      toast.error("Couldn't reload the repository setting", { description: message });
    });
  };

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
              setRepositoryError(null);
              if (userId && !stagePageGithubRepository(userId, page.id, name)) {
                setRepositoryError("This draft could not be stored in the browser. Saving it now…");
                persistProtectedRepository(name);
              }
            }
            : updatePage,
          repoStatus,
          collabMode ? persistProtectedRepository : undefined,
          collabMode ? repositoryError : null,
          collabMode ? () => { persistProtectedRepository(protectedRepository); } : undefined,
          collabMode ? revertProtectedRepository : undefined,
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
