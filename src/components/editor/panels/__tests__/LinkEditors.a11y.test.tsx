import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SocialLinksEditor } from "../SocialLinksEditor";
import { FooterLinksEditor } from "../FooterLinksEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

/**
 * Guards the accessibility fix for "No label associated with a form field"
 * in the Social Links and Footer Links editor panels.
 */

// Render-only stub: the editors call storeApi.getState().updatePage() solely
// inside event handlers, never during render.
const storeApi = {
  getState: () => ({ updatePage: () => undefined }),
} as unknown as EditorStoreApi;

function hasAccessibleName(el: Element, doc: Document): boolean {
  const id = el.getAttribute("id");
  if (id && doc.querySelector(`label[for="${CSS.escape(id)}"]`)) return true;
  if (el.closest("label")) return true;
  if (el.getAttribute("aria-label")) return true;
  if (el.getAttribute("aria-labelledby")) return true;
  if (el.getAttribute("title")) return true;
  return false;
}

function flaggedControls(root: ParentNode): string[] {
  const sel = "input, select, textarea, [role=combobox], [role=textbox], [role=spinbutton]";
  return Array.from(root.querySelectorAll<HTMLElement>(sel))
    .filter((el) => {
      const type = (el.getAttribute("type") ?? "").toLowerCase();
      if (el.tagName === "INPUT" && ["hidden", "submit", "button", "reset"].includes(type)) return false;
      let n: Element | null = el;
      while (n) {
        if (n.getAttribute("aria-hidden") === "true") return false;
        n = n.parentElement;
      }
      return true;
    })
    .filter((el) => !hasAccessibleName(el, document))
    .map((el) => el.tagName.toLowerCase() + ":" + (el.getAttribute("placeholder") ?? el.getAttribute("role") ?? ""));
}

describe("Link editor panels accessibility", () => {
  it("SocialLinksEditor labels every control", () => {
    const page = {
      social_links: [
        { platform: "instagram", url: "https://example.com" },
        { platform: "facebook", url: "" },
      ],
    } as unknown as Page;
    const { container } = render(<SocialLinksEditor page={page} storeApi={storeApi} />);
    expect(flaggedControls(container)).toEqual([]);
  });

  it("FooterLinksEditor labels every control", () => {
    const page = {
      footer_links: [
        { label: "Terms", type: "url", target: "https://example.com/terms" },
        { label: "About", type: "internal", target: "/about" },
      ],
    } as unknown as Page;
    const { container } = render(<FooterLinksEditor page={page} storeApi={storeApi} />);
    expect(flaggedControls(container)).toEqual([]);
  });
});
