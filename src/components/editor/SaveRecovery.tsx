import { useContext, useEffect } from "react";
import { useStore } from "zustand";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";
import { Button } from "@/components/ui/button";
import type { EditorStoreApi } from "@/store/editor-store";

function downloadDraft(store: EditorStoreApi): void {
  const { page, blogPosts } = store.getState();
  const url = URL.createObjectURL(new Blob([JSON.stringify({ page, blogPosts }, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url; link.download = `draft-${page?.id ?? "recovery"}.json`; link.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
}

function NavigationGuard({ store }: { store: EditorStoreApi }) {
  const dirty = useStore(store, state => state.saveStatus !== "clean");
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty &&
    currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("This page has unsaved changes. Leave and discard them?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  return null;
}

/**
 * Keep save/load failures visible and make the untouched draft downloadable.
 * A save error is a hard failure; a degraded load surfaces a PASSIVE, non-blocking
 * advisory (D4) — the quarantined sections stay editable/saveable, they're just
 * shown read-only and preserved as-is on save.
 */
export function SaveRecovery({ store }: { store: EditorStoreApi }) {
  const router = useContext(UNSAFE_DataRouterContext);
  const saveError = useStore(store, state => state.saveError);
  const quarantinedCount = useStore(store, state => state.loadDiagnostics?.quarantinedSectionIds.length ?? 0);
  const message = saveError ?? (quarantinedCount > 0
    ? `${String(quarantinedCount)} ${quarantinedCount === 1 ? "section" : "sections"} couldn't be fully loaded; shown read-only and preserved as-is when you save.`
    : null);
  return <>
    {router && <NavigationGuard store={store} />}
    {message && <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-chrome-line bg-chrome-surface px-4 py-2 text-sm text-chrome-ink">
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={() => { downloadDraft(store); }}>Download draft</Button>
      <Button variant="outline" size="sm" onClick={() => { window.location.reload(); }}>Reload saved page</Button>
    </div>}
  </>;
}
