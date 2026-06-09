import { describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageSelector } from "../PageSelector";
import type { PageSummary } from "@/lib/supabase/queries";

const PAGES: PageSummary[] = [
  { id: "p1", title: "Home", slug: "home", status: "published", updated_at: "2024-01-02T00:00:00Z", userRole: "owner" },
  { id: "p2", title: "About", slug: "about", status: "draft", updated_at: "2024-01-01T00:00:00Z", userRole: "editor" },
];

function setup(overrides: Partial<ComponentProps<typeof PageSelector>> = {}) {
  const onSelectPage = vi.fn();
  const onCreatePage = vi.fn();
  render(
    <PageSelector
      pages={PAGES}
      currentPageId="p1"
      currentTitle="Home"
      onSelectPage={onSelectPage}
      onCreatePage={onCreatePage}
      hasUnsavedChanges={false}
      canCreatePage
      {...overrides}
    />,
  );
  return { onSelectPage, onCreatePage };
}

describe("PageSelector", () => {
  it("renders the current page title in the trigger", () => {
    setup();
    expect(screen.getByRole("button", { name: /Home/ })).toBeInTheDocument();
  });

  it("lists all pages and a New Page item when opened", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: /Home/ }));
    expect(await screen.findByText("About")).toBeInTheDocument();
    expect(screen.getByText("New Page")).toBeInTheDocument();
  });

  it("hides the New Page item when the user cannot create pages", async () => {
    const user = userEvent.setup();
    setup({ canCreatePage: false });
    await user.click(screen.getByRole("button", { name: /Home/ }));
    // Page list still renders, but no create affordance.
    expect(await screen.findByText("About")).toBeInTheDocument();
    expect(screen.queryByText("New Page")).not.toBeInTheDocument();
  });

  it("shows each page's role tag in the menu", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: /Home/ }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Owner")).toBeInTheDocument();
    expect(within(menu).getByText("Editor")).toBeInTheDocument();
  });

  it("selects a different page immediately when there are no unsaved changes", async () => {
    const user = userEvent.setup();
    const { onSelectPage } = setup();
    await user.click(screen.getByRole("button", { name: /Home/ }));
    await user.click(await screen.findByText("About"));
    expect(onSelectPage).toHaveBeenCalledWith("p2");
  });

  it("does not switch immediately when there are unsaved changes; confirming proceeds", async () => {
    const user = userEvent.setup();
    const { onSelectPage } = setup({ hasUnsavedChanges: true });
    await user.click(screen.getByRole("button", { name: /Home/ }));
    await user.click(await screen.findByText("About"));

    // Guard dialog appears; selection is deferred.
    expect(onSelectPage).not.toHaveBeenCalled();
    expect(await screen.findByText(/unsaved changes/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Discard & switch/i }));
    expect(onSelectPage).toHaveBeenCalledWith("p2");
  });

  it("cancels the switch when the guard dialog is dismissed", async () => {
    const user = userEvent.setup();
    const { onSelectPage } = setup({ hasUnsavedChanges: true });
    await user.click(screen.getByRole("button", { name: /Home/ }));
    await user.click(await screen.findByText("About"));
    await user.click(screen.getByRole("button", { name: /Cancel/i }));

    expect(onSelectPage).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
    });
  });

  it("does not re-select the current page", async () => {
    const user = userEvent.setup();
    const { onSelectPage } = setup();
    await user.click(screen.getByRole("button", { name: /Home/ }));
    // Click the active item inside the menu (Home appears in the trigger too).
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByText("Home"));
    expect(onSelectPage).not.toHaveBeenCalled();
  });
});
