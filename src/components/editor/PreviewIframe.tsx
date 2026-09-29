/**
 * @file PreviewIframe.tsx
 * @description Renders children inside an isolated <iframe> that mirrors
 * parent stylesheets. Uses createPortal into the iframe body and a
 * MutationObserver to keep stylesheets in sync.
 */

import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { PreviewDocumentProvider } from "@/components/public/PreviewDocumentContext";

export type PreviewSize = "desktop" | "tablet" | "mobile";

type PreviewIframeProps = {
  size: PreviewSize;
  children: ReactNode;
  iframeRef?: Ref<HTMLIFrameElement>;
};

const CLONE_SELECTOR =
  'style, link[rel="stylesheet"], link[rel="preconnect"], link[rel="preload"]';
const CLONE_MARKER = "data-preview-iframe-clone";

function keyForNode(node: Element, index: number): string {
  if (node.tagName === "LINK") {
    const href = (node as HTMLLinkElement).href;
    const rel = (node as HTMLLinkElement).rel;
    return `link:${rel}:${href}`;
  }
  const id = node.id;
  if (id) return `style:id:${id}`;
  const text = node.textContent || "";
  return `style:${String(index)}:${String(text.length)}:${text.slice(0, 64)}`;
}

function syncHead(targetDoc: Document): void {
  const targetHead = targetDoc.head;
  const existing = new Map<string, Element>();
  targetHead.querySelectorAll(`[${CLONE_MARKER}]`).forEach((node) => {
    const key = node.getAttribute(CLONE_MARKER);
    if (key) existing.set(key, node);
  });

  const wanted = new Set<string>();
  document.head.querySelectorAll(CLONE_SELECTOR).forEach((node, index) => {
    const key = keyForNode(node, index);
    wanted.add(key);
    if (existing.has(key)) return;
    const clone = node.cloneNode(true) as Element;
    clone.setAttribute(CLONE_MARKER, key);
    targetHead.appendChild(clone);
  });

  existing.forEach((node, key) => {
    if (!wanted.has(key)) node.remove();
  });
}

const IS_JSDOM =
  typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);

/* v8 ignore start */
// IframePortal requires a real browser context (callback-ref iframe init,
// syncHead stylesheet cloning, MutationObserver head-sync). jsdom's iframe
// contentDocument is always null in the vitest VM context even though jsdom
// supports it in isolation — the IframePortal branch never executes in tests.
// syncHead and keyForNode are tested directly in PreviewIframe.portal.test.tsx.
// Inner component that owns the iframe — only rendered in non-JSDOM environments
function IframePortal({
  size,
  children,
  iframeRef,
}: PreviewIframeProps) {
  const { t } = useTranslation("editor");
  const innerRef = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(iframeRef, () => innerRef.current as HTMLIFrameElement);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  const widthClass =
    size === "mobile"
      ? "w-[390px]"
      : size === "tablet"
        ? "w-[820px]"
        : "w-full";

  // Callback ref — more reliable than onLoad for programmatically-mounted iframes.
  // We cast innerRef to allow writing since useImperativeHandle already
  // manages the external ref; the internal ref just needs to track the node.
  const setIframeRef = useCallback(
    (iframe: HTMLIFrameElement | null) => {
      (innerRef as { current: HTMLIFrameElement | null }).current = iframe;
      if (!iframe) {
        setMountNode(null);
        return;
      }
      const initDoc = () => {
        const doc = iframe.contentDocument;
        if (!doc?.body) return;
        syncHead(doc);
        doc.body.style.margin = "0";
        doc.body.style.minHeight = "100vh";
        setMountNode(doc.body);
      };
      // The srcDoc document is parsed via a navigation that throws away the
      // iframe's initial (pre-parse) document, so we must mount the portal into
      // the *final* body on load — not the transient initial body. The listener
      // is left attached (no { once }) so the srcDoc load always re-mounts even
      // if we also init eagerly below. load fires reliably for srcdoc docs.
      iframe.addEventListener("load", initDoc);
      // Cover the race where the srcDoc document is already fully parsed by the
      // time this ref callback runs (no further load event would arrive).
      if (
        iframe.contentDocument?.body &&
        iframe.contentDocument.readyState === "complete"
      ) {
        initDoc();
      }
    },
    [],
  );

  useEffect(() => {
    if (!mountNode) return;
    const doc = innerRef.current?.contentDocument;
    if (!doc) return;
    const observer = new MutationObserver(() => { syncHead(doc); });
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => { observer.disconnect(); };
  }, [mountNode]);

  return (
    <>
      <iframe
        ref={setIframeRef}
        title={t("Page preview")}
        // Use srcDoc (a real same-origin document that inherits the editor's
        // URL) instead of about:blank. about:blank has no document URL, so
        // nested third-party iframes (e.g. the YouTube embed in VideoSection,
        // which uses referrerPolicy="strict-origin-when-cross-origin") can't
        // send a usable Referer and hit YouTube "Error 153". A srcDoc document
        // inherits the parent origin/URL as its referrer, so embeds render in
        // preview the same way they do on the exported site.
        srcDoc="<!doctype html><html><head></head><body></body></html>"
        className={`${widthClass} max-w-full h-full border-0 bg-background mx-auto block`}
      />
      {mountNode &&
        createPortal(
          <PreviewDocumentProvider value={mountNode.ownerDocument}>
            {children}
          </PreviewDocumentProvider>,
          mountNode,
        )}
    </>
  );
}
/* v8 ignore stop */

export function PreviewIframe({ size, children, iframeRef }: PreviewIframeProps) {
  const widthClass =
    size === "mobile"
      ? "w-[390px]"
      : size === "tablet"
        ? "w-[820px]"
        : "w-full";

  // In test environments, render directly without an iframe
  if (IS_JSDOM) {
    return (
      <div className={`${widthClass} max-w-full h-full mx-auto block overflow-auto`}>
        {children}
      </div>
    );
  }

  return <IframePortal size={size} iframeRef={iframeRef}>{children}</IframePortal>;
}
