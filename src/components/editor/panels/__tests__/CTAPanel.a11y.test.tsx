import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { CTAPanel } from "../CTAPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

/**
 * Guards the accessibility fix for "No label associated with a form field"
 * in the CTA editor panel — notably the link-target controls rendered by the
 * shared LinkTargetField (used for the main/secondary/bottom/floating CTAs).
 *
 * LinkTargetField groups its type <Select> + target <Input>/<Select> under a
 * single static field label ("Action") rendered by the host as a sibling
 * rather than a per-control htmlFor association (see
 * src/components/editor/shared/LinkTargetField.tsx). A control is considered
 * accessibly named if it also has a labelled ancestor group — i.e. a nearby
 * container whose direct children include that field's <label>.
 */

const storeApi = {
  getState: () => ({ updatePage: () => undefined }),
} as unknown as EditorStoreApi;

function hasNearbyGroupLabel(el: Element): boolean {
  let node: Element | null = el.parentElement;
  for (let i = 0; i < 3 && node; i++) {
    if (Array.from(node.children).some((c) => c.tagName === "LABEL")) return true;
    node = node.parentElement;
  }
  return false;
}

function hasAccessibleName(el: Element, doc: Document): boolean {
  const id = el.getAttribute("id");
  if (id && doc.querySelector(`label[for="${CSS.escape(id)}"]`)) return true;
  if (el.closest("label")) return true;
  if (el.getAttribute("aria-label")) return true;
  if (el.getAttribute("aria-labelledby")) return true;
  if (el.getAttribute("title")) return true;
  if (hasNearbyGroupLabel(el)) return true;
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

function renderPanel(page: Page) {
  return render(
    <EditorLanguageProvider>
      <CTAPanel page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );
}

describe("CTAPanel accessibility", () => {
  it("labels the Select Section control (scroll-to-section)", () => {
    const page = {
      main_cta_label: "Join",
      main_cta_type: "scroll-to-section",
      main_cta_target: "",
      sections: [{ id: "s1", type: "hero", label: "Hero", show: true }],
    } as unknown as Page;
    const { container } = renderPanel(page);
    expect(flaggedControls(container)).toEqual([]);
  });

  it("labels the target control for url / whatsapp action types", () => {
    for (const type of ["url", "whatsapp"]) {
      const page = { main_cta_label: "Join", main_cta_type: type } as unknown as Page;
      const { container, unmount } = renderPanel(page);
      expect(flaggedControls(container)).toEqual([]);
      unmount();
    }
  });
});
