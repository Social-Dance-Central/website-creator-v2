/**
 * @file foreground-events.ts
 * @description The one place the festival app's hooks listen for "the app came back": the page
 * turning visible again (`visibilitychange`, how a phone app returns to the foreground) and,
 * optionally, the device coming back online. Five hooks (`use-announcement-inbox`,
 * `use-bookmark-sync`, `use-in-app-reminders`, `use-live-scores`, `use-push-notifications`) each
 * hand-rolled this add/remove pair inside their effects; the listener is a plain function (not a
 * hook) because each effect has its own dependencies and its own teardown. Export-safe.
 */

export interface ForegroundHandlers {
  /** The page became visible again. */
  onVisible: () => void;
  /** The page was hidden (the app went to the background). */
  onHidden?: () => void;
  /** The device came back online. */
  onOnline?: () => void;
}

/** Subscribe to the foreground events; returns the unsubscribe function for the effect's cleanup. */
export function listenForeground({ onVisible, onHidden, onOnline }: ForegroundHandlers): () => void {
  const onChange = () => {
    if (document.visibilityState === "visible") onVisible();
    else onHidden?.();
  };
  if (onOnline) window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    if (onOnline) window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onChange);
  };
}
