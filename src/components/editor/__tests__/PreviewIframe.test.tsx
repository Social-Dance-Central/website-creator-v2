/**
 * PreviewIframe tests.
 *
 * In the jsdom environment PreviewIframe bypasses the real iframe and renders
 * children directly in a sized div (IS_JSDOM branch). We test that branch —
 * the IframePortal branch is marked for v8-ignore in production and requires
 * a real browser context that jsdom cannot provide.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PreviewIframe } from "../PreviewIframe";

describe("PreviewIframe", () => {
  describe("jsdom fallback (IS_JSDOM = true)", () => {
    it("renders children directly without an iframe element", () => {
      const { container } = render(
        <PreviewIframe size="desktop">
          <span data-testid="child">Preview content</span>
        </PreviewIframe>,
      );
      expect(screen.getByTestId("child")).toBeInTheDocument();
      expect(container.querySelector("iframe")).not.toBeInTheDocument();
    });

    it("applies full-width class for desktop size", () => {
      const { container } = render(
        <PreviewIframe size="desktop">
          <span />
        </PreviewIframe>,
      );
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).toContain("w-full");
    });

    it("applies mobile width class for mobile size", () => {
      const { container } = render(
        <PreviewIframe size="mobile">
          <span />
        </PreviewIframe>,
      );
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).toContain("w-[390px]");
    });

    it("applies tablet width class for tablet size", () => {
      const { container } = render(
        <PreviewIframe size="tablet">
          <span />
        </PreviewIframe>,
      );
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).toContain("w-[820px]");
    });

    it("renders multiple children", () => {
      render(
        <PreviewIframe size="desktop">
          <span data-testid="child-a">A</span>
          <span data-testid="child-b">B</span>
        </PreviewIframe>,
      );
      expect(screen.getByTestId("child-a")).toBeInTheDocument();
      expect(screen.getByTestId("child-b")).toBeInTheDocument();
    });

    it("applies max-w-full so it never overflows the container", () => {
      const { container } = render(
        <PreviewIframe size="mobile">
          <span />
        </PreviewIframe>,
      );
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.className).toContain("max-w-full");
    });
  });
});
