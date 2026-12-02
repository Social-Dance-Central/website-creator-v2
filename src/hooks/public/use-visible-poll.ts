/**
 * @file use-visible-poll.ts
 * @description Keep a value fresh from the backend while the page is looked at: read it on
 * mount, every `intervalMs` while the tab is visible, and at once when the tab becomes visible
 * again. A hidden tab (phone locked, another tab in front) skips the timer's reads, so a
 * forgotten /manage tab does not keep downloading. A failed read keeps the last value. `read`
 * null = nothing to poll (no backend, or a project without the function). Pass a stable `read`
 * (useMemo/useCallback): a new function restarts the polling. Export-safe (src/hooks/public).
 */
import { useEffect, useState } from "react";

export function useVisiblePoll<T>(read: (() => Promise<T>) | null, intervalMs: number, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    if (!read) return;
    let live = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      read().then((next) => { if (live) setValue(next); }, () => { /* keep the last value; the next tick retries */ });
    };
    load();
    const timer = setInterval(load, intervalMs);
    const onVisibility = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [read, intervalMs]);
  return value;
}
