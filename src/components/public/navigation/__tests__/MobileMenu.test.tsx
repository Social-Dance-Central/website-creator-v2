import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { MobileMenu } from "@/components/public/navigation/MobileMenu";
import type { NavItem } from "@/components/public/navigation/NavigationHeader";

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const SCROLL_ITEM: NavItem = {
  id: "about",
  label: "About",
  type: "scroll",
  target: "about",
};

const PAGE_ITEM: NavItem = {
  id: "classes",
  label: "Classes",
  type: "page",
  target: "/classes",
};

const PARENT_ITEM: NavItem = {
  id: "parent",
  label: "Parent",
  type: "scroll",
  target: "parent",
  children: [SCROLL_ITEM, PAGE_ITEM],
};

describe("MobileMenu — renders nav items", () => {
  it("renders a link for each top-level scroll nav item", () => {
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[SCROLL_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(getByRole("link", { name: "About" })).toBeTruthy();
  });

  it("renders a Link for page-type items (non-preview)", () => {
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[PAGE_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(getByRole("link", { name: "Classes" })).toBeTruthy();
  });

  it("renders a button for page-type items in preview mode", () => {
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[PAGE_ITEM]}
        textColor="#fff"
        isPreview={true}
        onNavClick={vi.fn()}
        onPreviewNavigate={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(getByRole("button", { name: "Classes" })).toBeTruthy();
  });
});

describe("MobileMenu — parent items with children", () => {
  it("renders a navigable label link and a separate toggle button for a parent nav item", () => {
    const { getByRole, getAllByText } = wrap(
      <MobileMenu
        navItems={[PARENT_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    // The label itself navigates (scroll-type parent → anchor link)…
    expect(getByRole("link", { name: "Parent" })).toBeTruthy();
    // …and a dedicated chevron button toggles the child accordion.
    expect(getByRole("button", { name: "Toggle Parent submenu" })).toBeTruthy();
    // No duplicated self-link: the label appears exactly once.
    expect(getAllByText("Parent")).toHaveLength(1);
  });

  it("does not show children before the toggle is clicked", () => {
    const { queryByRole } = wrap(
      <MobileMenu
        navItems={[PARENT_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    // The child link text shouldn't be visible yet
    expect(queryByRole("link", { name: "About" })).toBeNull();
  });

  it("reveals children when the parent toggle is clicked", () => {
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[PARENT_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Toggle Parent submenu" }));
    expect(getByRole("link", { name: "About" })).toBeTruthy();
  });

  it("hides children again when the parent toggle is clicked a second time", () => {
    const { getByRole, queryByRole } = wrap(
      <MobileMenu
        navItems={[PARENT_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Toggle Parent submenu" }));
    fireEvent.click(getByRole("button", { name: "Toggle Parent submenu" }));
    expect(queryByRole("link", { name: "About" })).toBeNull();
  });
});

describe("MobileMenu — closing", () => {
  it("calls onClose when a scroll link is clicked", () => {
    const onClose = vi.fn();
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[SCROLL_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.click(getByRole("link", { name: "About" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose when a page link is clicked (non-preview)", () => {
    const onClose = vi.fn();
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[PAGE_ITEM]}
        textColor="#fff"
        isPreview={false}
        onNavClick={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.click(getByRole("link", { name: "Classes" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onPreviewNavigate and onClose when a page button is clicked in preview mode", () => {
    const onClose = vi.fn();
    const onPreviewNavigate = vi.fn();
    const { getByRole } = wrap(
      <MobileMenu
        navItems={[PAGE_ITEM]}
        textColor="#fff"
        isPreview={true}
        onNavClick={vi.fn()}
        onPreviewNavigate={onPreviewNavigate}
        onClose={onClose}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Classes" }));
    expect(onPreviewNavigate).toHaveBeenCalledWith("classes");
    expect(onClose).toHaveBeenCalled();
  });
});
