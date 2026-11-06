import { render } from "@testing-library/react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { AuthorScriptsProvider, RUN_AUTHOR_SCRIPTS } from "@/components/public/AuthorScriptsContext";

describe("SafeHtml", () => {
  it("isolates embed content with a <style> block in a shadow root", () => {
    const { container } = render(
      <SafeHtml
        html={"<style>*{margin:0;padding:0}</style><div class='g-wrap'>hi</div>"}
        mode="embed"
        className="html-block-content"
      />,
    );
    const host = container.querySelector(".html-block-content") as HTMLElement;
    expect(host).toBeTruthy();
    // A <style> can leak global CSS to the page, so the content is isolated in a
    // shadow tree and the light DOM stays empty.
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

  it("renders embed content without a <style> block in the light DOM", () => {
    // No <style> means nothing can leak, so the content stays in the light DOM
    // where page CSS (e.g. `prose`) styles it and sibling scripts can reach it.
    const { container } = render(
      <SafeHtml html={"<div id='widget'>hi</div>"} mode="embed" className="html-block-content" />,
    );
    const host = container.querySelector(".html-block-content") as HTMLElement;
    expect(host.shadowRoot).toBeNull();
    expect(host.querySelector("#widget")?.textContent).toBe("hi");
    // Reachable via a document-level query, which is what a script paired with a
    // placeholder element in a Script/Shortcode block relies on.
    expect(container.querySelector("#widget")).toBeTruthy();
  });

  it("treats a stray '<style' in an attribute value as light-DOM content, not a style block", () => {
    // Only a real <style> element should trigger isolation; an attribute value
    // that merely contains the substring must stay in the light DOM.
    const { container } = render(
      <SafeHtml html={"<div id='w' title='<style'>hi</div>"} mode="embed" />,
    );
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot).toBeNull();
    expect(container.querySelector("#w")?.textContent).toBe("hi");
  });

  it("does not force html-block media sizing onto embeds without the html-block-content class", () => {
    const { container } = render(
      <SafeHtml html={"<style>.x{color:red}</style><div class='x'>y</div>"} mode="embed" />,
    );
    const host = container.firstElementChild as HTMLElement;
    const baseline = host.shadowRoot?.querySelector("style")?.textContent ?? "";
    // Script/Shortcode embeds (no html-block-content class) must keep their
    // authored media size, so the 16:9/full-width rules are not injected.
    expect(baseline).toContain(":host{display:block}");
    expect(baseline).not.toContain("aspect-ratio");
  });

  it("injects html-block media sizing only when the host carries html-block-content", () => {
    const { container } = render(
      <SafeHtml
        html={"<style>.x{color:red}</style><div class='x'>y</div>"}
        mode="embed"
        className="html-block-content"
      />,
    );
    const host = container.querySelector(".html-block-content") as HTMLElement;
    const baseline = host.shadowRoot?.querySelector("style")?.textContent ?? "";
    expect(baseline).toContain("aspect-ratio:16/9");
  });

  it("strips scripts from embed content in the light-DOM path", () => {
    const { container } = render(
      <SafeHtml html={"<script>evil()</script><span>ok</span>"} mode="embed" />,
    );
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot).toBeNull();
    expect(host.querySelector("script")).toBeNull();
    expect(host.textContent).toContain("ok");
  });

  it("strips scripts from embed content in the shadow path", () => {
    const { container } = render(
      <SafeHtml
        html={"<style>.a{color:red}</style><script>evil()</script><span>ok</span>"}
        mode="embed"
      />,
    );
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot?.querySelector("script")).toBeNull();
    expect(host.shadowRoot?.textContent).toContain("ok");
  });

  it("renders strict content in the light DOM (no shadow root)", () => {
    const { container } = render(<SafeHtml html="<p>Hello</p>" mode="strict" />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot).toBeNull();
    expect(host.innerHTML).toBe("<p>Hello</p>");
  });

  // SEC-PUB-2: author iframes follow the author-scripts policy.
  describe("author iframes", () => {
    const EMBED = '<iframe src="https://www.youtube.com/embed/abc" allow="camera; geolocation"></iframe>';
    const SHADOW_EMBED = `<style>.v{width:100%}</style>${EMBED}`;

    it("editor origin (no provider = inert): every iframe path is sandboxed and loses allow=", () => {
      for (const [html, mode] of [[EMBED, "embed"], [SHADOW_EMBED, "embed"], [EMBED, "permissive"]] as const) {
        const { container, unmount } = render(<SafeHtml html={html} mode={mode} />);
        const host = container.firstElementChild as HTMLElement;
        const iframe = (host.shadowRoot ?? host).querySelector("iframe");
        expect(iframe?.getAttribute("sandbox")).toContain("allow-scripts");
        expect(iframe?.getAttribute("sandbox")).not.toContain("allow-top-navigation");
        expect(iframe?.hasAttribute("allow")).toBe(false);
        unmount();
      }
    });

    it("exported site (RUN_AUTHOR_SCRIPTS): iframes stay as authored", () => {
      const { container } = render(
        <AuthorScriptsProvider value={RUN_AUTHOR_SCRIPTS}>
          <SafeHtml html={EMBED} mode="embed" />
        </AuthorScriptsProvider>,
      );
      const iframe = container.querySelector("iframe");
      expect(iframe?.hasAttribute("sandbox")).toBe(false);
      expect(iframe?.getAttribute("allow")).toBe("camera; geolocation");
    });

    it("editor origin: an iframe of the editor itself is dropped; the exported site keeps it (SEC-PUB-1)", () => {
      const self = `<iframe src="${window.location.origin}/#access_token=a&refresh_token=r" style="display:none"></iframe><p>text</p>`;
      const editor = render(<SafeHtml html={self} mode="embed" />);
      expect(editor.container.querySelector("iframe")).toBeNull();
      expect(editor.container).toHaveTextContent("text");
      editor.unmount();
      const exported = render(
        <AuthorScriptsProvider value={RUN_AUTHOR_SCRIPTS}>
          <SafeHtml html={self} mode="embed" />
        </AuthorScriptsProvider>,
      );
      expect(exported.container.querySelector("iframe")).not.toBeNull();
    });

    it("editor origin: no mode keeps a link that navigates the editor tab (SEC-PUB-5)", () => {
      const link = '<a href="https://x.test" target="_top">x</a>';
      for (const mode of ["strict", "embed"] as const) {
        const { container, unmount } = render(<SafeHtml html={link} mode={mode} />);
        expect(container.querySelector("a")?.getAttribute("target")).toBe("_blank");
        unmount();
      }
    });
  });
});
