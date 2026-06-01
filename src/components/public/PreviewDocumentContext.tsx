/**
 * @file PreviewDocumentContext.tsx
 * @description Exposes the Document the page is actually rendered into.
 *
 * The editor preview renders the page via `createPortal` into an <iframe>
 * body (see PreviewIframe), so the page's section elements live in the iframe's
 * document — NOT the parent `document` the component JS runs against. Any
 * scroll-to-section handler that calls the global `document.getElementById`
 * therefore finds nothing in preview. Components must resolve their target in
 * the document returned by `usePreviewDocument()`.
 *
 * PreviewIframe provides the iframe document. With no provider (the exported
 * site, plain tests), `usePreviewDocument()` falls back to the global
 * `document`, so production behavior is unchanged.
 */

import { createContext, useContext } from "react";

const PreviewDocumentContext = createContext<Document | null>(null);

export const PreviewDocumentProvider = PreviewDocumentContext.Provider;

/** The document the page is rendered into (iframe doc in the editor preview,
 *  global `document` otherwise). Use this for getElementById / scroll lookups. */
export function usePreviewDocument(): Document {
  return useContext(PreviewDocumentContext) ?? document;
}
