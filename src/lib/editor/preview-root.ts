/**
 * @file preview-root.ts
 * @description Finds the page's themed root (`[data-theme-root]`) in the editor's
 * live preview. The preview is portalled into an <iframe>, so the theme CSS
 * variables and the page's web fonts live in THAT document — never in the editor
 * window. Anything that draws the page's look onto a canvas (the schedule's
 * Instagram export) reads the theme from, and draws in, this root's document.
 * Returns null when no preview is mounted. In test environments the preview
 * renders without an iframe, so the main document is searched too.
 */
export function findPreviewThemeRoot(): HTMLElement | null {
  for (const frame of document.querySelectorAll("iframe")) {
    try {
      const root = frame.contentDocument?.querySelector<HTMLElement>("[data-theme-root]");
      if (root) return root;
    } catch {
      // A cross-origin frame (a third-party embed): not the preview.
    }
  }
  return document.querySelector<HTMLElement>("[data-theme-root]");
}
