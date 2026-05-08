import React, {
  ReactNode,
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  PreviewSize,
  PreviewViewportProvider,
} from "@/contexts/PreviewViewportContext";

type Props = {
  size: PreviewSize;
  children: ReactNode;
  iframeRef?: Ref<HTMLIFrameElement>;
};

const CLONE_SELECTOR =
  'style, link[rel="stylesheet"], link[rel="preconnect"], link[rel="preload"]';
const CLONE_MARKER = "data-preview-iframe-clone";

function syncHead(targetDoc: Document) {
  const targetHead = targetDoc.head;
  const existing = new Map<string, Element>();
  targetHead.querySelectorAll(`[${CLONE_MARKER}]`).forEach((node) => {
    existing.set(node.getAttribute(CLONE_MARKER)!, node);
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

function keyForNode(node: Element, index: number) {
  if (node.tagName === "LINK") {
    const href = (node as HTMLLinkElement).href;
    const rel = (node as HTMLLinkElement).rel;
    return `link:${rel}:${href}`;
  }
  const id = node.id;
  if (id) return `style:id:${id}`;
  return `style:${index}:${(node.textContent || "").length}:${(node.textContent || "").slice(0, 64)}`;
}

const IS_JSDOM =
  typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);

export function PreviewIframe({ size, children, iframeRef }: Props) {
  const innerRef = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(iframeRef, () => innerRef.current as HTMLIFrameElement);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  const widthClass =
    size === "mobile" ? "w-[390px]" : size === "tablet" ? "w-[820px]" : "w-full";

  if (IS_JSDOM) {
    return (
      <div className={`${widthClass} max-w-full h-full mx-auto block overflow-auto`}>
        <PreviewViewportProvider size={size}>{children}</PreviewViewportProvider>
      </div>
    );
  }

  // Use callback ref to initialize the iframe document as soon as the
  // element is in the DOM.  `onLoad` for `src="about:blank"` can fire
  // synchronously in some browsers before React sets a useRef, so a
  // callback ref is more reliable.
  const setIframeRef = useCallback(
    (iframe: HTMLIFrameElement | null) => {
      (innerRef as React.MutableRefObject<HTMLIFrameElement | null>).current =
        iframe;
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
      // about:blank may already be loaded
      if (iframe.contentDocument?.body) {
        initDoc();
      } else {
        iframe.addEventListener("load", initDoc, { once: true });
      }
    },
    [],
  );

  useEffect(() => {
    if (!mountNode) return;
    const doc = innerRef.current?.contentDocument;
    if (!doc) return;
    const observer = new MutationObserver(() => syncHead(doc));
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [mountNode]);

  return (
    <>
      <iframe
        ref={setIframeRef}
        title="Page preview"
        src="about:blank"
        className={`${widthClass} max-w-full h-full border-0 bg-background mx-auto block`}
      />
      {mountNode &&
        createPortal(
          <PreviewViewportProvider size={size}>{children}</PreviewViewportProvider>,
          mountNode,
        )}
    </>
  );
}
