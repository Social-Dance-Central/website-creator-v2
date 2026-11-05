/**
 * @file AdvancedPanel.tsx
 * @description Advanced tab panel (admin-only): App mode (+ Plugins and App backend
 * while it is on), full-page import,
 * GitHub, Cookie consent, Media, Export placeholder.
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

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { MediaMigrationSection } from "./MediaMigrationSection";
import { buildTrackingSettingsGroups } from "./advanced/tracking-settings-groups";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { useGithubRepoStatus } from "./advanced/use-github-repo-status";
import { useOwnershipTransfer } from "./advanced/use-ownership-transfer";
import { useClonePage } from "./advanced/use-clone-page";
import { useCollaborators } from "./advanced/use-collaborators";
import { useFullPageTransfer } from "./advanced/use-full-page-transfer";
import { useThemeColorMaintenance } from "./advanced/color-maintenance";
import { buildImportGroup } from "./advanced/import-group";
import { buildAppModeGroup } from "./advanced/app-mode-group";
import { buildPluginsGroup } from "./advanced/plugins-group";
import { buildAppBackendGroup } from "./advanced/app-backend-group";
import { ImportConfirmDialog } from "./advanced/ImportConfirmDialog";
import { buildOwnershipGroup } from "./advanced/ownership-group";
import { buildClonePageGroup } from "./advanced/clone-page-group";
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
  const { t } = useTranslation("editor");
  const collabMode = isCollabEditor(storeApi);
  const userId = useAuthStore((state) => state.user?.id ?? "");
  const [protectedRepository, setProtectedRepository] = useState("");
  const [repositoryError, setRepositoryError] = useState<string | null>(null);
  const repositoryScope = `${userId}:${page.id}`;
  const repositoryScopeRef = useRef(repositoryScope);
  const repositoryRequestRef = useRef(0);
  // Update during render so an old page's promise cannot win in the gap before
  // the new page's effect cleanup runs.
  repositoryScopeRef.current = repositoryScope;
  const beginRepositoryRequest = useCallback((): { scope: string; request: number } => ({
    scope: repositoryScope,
    request: ++repositoryRequestRef.current,
  }), [repositoryScope]);
  const isCurrentRepositoryRequest = useCallback((operation: { scope: string; request: number }): boolean => (
    repositoryScopeRef.current === operation.scope
    && repositoryRequestRef.current === operation.request
  ), []);
  useEffect(() => {
    // `page.id` is transiently undefined while a collab page-switch rebuilds the
    // Y.Doc (the empty doc materializes to a page with no id until the room
    // hydrates). Skipping the load then avoids a doomed `id=eq.undefined` query
    // that Postgres rejects as `invalid input syntax for type uuid: "undefined"`.
    if (!collabMode || !userId || !page.id) return;
    let active = true;
    const operation = beginRepositoryRequest();
    setProtectedRepository("");
    setRepositoryError(null);
    void getPageGithubRepository(userId, page.id)
      .then((name) => {
        if (!active || !isCurrentRepositoryRequest(operation)) return;
        setProtectedRepository(name);
      })
      .catch((error: unknown) => {
        if (!active || !isCurrentRepositoryRequest(operation)) return;
        toast.error(t("Couldn't load the repository setting"), {
          description: error instanceof Error ? error.message : t("Please try again."),
        });
      });
    return () => { active = false; };
  }, [beginRepositoryRequest, collabMode, isCurrentRepositoryRequest, page.id, userId, t]);
  const githubPage = collabMode
    ? { ...page, github_repo_name: protectedRepository }
    : page;
  const fullPageTransfer = useFullPageTransfer(page, updatePage, storeApi);
  const repoStatus = useGithubRepoStatus(githubPage.github_repo_name ?? "", page.id);
  const ownershipTransfer = useOwnershipTransfer(page.id, updatePage);
  const clonePage = useClonePage(page.id);
  const collaborators = useCollaborators(page.id);
  const colorMaintenance = useThemeColorMaintenance(page, storeApi);
  const persistProtectedRepository = (name: string): void => {
    const operation = beginRepositoryRequest();
    const operationUserId = userId;
    const operationPageId = page.id;
    const save = userId
      ? flushPageGithubRepository(operationUserId, operationPageId)
      : Promise.reject(new Error(t("Not authenticated")));
    void save.then(() => {
      if (!isCurrentRepositoryRequest(operation)) return;
      setRepositoryError(null);
    }).catch(async (error: unknown) => {
      if (!isCurrentRepositoryRequest(operation)) return;
      const message = error instanceof Error ? error.message : t("Please try again.");
      setRepositoryError(message);
      toast.error(t("Couldn't save the repository setting"), { description: message });
      try {
        if (!operationUserId) return;
        const current = await reloadPageGithubRepository(operationUserId, operationPageId, name);
        if (!isCurrentRepositoryRequest(operation)) return;
        setProtectedRepository(current);
      } catch {
        // Keep the durable draft visible when the baseline refresh also fails.
      }
    });
  };
  const revertProtectedRepository = (): void => {
    if (!userId) return;
    const operation = beginRepositoryRequest();
    const operationUserId = userId;
    const operationPageId = page.id;
    void revertPageGithubRepository(operationUserId, operationPageId).then((persisted) => {
      if (!isCurrentRepositoryRequest(operation)) return;
      setProtectedRepository(persisted);
      setRepositoryError(null);
    }).catch((error: unknown) => {
      if (!isCurrentRepositoryRequest(operation)) return;
      const message = error instanceof Error ? error.message : t("Please try again.");
      setRepositoryError(message);
      toast.error(t("Couldn't reload the repository setting"), { description: message });
    });
  };

  return (
    <>
      <PanelList scope="advanced" toolbar>

        {buildAppModeGroup(page, updatePage)}

        {page.app_mode === true && buildPluginsGroup(page, updatePage)}

        {page.app_mode === true && buildAppBackendGroup(page, updatePage)}

        {buildImportGroup(fullPageTransfer)}

        {buildOwnershipGroup(ownershipTransfer)}

        {buildClonePageGroup(clonePage)}

        {buildCollaboratorsGroup(collaborators)}

        {buildGithubGroup(
          githubPage,
          collabMode
            ? (updates) => {
              const name = updates.github_repo_name ?? "";
              repositoryRequestRef.current += 1;
              setProtectedRepository(name);
              setRepositoryError(null);
              if (userId && !stagePageGithubRepository(userId, page.id, name)) {
                setRepositoryError(t("This draft could not be stored in the browser. Saving it now…"));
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
        <PanelGroup id="media" title={t("Media")} summary={t("Migrate external images")} icon={ImageIcon}>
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
