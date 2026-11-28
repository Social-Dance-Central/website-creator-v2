import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AppHighlightEditor from "../AppHighlightEditor";

const tickets = { id: "a", name: "Tickets 2027", label: "Get your pass", link_type: "url", link: "https://t.example.com" };
const poll = { id: "b", name: "Poll", link_type: "url" };
const quiz = { id: "c", name: "Quiz", link_type: "url" };

function renderEditor(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(<AppHighlightEditor sectionId="s1" pageId="page-1" content={content} onContentChange={onContentChange} />);
  return onContentChange;
}

describe("AppHighlightEditor", () => {
  it("says the logo shows while no button is on", () => {
    renderEditor({ buttons: [tickets] });
    expect(screen.getByText(/Under the points now: the logo/)).toBeInTheDocument();
  });

  it("switches up to two buttons on; a third switches off the one on longest", async () => {
    const change = renderEditor({ active: "b", buttons: [tickets, poll, quiz] });
    expect(screen.getByText("Under the points now: Poll.")).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("switch", { name: "Show under the points" });
    expect(first).not.toBeChecked();
    expect(second).toBeChecked();
    await userEvent.click(first!);
    expect(change).toHaveBeenLastCalledWith({ buttons: [tickets, poll, quiz], active: ["b", "a"] });
    await userEvent.click(second!);
    // Switching the shown one off brings the logo back.
    expect(change).toHaveBeenLastCalledWith({ buttons: [tickets, poll, quiz], active: undefined });
  });

  it("names both shown buttons and drops the oldest when a third goes on", async () => {
    const change = renderEditor({ active: ["b", "a"], buttons: [tickets, poll, quiz] });
    expect(screen.getByText("Under the points now: Tickets 2027 + Poll.")).toBeInTheDocument();
    const switches = screen.getAllByRole("switch", { name: "Show under the points" });
    expect(switches.map((s) => (s as HTMLInputElement).getAttribute("aria-checked"))).toEqual(["true", "true", "false"]);
    await userEvent.click(switches[2]!);
    expect(change).toHaveBeenLastCalledWith({ buttons: [tickets, poll, quiz], active: ["a", "c"] });
    await userEvent.click(switches[0]!);
    expect(change).toHaveBeenLastCalledWith({ buttons: [tickets, poll, quiz], active: ["b"] });
  });

  it("adds a button, edits its code, and deleting the shown one clears it", async () => {
    const change = renderEditor({ active: "a", buttons: [tickets] });
    fireEvent.change(screen.getByPlaceholderText('<div class="blob">2027</div>'), { target: { value: "<b>2027</b>" } });
    expect(change).toHaveBeenLastCalledWith({ buttons: [{ ...tickets, html: "<b>2027</b>" }], active: ["a"] });

    await userEvent.click(screen.getByRole("button", { name: "Add button" }));
    const added = (change.mock.lastCall?.[0] as { buttons: { id: string }[] }).buttons;
    expect(added).toHaveLength(2);
    expect(added[1]).toMatchObject({ link_type: "url" });

    await userEvent.click(screen.getByRole("button", { name: "Remove Tickets 2027" }));
    expect(change).toHaveBeenLastCalledWith({ buttons: [], active: undefined });
  });
});
