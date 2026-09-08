/**
 * PanelDivision tests — the lightweight MULTI-open disclosure group that replaced
 * ui/accordion in the section editors (C-D2). Covers the three behaviours the
 * primitive guarantees:
 *  - the header is a real button named by its title, with aria-expanded;
 *  - the body is UNMOUNTED when closed (not just hidden);
 *  - groups are INDEPENDENT — opening one never closes a sibling (multi-open).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelDivision } from "../PanelDivision";

describe("PanelDivision", () => {
  it("renders a button named by its title and starts collapsed by default", () => {
    render(
      <PanelDivision title="Gallery settings">
        <p>body content</p>
      </PanelDivision>,
    );
    const btn = screen.getByRole("button", { name: "Gallery settings" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    // Closed body is not in the DOM at all.
    expect(screen.queryByText("body content")).not.toBeInTheDocument();
  });

  it("renders the body when defaultOpen and reflects aria-expanded", () => {
    render(
      <PanelDivision title="Images" defaultOpen>
        <p>image list</p>
      </PanelDivision>,
    );
    expect(screen.getByRole("button", { name: "Images" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("image list")).toBeInTheDocument();
  });

  it("toggles the body open/closed on header click (unmounting when closed)", async () => {
    const user = userEvent.setup();
    render(
      <PanelDivision title="Layout & Height" defaultOpen>
        <p>the fields</p>
      </PanelDivision>,
    );
    expect(screen.getByText("the fields")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Layout & Height" }));
    expect(screen.queryByText("the fields")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Layout & Height" }));
    expect(screen.getByText("the fields")).toBeInTheDocument();
  });

  it("is multi-open: opening one group does NOT close a sibling", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <PanelDivision title="Group A" defaultOpen>
          <p>content A</p>
        </PanelDivision>
        <PanelDivision title="Group B">
          <p>content B</p>
        </PanelDivision>
      </div>,
    );
    // A starts open, B closed.
    expect(screen.getByText("content A")).toBeInTheDocument();
    expect(screen.queryByText("content B")).not.toBeInTheDocument();
    // Open B — A must stay open (this is the whole point vs single-open PanelGroup).
    await user.click(screen.getByRole("button", { name: "Group B" }));
    expect(screen.getByText("content A")).toBeInTheDocument();
    expect(screen.getByText("content B")).toBeInTheDocument();
  });

  it("honours controlled open/onToggle", async () => {
    const user = userEvent.setup();
    let toggled = 0;
    render(
      <PanelDivision title="Controlled" open={false} onToggle={() => { toggled += 1; }}>
        <p>controlled body</p>
      </PanelDivision>,
    );
    // Controlled closed → body absent; clicking calls onToggle, does not self-open.
    expect(screen.queryByText("controlled body")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Controlled" }));
    expect(toggled).toBe(1);
    expect(screen.queryByText("controlled body")).not.toBeInTheDocument();
  });
});
