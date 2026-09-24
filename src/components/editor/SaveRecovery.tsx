import { useContext, useEffect, useState } from "react";
import { useStore } from "zustand";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { EditorStoreApi } from "@/store/editor-store";
import { getCollabStore, isCollabEditor, type CollabState } from "@/store/editor-store.shared";

function downloadDraft(store: EditorStoreApi): void {
  const { page, blogPosts } = store.getState();
  const url = URL.createObjectURL(new Blob([JSON.stringify({ page, blogPosts }, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url; link.download = `draft-${page?.id ?? "recovery"}.json`; link.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
}

/** Precise collab "unsaved" signal — mirrors `isCollabPublishReady`'s gating
 *  fields in `use-editor-publish.ts`. The coarse `saveStatus` sits at "dirty"
 *  throughout active collab editing (only clears on the sync-health
 *  broadcast), so it would fire this warning continuously in collab mode. */
function hasUnsyncedCollabChanges(state: CollabState): boolean {
  return state.pendingChanges > 0 || state.saveHealth === "error";
}

function NavigationGuard({ store }: { store: EditorStoreApi }) {
  const { t } = useTranslation("editor");
  const inCollab = isCollabEditor(store);
  const collabStore = getCollabStore(store);
  const saveStatusDirty = useStore(store, state => state.saveStatus !== "clean");
  const [collabDirty, setCollabDirty] = useState(() =>
    collabStore ? hasUnsyncedCollabChanges(collabStore.getState()) : false);
  useEffect(() => {
    if (!collabStore) return;
    setCollabDirty(hasUnsyncedCollabChanges(collabStore.getState()));
    return collabStore.subscribe((state) => { setCollabDirty(hasUnsyncedCollabChanges(state)); });
  }, [collabStore]);
  const dirty = inCollab ? collabDirty : saveStatusDirty;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty &&
    currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(t("This page has unsaved changes. Leave and discard them?"))) blocker.proceed();
    else blocker.reset();
  }, [blocker, t]);
  return null;
}

/**
 * Keep save/load failures visible and make the untouched draft downloadable.
 * A save error is a hard failure; a degraded load surfaces a PASSIVE, non-blocking
 * advisory (D4) — the quarantined sections stay editable/saveable, they're just
 * shown read-only and preserved as-is on save.
 */
export function SaveRecovery({ store }: { store: EditorStoreApi }) {
  const { t } = useTranslation("editor");
  const router = useContext(UNSAFE_DataRouterContext);
  const saveError = useStore(store, state => state.saveError);
  const quarantinedCount = useStore(store, state => state.loadDiagnostics?.quarantinedSectionIds.length ?? 0);
  // TODO(i18n): plural — "section"/"sections" word choice isn't localized
  const message = saveError ?? (quarantinedCount > 0
    ? t("{{count}} {{noun}} couldn't be fully loaded; shown read-only and preserved as-is when you save.", {
        count: quarantinedCount,
        noun: quarantinedCount === 1 ? t("section") : t("sections"),
      })
    : null);
  return <>
    {router && <NavigationGuard store={store} />}
    {message && <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-line bg-chrome-surface px-4 py-2 text-sm text-chrome-ink">
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={() => { downloadDraft(store); }}>{t("Download draft")}</Button>
      <Button variant="outline" size="sm" onClick={() => { window.location.reload(); }}>{t("Reload saved page")}</Button>
    </div>}
  </>;
}
