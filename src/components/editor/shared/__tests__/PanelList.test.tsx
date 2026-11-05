import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelList } from "../PanelList";
import { PanelGroup } from "../PanelGroup";

function ThreeGroups({ scope = "t" }: { scope?: string }) {
  return (
    <PanelList scope={scope} toolbar>
      <PanelGroup id="a" title="Alpha" summary="first">
        <div>body A</div>
      </PanelGroup>
      <PanelGroup id="b" title="Beta" summary="second">
        <div>body B</div>
      </PanelGroup>
      <PanelGroup id="c" title="Gamma" summary="third">
        <div>body C</div>
      </PanelGroup>
    </PanelList>
  );
}

describe("PanelList", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps exactly one group open — opening B closes A", async () => {
    const user = userEvent.setup();
    render(<ThreeGroups />);
    await user.click(screen.getByRole("button", { name: /Alpha/ }));
    expect(screen.getByText("body A")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Beta/ }));
    expect(screen.getByText("body B")).toBeInTheDocument();
    expect(screen.queryByText("body A")).not.toBeInTheDocument();
  });

  it("persists the open group id to localStorage and restores it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ThreeGroups scope="persist" />);
    await user.click(screen.getByRole("button", { name: /Gamma/ }));
    expect(localStorage.getItem("editor:panel:persist:open")).toBe("c");
    unmount();
    render(<ThreeGroups scope="persist" />);
    expect(screen.getByText("body C")).toBeInTheDocument();
  });

  it("filters non-matching groups and auto-opens a lone match", async () => {
    const user = userEvent.setup();
    render(<ThreeGroups />);
    await user.type(screen.getByPlaceholderText("Filter settings"), "beta");
    expect(screen.getByRole("button", { name: /Beta/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Alpha/ })).not.toBeInTheDocument();
    // lone match auto-opens
    expect(screen.getByText("body B")).toBeInTheDocument();
  });

  it("collapse-all sets the open id to null", async () => {
    const user = userEvent.setup();
    render(<ThreeGroups scope="collapse" />);
    await user.click(screen.getByRole("button", { name: /Alpha/ }));
    expect(screen.getByText("body A")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryByText("body A")).not.toBeInTheDocument();
    expect(localStorage.getItem("editor:panel:collapse:open")).toBe("");
  });

  it("keeps the open group when the titles change (editor language switch)", async () => {
    const user = userEvent.setup();
    const Titled = ({ gamma }: { gamma: string }) => (
      <PanelList scope="lang">
        <PanelGroup id="a" title="Alpha" summary="first"><div>body A</div></PanelGroup>
        <PanelGroup id="c" title={gamma} summary="third"><div>body C</div></PanelGroup>
      </PanelList>
    );
    const { rerender } = render(<Titled gamma="Gamma" />);
    await user.click(screen.getByRole("button", { name: /Gamma/ }));
    rerender(<Titled gamma="Gamma (es)" />);
    expect(screen.getByText("body C")).toBeInTheDocument();
    expect(localStorage.getItem("editor:panel:lang:open")).toBe("c");
  });
});
