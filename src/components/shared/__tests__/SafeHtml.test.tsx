import { render } from "@testing-library/react";
import { SafeHtml } from "@/components/shared/SafeHtml";

describe("SafeHtml", () => {
  it("isolates embed content in a shadow root", () => {
    const { container } = render(
      <SafeHtml
        html={"<style>*{margin:0;padding:0}</style><div class='g-wrap'>hi</div>"}
        mode="embed"
        className="html-block-content"
      />,
    );
    const host = container.querySelector(".html-block-content") as HTMLElement;
    expect(host).toBeTruthy();
    // Content lives inside the shadow tree, not the light DOM, so its CSS cannot
    // leak out and break the rest of the page.
    expect(host.shadowRoot).toBeTruthy();
    expect(host.innerHTML).toBe("");
    expect(host.shadowRoot?.querySelector(".g-wrap")?.textContent).toBe("hi");
    // The embed's own <style> is preserved inside the shadow tree (alongside the
    // injected baseline), so it styles the embed but cannot leak to the page.
    const shadowStyles = [...(host.shadowRoot?.querySelectorAll("style") ?? [])]
      .map((s) => s.textContent)
      .join("\n");
    expect(shadowStyles).toContain("*{margin:0;padding:0}");
  });

  it("renders strict content in the light DOM (no shadow root)", () => {
    const { container } = render(<SafeHtml html="<p>Hello</p>" mode="strict" />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot).toBeNull();
    expect(host.innerHTML).toBe("<p>Hello</p>");
  });

  it("strips scripts from embed content before isolating it", () => {
    const { container } = render(
      <SafeHtml html={"<script>evil()</script><span>ok</span>"} mode="embed" />,
    );
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot?.querySelector("script")).toBeNull();
    expect(host.shadowRoot?.textContent).toContain("ok");
  });
});
