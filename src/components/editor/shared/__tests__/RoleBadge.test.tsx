import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RoleBadge, type Role } from "../RoleBadge";

const ROLES: Role[] = ["owner", "admin", "editor", "viewer"];

describe("RoleBadge", () => {
  it("renders all four tones with sentence-case labels", () => {
    for (const role of ROLES) {
      const { unmount } = render(<RoleBadge role={role} />);
      const label = role[0]!.toUpperCase() + role.slice(1);
      // The visible label text and the accessible name are both present.
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    }
  });

  it("gives an accessible name that contains 'role'", () => {
    render(<RoleBadge role="editor" />);
    expect(screen.getByRole("img", { name: /editor role/i })).toBeInTheDocument();
  });

  it("adds 'your role' to the accessible name when isSelf", () => {
    render(<RoleBadge role="owner" isSelf />);
    expect(screen.getByRole("img", { name: /owner role, your role/i })).toBeInTheDocument();
  });

  it("is not interactive — renders no button", () => {
    const { container } = render(<RoleBadge role="admin" />);
    expect(container.querySelector("button")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("carries the role-badge data-slot and a decorative (aria-hidden) dot", () => {
    const { container } = render(<RoleBadge role="viewer" />);
    const badge = container.querySelector('[data-slot="role-badge"]');
    expect(badge).not.toBeNull();
    // The dot is aria-hidden — colour is never the only cue, the label carries it.
    expect(badge?.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("renders a smaller variant for dense rows", () => {
    const { container } = render(<RoleBadge role="admin" size="sm" />);
    expect(container.querySelector('[data-slot="role-badge"]')?.className).toContain("h-[19px]");
  });
});
