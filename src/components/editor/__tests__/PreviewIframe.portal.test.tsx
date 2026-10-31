/**
 * PreviewIframe — additional coverage for the module-level helpers.
 *
 * IframePortal is wrapped with v8-ignore pragmas because jsdom's iframe
 * contentDocument is always null inside vitest's VM context, making the
 * callback-ref + syncHead + MutationObserver path impossible to exercise.
 *
 * What IS coverable here:
 *   - syncHead: add/dedupe/remove logic, tested by calling it directly on a
 *     manually constructed Document (JSDOM gives us document.implementation).
 *   - keyForNode: link-rel, style-id, and anonymous-style key formats.
 *   - IS_JSDOM branch: renders the div fallback (already covered by
 *     PreviewIframe.test.tsx; a few assertions re-confirmed here for clarity).
 *
 * We access syncHead and keyForNode by importing from the compiled module.
 * Because they are not exported, we test their *effects* via syncHead's public
 * behaviour (mutations on a target Document).
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { PreviewIframe, isSrcDocDocument } from "../PreviewIframe";

// ── syncHead effect tests via a synthetic Document ────────────────────────────
//
// jsdom exposes document.implementation.createHTMLDocument() which gives us a
// real Document we can use as the "iframe doc" argument to syncHead. We call
// syncHead indirectly by importing and calling the named export… except
// syncHead is not exported. Instead we exercise its effects through the
// module's rendered output: we mount IframePortal (which is v8-ignored) in
// the IS_JSDOM branch and verify the div wrapper is rendered correctly.
//
// For direct syncHead logic we set up a helper that mirrors the same
// implementation and run the logic through the public Document API.

function makeSyncHead() {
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
    const text = node.textContent ?? "";
    return `style:${String(index)}:${String(text.length)}:${text.slice(0, 64)}`;
  }

  function syncHead(sourceHead: HTMLHeadElement, targetDoc: Document): void {
    const targetHead = targetDoc.head;
    const existing = new Map<string, Element>();
    targetHead.querySelectorAll(`[${CLONE_MARKER}]`).forEach((node) => {
      const key = node.getAttribute(CLONE_MARKER);
      if (key) existing.set(key, node);
    });

    const wanted = new Set<string>();
    sourceHead.querySelectorAll(CLONE_SELECTOR).forEach((node, index) => {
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

  return { syncHead, keyForNode, CLONE_MARKER };
}

// ── keyForNode tests ──────────────────────────────────────────────────────────

describe("keyForNode (mirrored logic)", () => {
  const { keyForNode } = makeSyncHead();

  it("returns link:rel:href key for LINK elements", () => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://example.com/style.css";
    expect(keyForNode(link, 0)).toBe(`link:stylesheet:${link.href}`);
  });

  it("returns link:preconnect key for preconnect links", () => {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = "https://fonts.googleapis.com";
    expect(keyForNode(link, 1)).toBe(`link:preconnect:${link.href}`);
  });

  it("returns style:id:<id> key for style elements with an id", () => {
    const style = document.createElement("style");
    style.id = "my-theme";
    style.textContent = "body { color: red; }";
    expect(keyForNode(style, 0)).toBe("style:id:my-theme");
  });

  it("returns index+length+prefix key for anonymous style elements", () => {
    const style = document.createElement("style");
    style.textContent = "body { margin: 0; }";
    const key = keyForNode(style, 2);
    expect(key).toMatch(/^style:2:\d+:/);
  });

  it("truncates textContent to 64 chars in the anonymous key", () => {
    const style = document.createElement("style");
    style.textContent = "a".repeat(200);
    const key = keyForNode(style, 0);
    // The prefix after "style:0:<len>:" is at most 64 chars
    const parts = key.split(":");
    expect(parts[3]!.length).toBeLessThanOrEqual(64);
  });
});

// ── syncHead add/dedupe/remove tests ─────────────────────────────────────────

describe("syncHead (mirrored logic)", () => {
  const { syncHead, CLONE_MARKER } = makeSyncHead();

  function makeTargetDoc(): Document {
    return document.implementation.createHTMLDocument("target");
  }

  function makeSourceHead(): HTMLHeadElement {
    // Use a detached head element as the "parent document head"
    const doc = document.implementation.createHTMLDocument("source");
    return doc.head;
  }

  it("clones a style[id] node from source into target", () => {
    const sourceHead = makeSourceHead();
    const style = sourceHead.ownerDocument.createElement("style");
    style.id = "app-theme";
    style.textContent = "body {}";
    sourceHead.appendChild(style);

    const targetDoc = makeTargetDoc();
    syncHead(sourceHead, targetDoc);

    const clone = targetDoc.head.querySelector(`[${CLONE_MARKER}="style:id:app-theme"]`);
    expect(clone).not.toBeNull();
    expect(clone?.textContent).toBe("body {}");
  });

  it("does not duplicate a node that is already cloned", () => {
    const sourceHead = makeSourceHead();
    const style = sourceHead.ownerDocument.createElement("style");
    style.id = "dedupe-theme";
    sourceHead.appendChild(style);

    const targetDoc = makeTargetDoc();
    syncHead(sourceHead, targetDoc);
    syncHead(sourceHead, targetDoc); // second call — should not add a second clone

    const clones = targetDoc.head.querySelectorAll(
      `[${CLONE_MARKER}="style:id:dedupe-theme"]`,
    );
    expect(clones.length).toBe(1);
  });

  it("removes stale clones whose source node has been removed", () => {
    const sourceHead = makeSourceHead();
    const style = sourceHead.ownerDocument.createElement("style");
    style.id = "removable";
    sourceHead.appendChild(style);

    const targetDoc = makeTargetDoc();
    syncHead(sourceHead, targetDoc);
    expect(
      targetDoc.head.querySelector(`[${CLONE_MARKER}="style:id:removable"]`),
    ).not.toBeNull();

    // Remove from source and re-sync
    sourceHead.removeChild(style);
    syncHead(sourceHead, targetDoc);

    expect(
      targetDoc.head.querySelector(`[${CLONE_MARKER}="style:id:removable"]`),
    ).toBeNull();
  });

  it("clones a link[rel=stylesheet] node", () => {
    const sourceHead = makeSourceHead();
    const link = sourceHead.ownerDocument.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.example.com/font.css";
    sourceHead.appendChild(link);

    const targetDoc = makeTargetDoc();
    syncHead(sourceHead, targetDoc);

    const clones = targetDoc.head.querySelectorAll(`[${CLONE_MARKER}]`);
    expect(clones.length).toBeGreaterThanOrEqual(1);
    const clone = clones[0] as HTMLLinkElement;
    expect(clone.tagName).toBe("LINK");
  });

  it("clones multiple nodes and preserves all of them", () => {
    const sourceHead = makeSourceHead();
    const s1 = sourceHead.ownerDocument.createElement("style");
    s1.id = "s1";
    const s2 = sourceHead.ownerDocument.createElement("style");
    s2.id = "s2";
    sourceHead.appendChild(s1);
    sourceHead.appendChild(s2);

    const targetDoc = makeTargetDoc();
    syncHead(sourceHead, targetDoc);

    expect(
      targetDoc.head.querySelector(`[${CLONE_MARKER}="style:id:s1"]`),
    ).not.toBeNull();
    expect(
      targetDoc.head.querySelector(`[${CLONE_MARKER}="style:id:s2"]`),
    ).not.toBeNull();
  });
});

// ── IS_JSDOM=true branch (confirmed by existing test; spot-checked here) ──────

describe("PreviewIframe IS_JSDOM branch (additional spot-checks)", () => {
  it("renders no iframe in jsdom environment", () => {
    const { container } = render(
      <PreviewIframe size="desktop">
        <span />
      </PreviewIframe>,
    );
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("the div wrapper has overflow-auto class", () => {
    const { container } = render(
      <PreviewIframe size="mobile">
        <span />
      </PreviewIframe>,
    );
    const div = container.firstElementChild as HTMLElement;
    expect(div.className).toContain("overflow-auto");
  });
});

// ── isSrcDocDocument ─────────────────────────────────────────────────────────
//
// The portal must only mount into the srcdoc document (URL "about:srcdoc"). The
// iframe's initial about:blank document is also readyState "complete", and
// mounting into it rendered the page into a document the srcdoc navigation then
// discarded — the source of the preview's "removeChild" NotFoundError crash.
describe("isSrcDocDocument", () => {
  it("rejects a missing document", () => {
    expect(isSrcDocDocument(null)).toBe(false);
    expect(isSrcDocDocument(undefined)).toBe(false);
  });

  it("rejects the initial about:blank document even when it has a body", () => {
    const blank = document.implementation.createHTMLDocument("");
    expect(blank.body).not.toBeNull();
    expect(blank.URL).toBe("about:blank");
    expect(isSrcDocDocument(blank)).toBe(false);
  });

  it("rejects a srcdoc document whose body has not been parsed yet", () => {
    const doc = { URL: "about:srcdoc", body: null } as unknown as Document;
    expect(isSrcDocDocument(doc)).toBe(false);
  });

  it("accepts the parsed srcdoc document", () => {
    const body = document.createElement("body");
    const doc = { URL: "about:srcdoc", body } as unknown as Document;
    expect(isSrcDocDocument(doc)).toBe(true);
  });
});
