/**
 * @file PresenceStack.test.tsx
 * @description Unit coverage for the collaborator-presence avatar stack (C4d):
 * solo renders nothing, avatars render up to `max` with an overflow chip, and
 * the accessible name lists who's editing.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PresenceStack } from "../PresenceStack";
import type { PresenceUser } from "@/store/editor-store.shared";

function user(id: string, name: string): PresenceUser {
  return { clientId: Number(id), id, name, color: "#123456" };
}

describe("PresenceStack", () => {
  it("renders nothing when solo (no other collaborators)", () => {
    const { container } = render(<PresenceStack users={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one avatar per collaborator, up to max", () => {
    const users = [user("1", "Alice"), user("2", "Bob")];
    render(<PresenceStack users={users} />);
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("collapses collaborators beyond max into a +K chip", () => {
    const users = [
      user("1", "Alice"),
      user("2", "Bob"),
      user("3", "Cara"),
      user("4", "Dee"),
      user("5", "Eve"),
    ];
    render(<PresenceStack users={users} max={4} />);
    expect(screen.getByText("+1")).toBeInTheDocument();
    // Only the first 4 initials render as avatars.
    expect(screen.queryByText("E")).not.toBeInTheDocument();
  });

  it("exposes an accessible status naming every collaborator", () => {
    const users = [user("1", "Alice"), user("2", "Bob")];
    render(<PresenceStack users={users} />);
    expect(screen.getByRole("status", { name: "Also editing: Alice, Bob" })).toBeInTheDocument();
  });
});
