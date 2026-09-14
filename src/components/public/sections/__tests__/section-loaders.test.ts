/**
 * Guards the eager-vs-lazy split of public section components.
 *
 * Embed sections render a live third-party iframe. If they are `React.lazy`, the
 * prerendered page hydrates before their chunk has loaded, so React re-renders the
 * Suspense boundary when the chunk arrives and REPLACES the server DOM — re-creating
 * the iframe and reloading the widget (a visible flash; a reload loop for widgets
 * that lose their session under blocked third-party cookies). They must therefore be
 * imported eagerly. Everything else stays lazy for code-splitting.
 */
import { describe, it, expect } from "vitest";
import {
  ScriptSection,
  HtmlBlockSection,
  ShortcodeSection,
  TicketTailorSection,
  AboutSection,
  PricingSection,
} from "@/components/public/sections/section-loaders";

const REACT_LAZY = Symbol.for("react.lazy");
function isLazy(component: unknown): boolean {
  return (
    typeof component === "object" &&
    component !== null &&
    (component as { $$typeof?: symbol }).$$typeof === REACT_LAZY
  );
}

describe("section-loaders eager/lazy split", () => {
  it("imports embed (iframe-hosting) sections eagerly so hydration never re-creates the iframe", () => {
    expect(isLazy(ScriptSection)).toBe(false);
    expect(isLazy(HtmlBlockSection)).toBe(false);
    expect(isLazy(ShortcodeSection)).toBe(false);
    expect(isLazy(TicketTailorSection)).toBe(false);
  });

  it("keeps non-embed content sections lazy for code-splitting", () => {
    expect(isLazy(AboutSection)).toBe(true);
    expect(isLazy(PricingSection)).toBe(true);
  });
});
