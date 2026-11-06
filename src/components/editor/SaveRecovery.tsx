import { useContext, useEffect, useState } from "react";
import { useStore } from "zustand";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { EditorStoreApi } from "@/store/editor-store";
import { hasUnsyncedCollabChanges } from "@/store/editor-store.shared";

function downloadDraft(store: EditorStoreApi): void {
  const { page, blogPosts } = store.getState();
  const url = URL.createObjectURL(new Blob([JSON.stringify({ page, blogPosts }, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url; link.download = `draft-${page?.id ?? "recovery"}.json`; link.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
}

function NavigationGuard({ store }: { store: EditorStoreApi }) {
  const { t } = useTranslation("editor");
  const collabStore = store.collab;
  const [dirty, setDirty] = useState(() => hasUnsyncedCollabChanges(collabStore.getState()));
  useEffect(() => {
    setDirty(hasUnsyncedCollabChanges(collabStore.getState()));
    return collabStore.subscribe((state) => { setDirty(hasUnsyncedCollabChanges(state)); });
  }, [collabStore]);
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
 * Guard navigation away from unsynced collab edits, and keep a degraded load visible
 * with the untouched draft downloadable. A degraded load surfaces a PASSIVE,
 * non-blocking advisory (D4) — the rest of the page stays editable; quarantined
 * sections are shown read-only and the collab projection never rewrites or deletes
 * their stored rows.
 */
export function SaveRecovery({ store }: { store: EditorStoreApi }) {
  const { t } = useTranslation("editor");
  const router = useContext(UNSAFE_DataRouterContext);
  const quarantinedCount = useStore(store, state => state.loadDiagnostics?.quarantinedSectionIds.length ?? 0);
  // TODO(i18n): plural — "section"/"sections" word choice isn't localized
  const message = quarantinedCount > 0
    ? t("{{count}} {{noun}} couldn't be fully loaded; shown read-only and kept unchanged.", {
        count: quarantinedCount,
        noun: quarantinedCount === 1 ? t("section") : t("sections"),
      })
    : null;
  return <>
    {router && <NavigationGuard store={store} />}
    {message && <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-line bg-chrome-surface px-4 py-2 text-sm text-chrome-ink">
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={() => { downloadDraft(store); }}>{t("Download draft")}</Button>
      <Button variant="outline" size="sm" onClick={() => { window.location.reload(); }}>{t("Reload saved page")}</Button>
    </div>}
  </>;
}
