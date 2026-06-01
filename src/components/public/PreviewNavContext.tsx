/**
 * @file PreviewNavContext.tsx
 * @description Lets in-content links/buttons switch the editor preview pane to
 * an internal sub-page. Provided only inside the editor LivePreview (via
 * PublicLanding / SectionPagePreview); `null` in the exported site, where links
 * fall back to normal navigation. Works across the preview <iframe> because
 * PreviewIframe renders via createPortal (same React tree → context flows in).
 */

import { createContext, useContext } from "react";

/**
 * Switches the preview to an internal sub-page. `slug` is the page slug without
 * a leading slash; `null` returns to the main page.
 */
export type PreviewNavigate = (slug: string | null) => void;

const PreviewNavContext = createContext<PreviewNavigate | null>(null);

export const PreviewNavProvider = PreviewNavContext.Provider;

/** Returns the preview-navigation fn inside the editor preview, else `null`. */
export function usePreviewNav(): PreviewNavigate | null {
  return useContext(PreviewNavContext);
}
