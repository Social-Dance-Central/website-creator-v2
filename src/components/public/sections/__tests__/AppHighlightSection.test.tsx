import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AppHighlightSection from "../AppHighlightSection";

const vote = { id: "v", name: "Poll", label: "Vote for the best team", link_type: "url", link: "https://vote.example.com" };

describe("AppHighlightSection", () => {
  it("shows the logo while no button is on", () => {
    render(<AppHighlightSection content={{ logo: "https://cdn.test/logo.png", logo_alt: "Festival", buttons: [vote] }} />);
    expect(screen.getByRole("img", { name: "Festival" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the switched-on button with the default look and its label", () => {
    render(<AppHighlightSection content={{ logo: "https://cdn.test/logo.png", active: "v", buttons: [vote] }} />);
    const link = screen.getByRole("link", { name: "Vote for the best team" });
    expect(link).toHaveAttribute("href", "https://vote.example.com");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows two switched-on buttons in list order", () => {
    const tickets = { id: "t", label: "Get your 2027 pass", link_type: "url", link: "https://t.example.com" };
    render(<AppHighlightSection content={{ logo: "https://cdn.test/logo.png", active: ["v", "t"], buttons: [tickets, vote] }} />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Get your 2027 pass", "Vote for the best team"]);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("draws the organizer's HTML in a shadow root with its CSS, named by the label", () => {
    const { container } = render(
      <AppHighlightSection
        content={{
          active: "v",
          buttons: [{ ...vote, html: '<div class="blob">2027</div><script>alert(1)</script>', css: ".blob{clip-path:circle(50%)}" }],
        }}
      />,
    );
    const link = screen.getByRole("link", { name: "Vote for the best team" });
    const host = link.querySelector("div");
    const root = host?.shadowRoot;
    expect(root).toBeTruthy();
    expect(root!.innerHTML).toContain("clip-path:circle(50%)");
    expect(root!.querySelector(".blob")?.textContent).toBe("2027");
    expect(root!.innerHTML).not.toContain("<script");
    // The page's own styles are untouched.
    expect(container.ownerDocument.head.innerHTML).not.toContain("clip-path");
  });

  it("renders nothing with neither a logo nor a button on", () => {
    const { container } = render(<AppHighlightSection content={{ buttons: [vote] }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
